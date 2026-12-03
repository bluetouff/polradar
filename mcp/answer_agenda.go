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

type namedAgendaEdition struct{ Title, Date, Venue, Source string }

func (c *snapshot) answerNamedAgenda(question, text string) (documentaryAnswer, bool, error) {
	var result documentaryAnswer
	date := answerHas(text, "quand", "quelle date", "quel jour", "quelle est la date")
	venue := answerHas(text, "ou est prevu", "ou est prevue", "ou aura lieu", "dans quel lieu", "dans quel hotel", "quel lieu", "quel est le lieu")
	participants := answerHas(text, "combien", "quel nombre", "nombre de") &&
		answerHas(text, "candidats", "participations", "participants") &&
		answerHas(text, "annonces", "annoncent", "annonce", "confirmation", "confirmees", "confirmes", "attendus", "communique")
	if !(date || venue || participants) || c.contract.major("agenda") != dataMajor ||
		!answerHas(text, "audition", "auditions", "colloque", "conference", "debat", "evenement", "forum", "meeting", "oral", "rendez vous", "rencontre", "salon") ||
		answerHas(text, "a eu lieu", "s est tenu", "s est tenue", "se sont tenus", "se sont tenues", "s est deroule", "s est deroulee", "ont participe", "etaient presents") {
		return result, false, nil
	}
	rows, err := c.answerRecords("agenda")
	if err != nil {
		// The optional agenda route must leave unrelated documentary requests available.
		return result, false, nil
	}
	query := agendaTitleKey(text)
	editions := make(map[namedAgendaEdition]map[string]bool)
	foundTitle := false
	dates := answerDates(question)
	announcement := agendaAnnouncementDate.FindAllStringSubmatch(text, -1)
	validDates := validAnswerDates(question)
	for _, row := range rows {
		edition := namedAgendaEdition{Title: row.str("title"), Date: row.str("date"), Venue: row.str("venue"), Source: row.str("source")}
		key := agendaTitleKey(edition.Title)
		if !strings.Contains(key, " ") || !answerHas(query, key) || !dayOK(edition.Date) ||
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
	if venue && edition.Venue == "" || participants && !countDocumented {
		result.describe("partiel", "information_non_etablie", "Le rendez-vous est identifié. Le relevé ne permet de citer qu’une partie des éléments demandés.")
	}
	return result, true, nil
}

func agendaEditionDatesMatch(text, eventDate, publication string, dates []string, announcement [][]string) bool {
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
	for _, match := range answerVoteDayMonth.FindAllStringSubmatch(agendaAnnouncementDate.ReplaceAllString(text, " "), -1) {
		day, _ := strconv.Atoi(match[1])
		month := slices.Index(answerMonths, match[2]) + 1
		if !strings.HasSuffix(eventDate, fmt.Sprintf("-%02d-%02d", month, day)) {
			return false
		}
	}
	return true
}
