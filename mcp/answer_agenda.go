package main

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed agenda-source-passages.json
var agendaSourcePassages []byte

type agendaSourcePassage struct {
	SourceID, SourceURL, Publication, SHA256 string
	EventTitle, EventDate, Venue             string
	Page                                     int
	ConfirmedCandidates                      *int
}

var agendaSourceDigest = regexp.MustCompile(`^[a-f0-9]{64}$`)

var agendaSourcePassagesByID = sync.OnceValue(func() map[string]agendaSourcePassage {
	var passages []agendaSourcePassage
	if json.Unmarshal(agendaSourcePassages, &passages) != nil {
		return nil
	}
	result := make(map[string]agendaSourcePassage, len(passages))
	for _, passage := range passages {
		if _, duplicate := result[passage.SourceID]; duplicate || !agendaSourceDigest.MatchString(passage.SHA256) ||
			passage.ConfirmedCandidates != nil && *passage.ConfirmedCandidates < 0 {
			return nil
		}
		result[passage.SourceID] = passage
	}
	return result
})

var agendaTitleArticles = wordSet("de du des d le la les l")
var agendaAnnouncementDate = regexp.MustCompile(`\b(?:annonce|communique|invitation|dossier de presse) (?:publiee? )?(?:du|le) ([0-9]{1,2})(?:er)? (janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)(?: ([0-9]{4}))?\b`)

func agendaTitleKey(title string) string {
	return strings.Join(slices.DeleteFunc(strings.Fields(normalize(title)), func(word string) bool { return agendaTitleArticles[word] }), " ")
}

type namedAgendaEdition struct{ Title, Date, Venue, Source, Time, Timezone, Note string }

var agendaLocalTime = regexp.MustCompile(`^Début annoncé à ([0-9]{1,2}) h(?: ([0-9]{2}))? (en [^.(]+) \(UTC[+−-][0-9]{1,2}(?::[0-9]{2})?\), soit ([0-9]{1,2}) h(?: ([0-9]{2}))? à Paris\.`)
var agendaEventDayMonth = regexp.MustCompile(`\b(?:du|le|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche) ([0-9]{1,2})(?:er)? (janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)\b`)
var agendaTitleLocation = regexp.MustCompile(`\b(?:a|au|aux|en) (.+)$`)

func agendaAsksTime(text string) bool {
	return answerHas(text, "heure", "heures", "horaire", "horaires")
}

func agendaMeetingMatches(query string, person candidate, row record) bool {
	title := row.str("title")
	if person.ID == "" || person.ID != row.str("candidate") ||
		!briefMeeting(normalize(title)) || !(briefMeeting(query) || answerHas(query, "rendez vous") || answerHas(query, "reunion") && answerHas(normalize(title), "reunion publique")) {
		return false
	}
	// The canonical city can be absent, for example when the title already
	// names a municipality. A parenthesized region is a qualifier of that city.
	city := normalize(row.str("city"))
	if city == "" {
		unqualified, _, _ := strings.Cut(title, "(")
		if location := agendaTitleLocation.FindStringSubmatch(normalize(unqualified)); len(location) == 2 {
			city = location[1]
		}
	}
	city = strings.TrimPrefix(city, "le ")
	city = strings.TrimPrefix(city, "la ")
	if city == "" {
		return false
	}
	if answerHas(query, "a "+city, "au "+city, "aux "+city, "a le "+city, "a la "+city, "en "+city) {
		return true
	}
	// A venue can include the town in its name. Match both together.
	venue, _, found := strings.Cut(normalize(row.str("venue")), " "+city)
	return found && venue != "" && answerHas(query, venue+" de "+city, venue+" "+city)
}

func (edition namedAgendaEdition) timeFacts() []answerFact {
	clock, err := time.Parse("15:04", edition.Time)
	if err != nil || clock.Format("15:04") != edition.Time || edition.Timezone != "Europe/Paris" {
		return nil
	}
	label := "Heure de début annoncée (heure de Paris)"
	facts := []answerFact{{Label: label, Value: edition.Time, SourceID: edition.Source}}
	// Preserve both clocks when the edited record explicitly documents them.
	// An unrelated time in the note, such as doors opening, is never used.
	local := agendaLocalTime.FindStringSubmatch(edition.Note)
	if len(local) == 0 {
		return facts
	}
	localHour, _ := strconv.Atoi(local[1])
	localMinute, _ := strconv.Atoi(local[2])
	parisHour, _ := strconv.Atoi(local[4])
	parisMinute, _ := strconv.Atoi(local[5])
	if localHour > 23 || localMinute > 59 || parisHour != clock.Hour() || parisMinute != clock.Minute() {
		return facts
	}
	facts[0].Condition = local[0]
	return append(facts, answerFact{
		Label: "Heure de début annoncée " + strings.TrimSpace(local[3]),
		Value: fmt.Sprintf("%02d:%02d", localHour, localMinute), Condition: local[0], SourceID: edition.Source,
	})
}

