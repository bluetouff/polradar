package main

import (
	"regexp"
	"strings"
	"unicode/utf8"
)

var (
	answerFicheMention = regexp.MustCompile(`(?i)\b(?:dans|sur|selon|de|d[’']apr[eè]s)\s+la\s+fiche\s+`)
	answerFicheClauses = regexp.MustCompile(`^((?:«[^»]+»|"[^"]+"|[^,;:«"])+)[,;:]\s*(.+)$`)
)

type measureField struct {
	label string
	value func(measure) *string
}

func ficheFieldQuestion(question string) (string, string) {
	pos := answerFicheMention.FindStringIndex(question)
	if pos == nil {
		return "", ""
	}
	if request := strings.TrimSpace(question[:pos[0]]); request != "" {
		return question[pos[1]:], request
	}
	// Keep the description of the fiche separate from the requested field.
	if groups := answerFicheClauses.FindStringSubmatch(question[pos[1]:]); len(groups) == 3 {
		return groups[1], groups[2]
	}
	return "", ""
}

func requestedFicheFields(request string) []measureField {
	text := normalize(request)
	var fields []measureField
	if answerHas(text, "beneficiaire", "beneficiaires", "public vise", "publics vises", "qui est concerne", "qui sont concernes") {
		fields = append(fields, measureField{"Bénéficiaires", func(m measure) *string { return m.Beneficiaries }})
	} else if answerHas(text, "priorite", "priorites") {
		fields = append(fields, measureField{"Bénéficiaires", func(m measure) *string {
			// A list of beneficiaries does not establish an order of priority.
			if m.Beneficiaries != nil && answerHas(normalize(*m.Beneficiaries), "en priorite", "prioritaire", "prioritaires", "en premier") {
				return m.Beneficiaries
			}
			return nil
		}})
	}
	if answerHas(text, "echeance", "echeances", "calendrier", "date de mise en oeuvre", "delai de mise en oeuvre") {
		fields = append(fields, measureField{"Calendrier annoncé", func(m measure) *string { return m.Timing }})
	}
	if answerHas(text, "financement", "financements", "financee", "finance", "financer") {
		fields = append(fields, measureField{"Financement annoncé", func(m measure) *string { return m.Financing }})
	}
	return fields
}

func (c *snapshot) answerFicheFields(result *documentaryAnswer, question string) (bool, error) {
	reference, request := ficheFieldQuestion(question)
	fields := requestedFicheFields(request)
	if len(fields) == 0 {
		return false, nil
	}
	people, subject := c.answerCandidates(normalize(reference))
	if len(people) > 1 {
		result.describe("ambigu", "fiche_a_preciser", "Indiquez un seul dossier ou l’identifiant exact de la fiche.")
		return true, nil
	}
	var id string
	for _, candidateID := range answerID.FindAllString(strings.ToLower(reference), -1) {
		if _, ok := c.byID[candidateID]; !ok {
			continue
		}
		if id != "" && id != candidateID {
			result.describe("ambigu", "fiche_a_preciser", "Indiquez une seule fiche pour consulter ses champs.")
			return true, nil
		}
		id = candidateID
	}

	var m measure
	exact := id != ""
	if exact {
		m = c.Measures[c.byID[id]]
	} else {
		m, exact = c.requestedMeasure(reference)
	}
	if exact && len(people) == 1 && m.Candidate != people[0].ID {
		result.finish(0, "")
		return true, nil
	}
	if !exact {
		words := programmeWords(subject)
		if words == "" || utf8.RuneCountInString(words) > maxSearchQueryLength {
			result.describe("ambigu", "fiche_a_preciser", "Indiquez le sujet ou l’identifiant exact de la fiche.")
			return true, nil
		}
		args := searchArgs{Query: words, Limit: answerLimit}
		if len(people) == 1 {
			args.Candidate = people[0].ID
		}
		data, empty, err := c.matchMeasures(args)
		if err != nil {
			return true, err
		}
		if empty {
			result.finish(0, "")
			return true, nil
		}
		page := data.(map[string]any)
		total := page["total"].(int)
		rows := page["resultats"].([]map[string]any)
		if total > 1 {
			result.Coverage.Total = &total
			result.describe("ambigu", "fiche_a_preciser", "Plusieurs fiches correspondent au sujet. Indiquez celle dont vous souhaitez consulter les champs.")
			for _, row := range rows {
				m := c.Measures[c.byID[row["id"].(string)]]
				result.Links = append(result.Links, answerLink{m.Title, measureURL(m.ID, m.Revision)})
			}
			return true, nil
		}
		m = c.Measures[c.byID[rows[0]["id"].(string)]]
	}
	c.answerFieldsFromMeasure(result, m, fields)
	return true, nil
}

func (c *snapshot) answerFieldsFromMeasure(result *documentaryAnswer, m measure, fields []measureField) {
	item := c.measureAnswer(m)
	item.Facts = item.Facts[:0]
	result.Title = item.Title
	result.Coverage.Scope = "Champs documentaires de la fiche désignée"
	result.Coverage.URL = item.URL
	result.Links = []answerLink{{"Consulter la fiche et les références d’origine", item.URL}}
	if len(item.Sources) == 0 {
		result.Results = append(result.Results, item)
		result.finish(1, "")
		result.describe("partiel", "piece_non_disponible", "La fiche est identifiée. Aucune référence d’origine n’est disponible pour préciser les champs demandés.")
		return
	}

	// These editorial fields belong to the whole fiche. The corpus does not
	// assign each one to a specific passage among its original references.
	facts, missing := editorialMeasureFacts(m, item, fields)
	if len(facts) != 0 {
		item.Sources = item.Sources[:min(len(item.Sources), answerSourceLimit-1)]
		item.addSource(editorialMeasureSource(item))
		item.Facts = facts
	}
	result.Results = append(result.Results, item)
	result.finish(1, "Les champs demandés reprennent le texte de la fiche et ses références.")
	if len(missing) != 0 {
		result.describe("partiel", "champ_fiche_manquant", "La fiche est identifiée. Champs à préciser dans cette édition · "+strings.Join(missing, ", ")+".")
	}
}

func editorialMeasureSource(item answerItem) answerSource {
	return answerSource{
		ID: "polradar-fiche:" + item.ID, Document: "Fiche Polradar · " + item.Title, URL: item.URL,
		Passage: "Champs documentaires de la fiche", Consultation: item.Date,
	}
}

func editorialMeasureFacts(m measure, item answerItem, fields []measureField) ([]answerFact, []string) {
	var facts []answerFact
	var missing []string
	for _, field := range fields {
		value := field.value(m)
		if value == nil || strings.TrimSpace(*value) == "" {
			missing = append(missing, field.label)
			continue
		}
		facts = append(facts, answerFact{Label: field.label, Value: *value, SourceID: editorialMeasureSource(item).ID})
	}
	return facts, missing
}
