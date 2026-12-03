package main

import (
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

var pollInstituteNames = []string{"bva", "cluster17", "elabe", "harris", "ifop", "ipsos", "odoxa", "opinionway", "verian", "yougov"}
var pollNoticeNumber = regexp.MustCompile(`\bnotice (?:n |numero )?([1-9][0-9]{3,5}[a-z]?)\b`)
var pollScenarioNumber = regexp.MustCompile(`\b(?:(?:scenario|hypothese) (?:n |numero )?([0-9]{1,6})|([0-9]{1,6})(?:e|eme|er|re) (?:scenario|hypothese)|(premier|premiere|second|seconde|deuxieme|troisieme|quatrieme|cinquieme|sixieme|septieme|huitieme|neuvieme|dixieme) (?:scenario|hypothese))\b`)
var pollScenarioOrdinals = map[string]int{
	"premier": 1, "premiere": 1, "second": 2, "seconde": 2, "deuxieme": 2,
	"troisieme": 3, "quatrieme": 4, "cinquieme": 5, "sixieme": 6,
	"septieme": 7, "huitieme": 8, "neuvieme": 9, "dixieme": 10,
}

func requestedPollScenarioNumber(topic string) (int, bool) {
	number := 0
	for _, match := range pollScenarioNumber.FindAllStringSubmatch(topic, -1) {
		value := pollScenarioOrdinals[match[3]]
		if match[1] != "" || match[2] != "" {
			value, _ = strconv.Atoi(match[1] + match[2])
		}
		if value < 1 || value > 99 || number != 0 && number != value {
			return 0, false
		}
		number = value
	}
	return number, true
}

func asksPollMetadata(topic string) bool {
	if pollNoticeNumber.MatchString(topic) {
		return true
	}
	total, registered := pollSampleFields(topic)
	return answerHas(topic, pollInstituteNames...) &&
		(total || registered || asksWhetherAllRegistered(topic) || answerHas(topic, "effectif utile", "base utile",
			"premiere publication", "premiere diffusion", "commanditaire", "commanditaires", "a commande", "ont commande"))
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
	start, end, commissioners, firstPublication bool
}

func requestedPollSurveyFields(topic string) pollSurveyFields {
	query := pollSurveyFields{
		commissioners:    answerHas(topic, "commanditaire", "commanditaires", "a commande", "ont commande", "qui commande", "qui a commande"),
		firstPublication: answerHas(topic, "premiere publication", "premiere diffusion"),
	}
	if !answerHas(topic, "terrain", "interviews", "entretiens", "collecte") {
		return query
	}
	query.start = answerHas(topic, "debut", "commence", "commencent", "commencee", "premier jour", "ont debute")
	query.end = answerHas(topic, "fin", "termine", "terminent", "terminee", "termines", "terminees", "dernier jour", "acheves", "achevees")
	if !query.start && !query.end && answerHas(topic, "date", "dates") {
		query.start, query.end = true, true
	}
	return query
}

func (c *snapshot) addPollFirstPublication(item *answerItem, row record) bool {
	var publication struct {
		Status, Date, SourceID, SourceURL string
		Page                              int
	}
	if json.Unmarshal(row["firstPublication"], &publication) != nil || publication.Status != "verifiee" ||
		!dayOK(publication.Date) || publication.Page < 1 || publication.Page > 1000 ||
		publication.SourceID == "" || len(item.Facts) == answerFactLimit {
		return false
	}
	page := strconv.Itoa(publication.Page)
	ref := reference{SourceID: publication.SourceID, Locator: "Première publication · page " + page, Fragment: "page=" + page}
	proof := c.answerCitation(ref)
	if proof.URL == "" || proof.URL != publication.SourceURL || proof.Document == "" || proof.ID == "" {
		return false
	}
	proof = c.pollNoticeCitation(row, ref)
	proof.ID += ":page-" + page
	if id := item.retainPollCitation(proof); id != "" {
		item.Facts = append(item.Facts, answerFact{Label: "Première publication", Value: publication.Date, SourceID: id, URLSource: proof.URL})
		return true
	}
	return false
}

func (c *snapshot) addPollSurveyFacts(item *answerItem, row record, fields pollSurveyFields, source string) bool {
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
		if date := row.str(field.key); !dayOK(date) || !c.appendPollFact(item, row, field.key, source, answerFact{Label: field.label, Value: date}) {
			missing = true
		}
	}
	if fields.commissioners {
		names := pollCommissioners(row.str("commissioner"))
		missing = missing || len(names) == 0
		for _, name := range names {
			if !c.appendPollFact(item, row, "commissioner", source, answerFact{Label: "Commanditaire", Value: name}) {
				missing = true
				break
			}
		}
	}
	return missing
}

var compactPollDays = regexp.MustCompile(`\b([0-9]{1,2})(?:er)? (?:a|au|et) (?:le )?([0-9]{1,2})(?:er)? (` + strings.Join(answerMonths, "|") + `)(?: ([0-9]{4}))?\b`)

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

func (c *snapshot) addPollSample(item *answerItem, row record, period, source string, total, registered bool) bool {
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
		if err != nil || value <= 0 || !c.appendPollFact(item, row, field.key, source, answerFact{
			Label: field.label, Value: strconv.FormatInt(value, 10), Unit: "personnes", Period: period,
		}) {
			missing = true
		}
	}
	return missing
}

func asksWhetherAllRegistered(topic string) bool {
	return answerHas(topic, "etaient ils inscrits", "etaient elles inscrites", "tous inscrits", "toutes inscrites") &&
		answerHas(topic, "listes electorales")
}

func (c *snapshot) addAllRegistered(item *answerItem, row record, period, source string) bool {
	total, e1 := strconv.ParseInt(string(row["sampleSize"]), 10, 64)
	registered, e2 := strconv.ParseInt(string(row["registeredSample"]), 10, 64)
	if e1 != nil || e2 != nil || total <= 0 || registered <= 0 || registered > total || source == "" || len(item.Facts) == answerFactLimit {
		return false
	}
	fact := answerFact{Label: "Toutes les personnes interrogées étaient-elles inscrites ?", Value: "Non", Period: period, SourceID: source}
	if registered == total {
		fact.Value = "Oui"
	}
	a := c.pollPassageSource(row, "sampleSize", strconv.FormatInt(total, 10))
	b := c.pollPassageSource(row, "registeredSample", strconv.FormatInt(registered, 10))
	if a.ID != "" && a.URL == b.URL {
		if id := item.retainPollCitation(a); id != "" {
			fact.SourceID, fact.URLSource = id, a.URL
		}
	}
	item.Facts = append(item.Facts, fact)
	return true
}