func (c *snapshot) answerNamedAgenda(question, text string) (documentaryAnswer, bool, error) {
	var result documentaryAnswer
	date := answerHas(text, "quand", "date", "quel jour")
	explicitTime := agendaAsksTime(text)
	announcementOnly := answerHas(text, "date de l annonce", "date documentaire", "date de la source", "date de publication", "publication originale")
	venue := answerHas(text, "ou est prevu", "ou est prevue", "ou aura lieu", "dans quel lieu", "dans quel hotel", "quel lieu", "quel est le lieu")
	participants := answerHas(text, "combien", "quel nombre", "nombre de") &&
		answerHas(text, "candidats", "participations", "participants") &&
		answerHas(text, "annonces", "annoncent", "annonce", "confirmation", "confirmees", "confirmes", "attendus", "communique")
	if !(date || venue || participants || explicitTime) || announcementOnly || c.contract.major("agenda") != dataMajor ||
		answerHas(text, "avant le", "apres le", "jusqu au", "entre le", "a compter du", "au plus tard le", "ou a", "ou au", "ou aux", "ou en") ||
		!answerHas(text, "audition", "auditions", "colloque", "conference", "debat", "evenement", "forum", "meeting", "meetings", "oral", "rendez vous", "rencontre", "reunion", "presentation", "salon") ||
		answerHas(text, "a eu lieu", "s est tenu", "s est tenue", "se sont tenus", "se sont tenues", "s est deroule", "s est deroulee", "ont participe", "etaient presents") {
		return result, false, nil
	}
	rows, err := c.answerRecords("agenda")
	if err != nil {
		// The optional agenda route must leave unrelated documentary requests available.
		return result, false, nil
	}
	query := agendaTitleKey(text)
	var person candidate
	if people, _ := c.answerCandidates(text); len(people) == 1 {
		person = people[0]
	}
	editions := make(map[namedAgendaEdition]map[string]bool)
	foundTitle := false
	dates := answerDates(question)
	announcement := agendaAnnouncementDate.FindAllStringSubmatch(text, -1)
	validDates := validAnswerDates(question)
	for _, row := range rows {
		edition := namedAgendaEdition{
			Title: row.str("title"), Date: row.str("date"), Venue: row.str("venue"), Source: row.str("source"),
			Time: row.str("time"), Timezone: row.str("timezone"), Note: row.str("note"),
		}
		key := agendaTitleKey(edition.Title)
		exactTitle := strings.Contains(key, " ") && answerHas(query, key) &&
			key != "reunion publique" && key != "meeting campagne" && key != "rencontre litteraire"
		if !exactTitle && person.ID != "" && person.ID == row.str("candidate") && answerHas(text, "presentation") && strings.HasPrefix(key, "presentation ") {
			city := normalize(row.str("city"))
			if city != "" && answerHas(text, "a "+city, "au "+city) {
				title := strings.TrimPrefix(key, "presentation ")
				exactTitle = len(strings.Fields(title)) >= 3 && answerHas(query, title)
			}
		}
		if (!exactTitle && !agendaMeetingMatches(text, person, row)) || !dayOK(edition.Date) ||
			row.str("status") != "annonce" && row.str("status") != "tenu" {
			continue
		}
		source := c.answerCitation(reference{SourceID: edition.Source})
		if source.ID == "" || source.Document == "" || source.URL == "" {
			continue
		}
		foundTitle = true
		if !validDates || !agendaEditionDatesMatch(text, edition.Date, source.Publication, dates, announcement) {
			continue
		}
		if editions[edition] == nil {
			editions[edition] = make(map[string]bool)
		}
		if id := row.str("candidate"); id != "" {
			editions[edition][id] = true
		}
	}
	if !foundTitle {
		return result, false, nil
	}
	const page = site + "/agenda/"
	result = newDocumentaryAnswer("breve")
	result.Title = "Rendez-vous de campagne"
	result.Coverage.URL = page
	result.Coverage.Scope = "Rendez-vous de campagne et leurs annonces documentées"
	result.Links = []answerLink{{"Consulter l’agenda de campagne", page}}
	if len(editions) != 1 {
		result.finish(0, "")
		if len(editions) > 1 {
			result.describe("ambigu", "annonce_a_preciser", "Plusieurs annonces correspondent au titre. Indiquez la date ou le communiqué recherché.")
		}
		return result, true, nil
	}
	var edition namedAgendaEdition
	var candidates map[string]bool
	for edition, candidates = range editions {
	}
	ref := reference{SourceID: edition.Source, Locator: "Annonce du rendez-vous"}
	proof := agendaSourcePassagesByID()[edition.Source]
	document := c.bySource[edition.Source]
	if proof.SourceURL != document.URL || document.Published == nil || proof.Publication != *document.Published ||
		proof.EventDate != edition.Date || agendaTitleKey(proof.EventTitle) != agendaTitleKey(edition.Title) || proof.Page < 1 {
		proof = agendaSourcePassage{}
	} else {
		ref.Fragment = "page=" + strconv.Itoa(proof.Page)
		ref.Locator = fmt.Sprintf("Page %d · Date, lieu et participations annoncés", proof.Page)
	}
	item := newAnswerItem(edition.Source, edition.Title, page)
	item.Date, item.Kind, item.Status = edition.Date, "evenement", "annonce"
	item.addSource(c.answerCitation(ref))
	if date {
		item.Facts = append(item.Facts, answerFact{Label: "Date annoncée de l’événement", Value: edition.Date, SourceID: ref.SourceID})
	}
	var times []answerFact
	if explicitTime || answerHas(text, "quand") {
		times = edition.timeFacts()
		item.Facts = append(item.Facts, times...)
	}
	if venue && edition.Venue != "" {
		place := edition.Venue
		if proof.Venue != "" && (place == proof.Venue || strings.HasPrefix(place, proof.Venue+",")) {
			place = proof.Venue
		}
		item.Facts = append(item.Facts, answerFact{Label: "Lieu annoncé de l’événement", Value: place, SourceID: ref.SourceID})
	}
	countDocumented := proof.ConfirmedCandidates != nil && *proof.ConfirmedCandidates == len(candidates)
	if participants && countDocumented {
		item.Facts = append(item.Facts, answerFact{Label: "Participations de candidats confirmées à la date du communiqué", Value: strconv.Itoa(*proof.ConfirmedCandidates), SourceID: ref.SourceID})
	}
	result.Title = item.Title
	result.Results = append(result.Results, item)
	result.finish(1, "Le rendez-vous est documenté par l’annonce citée.")
	if venue && edition.Venue == "" || participants && !countDocumented || explicitTime && len(times) == 0 {
		result.describe("partiel", "information_non_etablie", "Le rendez-vous est identifié. Le relevé ne permet de citer qu’une partie des éléments demandés.")
	}
	return result, true, nil
}

