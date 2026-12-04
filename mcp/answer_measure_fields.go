package main

import (
	"cmp"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"
)

var (
	answerFicheMention = regexp.MustCompile(`(?i)\b(?:dans|sur|selon|de|d[’']apr[eè]s)\s+la\s+fiche\s+`)
	answerFicheClauses = regexp.MustCompile(`^((?:«[^»]+»|"[^"]+"|[^,;:«"])+)[,;:]\s*(.+)$`)
)

type measureField struct {
	key   string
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
		fields = append(fields, measureField{"beneficiaries", "Bénéficiaires", func(m measure) *string { return m.Beneficiaries }})
	} else if answerHas(text, "priorite", "priorites") {
		fields = append(fields, measureField{"beneficiaries", "Bénéficiaires", func(m measure) *string {
			// A list of beneficiaries does not establish an order of priority.
			if m.Beneficiaries != nil && answerHas(normalize(*m.Beneficiaries), "en priorite", "prioritaire", "prioritaires", "en premier") {
				return m.Beneficiaries
			}
			return nil
		}})
	}
	if answerHas(text, "echeance", "echeances", "calendrier", "date de mise en oeuvre", "delai de mise en oeuvre") {
		fields = append(fields, measureField{"timing", "Calendrier annoncé", func(m measure) *string { return m.Timing }})
	}
	if answerHas(text, "financement", "financements", "financee", "finance", "financer") {
		fields = append(fields, measureField{"financing", "Financement annoncé", func(m measure) *string { return m.Financing }})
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

	// Reserve room for the references supporting the requested fields.
	supplements := item.Sources
	item.Sources = nil
	missing := c.addEditorialMeasureFacts(&item, m, fields)
	support := item.Sources
	item.Sources = nil
	spare := answerSourceLimit - len(support)
	for _, s := range supplements {
		if !slices.Contains(support, s) {
			if spare == 0 {
				continue
			}
			spare--
		}
		item.addSource(s)
	}
	for _, s := range support {
		item.addSource(s)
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

func (c *snapshot) addEditorialMeasureFacts(item *answerItem, m measure, fields []measureField) []string {
	var missing []string
	for _, field := range fields {
		value := field.value(m)
		if value == nil || strings.TrimSpace(*value) == "" {
			missing = append(missing, field.label)
			continue
		}
		// Older fiches attribute the text to the fiche itself. A specific
		// original passage is eligible only when the editor marked this field.
		source := c.measureFieldSource(m, field.key)
		if source.ID == "" {
			source = editorialMeasureSource(*item)
		}
		fact := answerFact{Label: field.label, Value: *value, SourceID: source.ID, URLSource: source.URL}
		if len(item.Facts) < answerFactLimit && !slices.Contains(item.Facts, fact) {
			item.addSource(source)
			if slices.Contains(item.Sources, source) {
				item.Facts = append(item.Facts, fact)
			}
		}
	}
	return missing
}

func (c *snapshot) measureFieldSource(m measure, key string) answerSource {
	var source answerSource
	var anchored bool
	for _, ref := range m.SourceRefs {
		if !slices.Contains(ref.Fields, key) || strings.TrimSpace(ref.Locator) == "" {
			continue
		}
		s := c.answerCitation(ref)
		hasAnchor := ref.Fragment != ""
		if s.ID == "" || s.URL == "" || s.Document == "" {
			continue
		}
		order := cmp.Or(strings.Compare(s.URL, source.URL), strings.Compare(s.Passage, source.Passage), strings.Compare(s.ID, source.ID))
		if source.URL == "" || hasAnchor && !anchored || hasAnchor == anchored && order < 0 {
			source, anchored = s, hasAnchor
		}
	}
	return source
}
