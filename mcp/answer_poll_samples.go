package main

import (
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

var pollInstituteNames = []string{"bva", "cluster17", "elabe", "harris", "ifop", "ipsos", "odoxa", "opinionway", "verian", "yougov"}

func asksNamedPollSample(topic string) bool {
	total, registered := pollSampleFields(topic)
	return (total || registered) && answerHas(topic, pollInstituteNames...)
}

func pollSampleFields(topic string) (total, registered bool) {
	total = answerHas(topic, "effectif total", "echantillon total", "echantillon initial",
		"nombre total de personnes", "nombre de personnes interrogees", "combien de personnes ont ete interrogees",
		"etaient ils inscrits", "etaient elles inscrites") ||
		answerHas(topic, "effectif", "effectifs", "base", "bases", "echantillon") &&
			answerHas(topic, "ensemble du terrain", "ensemble de l enquete")
	registered = answerHas(topic, "inscrits", "inscrites") &&
		answerHas(topic, "combien", "nombre", "effectif", "etaient ils", "etaient elles")
	return total, registered
}

var pollCommissionerSeparator = regexp.MustCompile(`(?i)\s*[,;]\s*|\s+et\s+`)

func pollCommissionerMatches(topic, commissioner string) int {
	matches := 0
	for _, partner := range pollCommissioners(commissioner) {
		if answerHas(topic, normalize(partner)) {
			matches++
		}
	}
	return matches
}

func pollCommissioners(text string) []string {
	var names []string
	for _, part := range pollCommissionerSeparator.Split(text, -1) {
		name := strings.TrimSpace(part)
		if strings.HasPrefix(strings.ToLower(name), "avec ") {
			name = strings.TrimSpace(name[len("avec "):])
		}
		if name != "" && !slices.Contains(names, name) {
			names = append(names, name)
		}
	}
	return names
}

type pollSurveyFields struct {
	start, end, commissioners bool
}

func requestedPollSurveyFields(topic string) pollSurveyFields {
	query := pollSurveyFields{
		commissioners: answerHas(topic, "commanditaire", "commanditaires", "a commande", "ont commande", "qui commande", "qui a commande"),
	}
	if !answerHas(topic, "terrain", "interviews", "entretiens", "collecte") {
		return query
	}
	query.start = answerHas(topic, "debut", "commence", "commencent", "commencee", "premier jour", "ont debute")
	query.end = answerHas(topic, "fin", "termine", "terminent", "terminee", "termines", "dernier jour", "acheves", "achevees")
	if !query.start && !query.end && answerHas(topic, "date", "dates") {
		query.start, query.end = true, true
	}
	return query
}

func (item *answerItem) addPollSurveyFacts(row record, fields pollSurveyFields, source string) bool {
	missing := false
	for _, field := range []struct {
		requested  bool
		key, label string
	}{
		{fields.start, "fieldworkStart", "Début du terrain"},
		{fields.end, "fieldworkEnd", "Fin du terrain"},
	} {
		if !field.requested {
			continue
		}
		if date := row.str(field.key); dayOK(date) && source != "" && len(item.Facts) < answerFactLimit {
			item.Facts = append(item.Facts, answerFact{Label: field.label, Value: date, SourceID: source})
		} else {
			missing = true
		}
	}
	if fields.commissioners {
		names := pollCommissioners(row.str("commissioner"))
		missing = missing || len(names) == 0
		for _, name := range names {
			if source == "" || len(item.Facts) == answerFactLimit {
				missing = true
				break
			}
			item.Facts = append(item.Facts, answerFact{Label: "Commanditaire", Value: name, SourceID: source})
		}
	}
	return missing
}

var compactPollDays = regexp.MustCompile(`\b([0-9]{1,2})(?:er)? (?:a|au|et) ([0-9]{1,2})(?:er)? (` + strings.Join(answerMonths, "|") + `)(?: ([0-9]{4}))?\b`)

type pollFieldworkRange struct {
	start, end, year string
}

func requestedPollFieldwork(topic string) (pollFieldworkRange, bool) {
	match := compactPollDays.FindStringSubmatch(topic)
	if match == nil {
		return pollFieldworkRange{}, true
	}
	month := slices.Index(answerMonths, match[3]) + 1
	day := func(value string) string {
		number, _ := strconv.Atoi(value)
		return fmt.Sprintf("-%02d-%02d", month, number)
	}
	start, end := day(match[1]), day(match[2])
	validationYear := match[4]
	if validationYear == "" {
		validationYear = "2000"
	}
	if start > end || !dayOK(validationYear+start) || !dayOK(validationYear+end) {
		return pollFieldworkRange{}, false
	}
	return pollFieldworkRange{start, end, match[4]}, true
}

func (d pollFieldworkRange) matches(row record) bool {
	if d.start == "" {
		return true
	}
	start, end := row.str("fieldworkStart"), row.str("fieldworkEnd")
	if d.year != "" {
		return start == d.year+d.start && end == d.year+d.end
	}
	return strings.HasSuffix(start, d.start) && strings.HasSuffix(end, d.end)
}

func (item *answerItem) addPollSample(row record, period, source string, total, registered bool) bool {
	missing := false
	for _, field := range []struct {
		requested  bool
		key, label string
	}{
		{total, "sampleSize", "Effectif total interrogé"},
		{registered, "registeredSample", "Effectif inscrit sur les listes électorales"},
	} {
		if !field.requested {
			continue
		}
		value, err := strconv.ParseInt(string(row[field.key]), 10, 64)
		if err != nil || value <= 0 || source == "" || len(item.Facts) == answerFactLimit {
			missing = true
			continue
		}
		item.Facts = append(item.Facts, answerFact{Label: field.label, Value: strconv.FormatInt(value, 10), Unit: "personnes", Period: period, SourceID: source})
	}
	return missing
}
