package main

import (
	"regexp"
	"strings"
	"time"
)

const answerBiographyLimit = 3

var presentCandidacy = regexp.MustCompile(`^(?:est (?:il|elle) (?:encore|toujours) candidat(?:e)?|maintient (?:il|elle) sa candidature)(?: presidentielle| a la presidentielle)?(?: apres (?:sa declaration|son annonce|son communique) de ([a-z]+) ([0-9]{4}))?$`)

// Only route explicit profile requests here. Any remaining subject still
// belongs to the proposal, vote or other documentary search.
func asksCandidateProfile(topic string) bool {
	if rest, ok := strings.CutSuffix(topic, " d"); ok {
		topic = rest + " de"
	}
	switch topic {
	case "qui est", "qui est le candidat", "qui est la candidate",
		"fiche de", "la fiche de", "fiche candidat", "fiche candidate", "fiche de candidature de",
		"donne moi la fiche de", "montre moi la fiche de", "ou trouver la fiche de",
		"biographie de", "quelle est la biographie de", "parcours de", "quel est le parcours de":
		return true
	default:
		return asksCandidateStatus(topic)
	}
}

func asksCandidateStatus(topic string) bool {
	if presentCandidacy.MatchString(topic) {
		return true
	}
	if rest, ok := strings.CutSuffix(topic, " d"); ok {
		topic = rest + " de"
	}
	switch strings.TrimSuffix(topic, " a la presidentielle") {
	case "statut de la candidature de", "quel est le statut de la candidature de",
		"quelle est la source du statut de la candidature de",
		"maintient il sa candidature", "maintient elle sa candidature", "est il toujours candidat", "est elle toujours candidate",
		"a t il retire sa candidature", "a t elle retire sa candidature":
		return true
	default:
		return false
	}
}

func (c *snapshot) matchesStatusDate(person candidate, topic string) bool {
	match := presentCandidacy.FindStringSubmatch(topic)
	if match == nil || match[1] == "" {
		return true
	}
	dates := []string{person.WithdrawnOn}
	if published := c.bySource[person.StatusSource].Published; published != nil {
		dates = append(dates, *published)
	}
	for _, day := range dates {
		date, err := time.Parse(time.DateOnly, day)
		if err == nil && normalize(answerDisplayMonths[date.Month()-1]) == match[1] && day[:4] == match[2] {
			return true
		}
	}
	return false
}

func (c *snapshot) answerCandidateProfile(result *documentaryAnswer, person candidate, topic string) {
	href := site + "/candidats/" + person.ID + "/"
	item := newAnswerItem(person.ID, person.Name, href)
	item.Person = person.ID
	result.Title = person.Name
	result.Coverage.URL = href
	result.Links = append([]answerLink{{"Consulter le dossier de " + person.Name, href}}, result.Links...)

	if !asksCandidateStatus(topic) {
		for _, fact := range person.Biography {
			source := c.answerCitation(fact.Reference)
			if strings.TrimSpace(fact.Text) == "" || source.ID == "" || source.URL == "" || source.Document == "" || source.Passage == "" {
				continue
			}
			item.Biography = append(item.Biography, answerBiographicalFact{Text: answerText(fact.Text, 360), Source: source})
			if len(item.Biography) == answerBiographyLimit {
				break
			}
		}
	}
	if len(item.Biography) > 0 {
		result.Links = append(result.Links, answerLink{"Lire le parcours", href + "#parcours"})
	}
	proof := c.answerCitation(reference{SourceID: person.StatusSource})
	item.addSource(proof)
	if len(item.Sources) == 0 {
		result.Results = append(result.Results, item)
		result.finish(1, "")
		result.describe("partiel", "source_statut_indisponible", "Le dossier est accessible. La source du statut de candidature est indisponible dans cette édition.")
		return
	}
	item.Status, item.Summary = person.Status, person.Party
	if dayOK(proof.Consultation) {
		item.Date, item.Kind = proof.Consultation, "consultation"
	}
	if dayOK(person.WithdrawnOn) {
		item.Facts = append(item.Facts, answerFact{Label: "Retrait de candidature", Value: person.WithdrawnOn, SourceID: proof.ID})
	}
	if asksCandidateStatus(topic) && item.Status != "" {
		item.Facts = append(item.Facts, answerFact{Label: "Statut de la candidature", Value: item.Status, SourceID: proof.ID})
	}
	result.Links = append(result.Links, answerLink{"Voir la source du statut dans le dossier", href + "#source-du-statut"})
	result.Results = append(result.Results, item)
	switch {
	case len(item.Biography) > 0:
		result.finish(1, "Le parcours et le statut de la candidature sont accompagnés de leurs sources.")
	case strings.Contains(topic, "biographie") || strings.Contains(topic, "parcours"):
		result.finish(1, "")
		result.describe("partiel", "parcours_non_documente", "Le statut de la candidature est documenté. Aucun élément biographique sourcé n’est disponible dans cette édition.")
	default:
		result.finish(1, "Le dossier indique le statut de la candidature dans le registre de Polradar et la source utilisée pour le documenter.")
	}
}
