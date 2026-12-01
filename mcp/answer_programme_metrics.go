package main

import (
	"regexp"
	"slices"
	"strings"
)

var programmeMetricQuestion = regexp.MustCompile(`\b(?:combien|quel montant|quel nombre|quelle duree|quel ratio)\b`)
var programmeMetricNext = regexp.MustCompile(`\bet (?:combien|quel montant|quel nombre|quelle duree|quel ratio)\b`)
var programmeMetricPeriod = regexp.MustCompile(`\b(?:par |(?:en|sur) (?:un|une|[0-9]+) )(?:an|ans|annee|annees|trimestre|mois|semaine|semaines|jour|jours|heure|heures)\b`)

var programmeMetricPhrases = strings.NewReplacer(
	" revenus salariaux ", " revenus du travail ",
	" garder integralement ", " cumul integral ", " cumuler integralement ", " cumul integral ",
	" chaque annee ", " par an ",
	" faire intervenir des medecins ", " medecins ",
	" zones sous dotees ", " zone sous dotee ",
)

var programmeMetricWords = map[string]string{
	"former": "formation", "formes": "formation",
	"recruter": "recrutement", "recrutes": "recrutement",
	"euros": "euro", "prives": "prive", "publics": "public",
	"reprend": "reprise", "reprendre": "reprise", "salaire": "revenus du travail",
	"annuellement": "par an", "minimale": "minimum", "minimal": "minimum",
}

// These words describe the reader's question, not a document's scope.
var programmeMetricFraming = wordSet("combien montant nombre duree ratio temps pendant fixe fixer objectif volet permettrait touche " +
	"envisage envisagee envisages prevues prevue")
var programmeDurationUnits = wordSet("an ans annee annees mois semaine semaines jour jours heure heures minute minutes")

func programmeMetricText(text string) string {
	words := strings.Fields(programmeMetricPhrases.Replace(" " + normalize(text) + " "))
	for i, word := range words {
		if canonical := programmeMetricWords[word]; canonical != "" {
			words[i] = canonical
		}
	}
	return strings.Join(words, " ")
}

type programmeMetricRequest struct {
	terms, periods []string
	duration       bool
	financeUnit    string
}

func programmeMetricRequests(topic string) []programmeMetricRequest {
	if !programmeMetricQuestion.MatchString(topic) || answerHas(topic, "parti", "formation politique", "groupe parlementaire", "contre budget") {
		return nil
	}
	parts := []string{topic}
	if where := programmeMetricNext.FindAllStringIndex(topic, 2); len(where) > 0 {
		if len(where) != 1 || !programmeMetricQuestion.MatchString(topic[:where[0][0]]) {
			return nil
		}
		parts = []string{topic[:where[0][0]], topic[where[0][0]+3:]}
	}
	requests := make([]programmeMetricRequest, 0, len(parts))
	for _, part := range parts {
		text := programmeMetricText(part)
		terms := slices.DeleteFunc(answerTerms(text), func(word string) bool { return programmeMetricFraming[word] })
		if len(terms) < 2 {
			return nil
		}
		financeUnit := ""
		for _, unit := range []string{"euro prive", "euro public"} {
			if answerHas(text, "combien d "+unit) {
				financeUnit = unit
				break
			}
		}
		requests = append(requests, programmeMetricRequest{
			terms:       terms,
			periods:     programmeMetricPeriod.FindAllString(text, -1),
			duration:    answerHas(text, "combien de temps", "quelle duree"),
			financeUnit: financeUnit,
		})
	}
	return requests
}

func programmeMetricFactText(fact answerFact) string {
	return programmeMetricText(fact.Label + " " + fact.Unit + " " + fact.Period + " " + fact.Basis)
}

func (request programmeMetricRequest) facts(item answerItem, language map[string]bool) []answerFact {
	for _, term := range request.terms {
		if !language[term] {
			return nil
		}
	}
	unitTerms := map[string]bool{}
	for _, fact := range item.Facts {
		for word := range indexedTerms(programmeMetricText(fact.Unit)) {
			unitTerms[word] = true
		}
	}
	var matches []answerFact
	best := -1
	for _, fact := range item.Facts {
		unit := programmeMetricText(fact.Unit)
		first, _, _ := strings.Cut(unit, " ")
		if request.duration && !programmeDurationUnits[first] ||
			request.financeUnit != "" && unit != request.financeUnit ||
			!slices.ContainsFunc(item.Sources, func(s answerSource) bool { return s.ID == fact.SourceID && s.Passage != "" }) {
			continue
		}
		factText := programmeMetricFactText(fact)
		if slices.ContainsFunc(request.periods, func(period string) bool { return !answerHas(factText, period) }) {
			continue
		}
		words := indexedTerms(factText)
		if slices.ContainsFunc(request.terms, func(term string) bool { return unitTerms[term] && !words[term] }) {
			continue
		}
		score := 0
		for _, term := range request.terms {
			if words[term] {
				score++
			}
		}
		if score == 0 || score < best {
			continue
		}
		if score > best {
			matches, best = nil, score
		}
		matches = append(matches, fact)
	}
	return matches
}

// Require all terms of each question, exactly one match, and a source for the
// requested measure. The ordinary search still handles other formulations.
func (c *snapshot) answerProgrammeMetrics(result *documentaryAnswer, person candidate, topic string) {
	requests := programmeMetricRequests(topic)
	if person.WithdrawnOn != "" || len(requests) == 0 {
		return
	}
	items := make([]answerItem, len(requests))
	for _, index := range c.searchIndex.candidates[person.ID] {
		m := c.Measures[index]
		if !programmeAuthorMatches(m, person, "personnel") || len(m.Metrics)+len(m.Amounts) == 0 {
			continue
		}
		item := c.measureAnswer(m)
		language := indexedTerms(programmeMetricText(item.Title + " " + item.Summary + " " + m.Theme))
		for _, fact := range item.Facts {
			for word := range indexedTerms(programmeMetricFactText(fact)) {
				language[word] = true
			}
		}
		for i, request := range requests {
			if facts := request.facts(item, language); len(facts) == 1 {
				if items[i].ID != "" {
					return
				}
				items[i] = item
				items[i].Facts = facts
			}
		}
	}
	if slices.ContainsFunc(items, func(item answerItem) bool { return item.ID == "" }) {
		return
	}
	if len(items) == 2 && items[0].ID == items[1].ID {
		if items[0].Facts[0] != items[1].Facts[0] {
			items[0].Facts = append(items[0].Facts, items[1].Facts[0])
		}
		items = items[:1]
	}
	result.Results = items
	result.Coverage.Scope = "Chiffres sourcés des propositions attribuées à " + person.Name
	result.finish(len(items), "Les chiffres reprennent les unités du document cité.")
}