func agendaEditionDatesMatch(text, eventDate, publication string, dates []string, announcement [][]string) bool {
	if len(dates) == 0 && len(announcement) == 0 {
		for _, match := range documentaryMonth.FindAllStringSubmatch(text, -1) {
			if !strings.HasPrefix(eventDate, fmt.Sprintf("%s-%02d-", match[2], slices.Index(answerMonths, match[1])+1)) {
				return false
			}
		}
	}
	for _, match := range announcement {
		day, _ := strconv.Atoi(match[1])
		month := slices.Index(answerMonths, match[2]) + 1
		if !dayOK(publication) || !strings.HasSuffix(publication, fmt.Sprintf("-%02d-%02d", month, day)) ||
			match[3] != "" && !strings.HasPrefix(publication, match[3]+"-") {
			return false
		}
	}
	if slices.ContainsFunc(dates, func(date string) bool { return date != eventDate && date != publication }) {
		return false
	}
	for _, match := range agendaEventDayMonth.FindAllStringSubmatch(agendaAnnouncementDate.ReplaceAllString(text, " "), -1) {
		day, _ := strconv.Atoi(match[1])
		month := slices.Index(answerMonths, match[2]) + 1
		if !strings.HasSuffix(eventDate, fmt.Sprintf("-%02d-%02d", month, day)) {
			return false
		}
	}
	return true
}
