package main

import (
	"fmt"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

var electionYear = regexp.MustCompile(`\b(?:presidentielle|scrutin presidentiel|election du president de la republique)(?: de| en)? ([0-9]{4})\b`)
var calendarAnnouncementDay = regexp.MustCompile(`\b(?:conseil des ministres|conseil|annonce|communique|elysee) du ([0-9]{1,2})(?:er)? ([a-z]+)\b`)

func asksElectionDates(text string) bool {
	return answerHas(text, "date", "dates", "quand", "quel jour", "calendrier electoral") &&
		answerHas(text, "presidentielle", "scrutin presidentiel", "election du president de la republique") &&
		!answerHas(text, "archive", "archives", "versions", "version", "historique", "presidentielle americaine", "presidentielle aux etats unis",
			"parrainage", "parrainages", "temps de parole", "temps d antenne", "campagne officielle", "inscription", "procuration", "depot de candidature") &&
		answerHas(text, "premier tour", "1er tour", "second tour", "deuxieme tour", "2e tour", "deux tours", "les tours", "calendrier electoral",
			"date de la presidentielle", "dates de la presidentielle", "quand aura lieu la presidentielle", "quand aura lieu la prochaine presidentielle")
}

func (c *snapshot) answerElectionDates(result *documentaryAnswer, question string) error {
	if c.contract.major("agenda") != dataMajor {
		result.describe("hors-perimetre", "calendrier_indisponible", "Cette édition ne contient pas le calendrier électoral.")
		return nil
	}
	var agenda struct {
		ElectionRounds []struct {
			ID, Kind, Date, Title string
			Sources               []string
		}
	}
	def := collections["agenda"]
	if err := readData(filepath.Join(c.root, "api", def.file), 2<<20, &agenda); err != nil {
		return err
	}
	if len(agenda.ElectionRounds) == 0 {
		result.describe("hors-perimetre", "calendrier_indisponible", "Cette édition ne contient pas le calendrier électoral.")
		return nil
	}
	text := normalize(question)
	first := answerHas(text, "premier tour", "1er tour")
	second := answerHas(text, "second tour", "deuxieme tour", "2e tour")
	years := electionYear.FindAllStringSubmatch(text, -1)
	dates := answerDates(question)
	mentionsAnnouncementDate := answerHas(text, "conseil des ministres du", "conseil du", "annonce du", "communique du", "elysee du")
	if !validAnswerDates(question) {
		result.describe("ambigu", "date_invalide", "Indiquez une date valide pour l’annonce ou le scrutin demandé.")
		return nil
	}
	announcementDay := ""
	if match := calendarAnnouncementDay.FindStringSubmatch(text); match != nil {
		month := slices.Index(answerMonths, match[2]) + 1
		day, _ := strconv.Atoi(match[1])
		announcementDay = fmt.Sprintf("-%02d-%02d", month, day)
	}
	if len(years) == 0 && answerHas(text, "a eu lieu", "avait eu lieu", "s est tenu", "s est tenue", "se sont tenus") {
		result.describe("ambigu", "edition_a_preciser", "Indiquez l’année de l’élection présidentielle à laquelle vous faites référence.")
		return nil
	}
	if answerHas(text, "outre mer", "polynesie francaise", "guadeloupe", "martinique", "guyane", "saint pierre et miquelon", "saint barthelemy", "saint martin", "consulat", "ambassade") {
		result.describe("partiel", "lieu_de_vote_a_verifier", "Le calendrier des deux tours précise les territoires qui votent la veille. Vérifiez la règle applicable à votre lieu de vote.")
		return nil
	}
	for _, round := range agenda.ElectionRounds {
		if round.ID != "premier-tour" && round.ID != "second-tour" || round.Kind != "announced" || !dayOK(round.Date) || round.Title == "" {
			continue
		}
		if first != second && first != (round.ID == "premier-tour") ||
			slices.ContainsFunc(years, func(year []string) bool { return !strings.HasPrefix(round.Date, year[1]+"-") }) {
			continue
		}
		item := newAnswerItem(round.ID, round.Title, result.Coverage.URL)
		item.Date, item.Kind = round.Date, "evenement"
		item.Status = "annonce"
		for _, sourceID := range round.Sources {
			source := c.answerCitation(reference{SourceID: sourceID, Locator: "Calendrier électoral " + round.Date[:4] + " · " + round.Title})
			if announcementDay != "" && !strings.HasSuffix(source.Publication, announcementDay) {
				continue
			}
			if slices.ContainsFunc(dates, func(date string) bool {
				return date != source.Publication && (mentionsAnnouncementDate || date != round.Date)
			}) {
				continue
			}
			item.addSource(source)
		}
		if len(item.Sources) == 0 {
			continue
		}
		item.Facts = append(item.Facts, answerFact{Label: "Date annoncée", Value: round.Date, SourceID: item.Sources[0].ID})
		result.Results = append(result.Results, item)
		if len(result.Results) == answerLimit {
			break
		}
	}
	result.finish(len(result.Results), "Le calendrier indique les dates annoncées. La page précise les territoires qui votent la veille.")
	return nil
}
