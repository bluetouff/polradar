package main

import (
	"slices"
	"strings"
)

func programmePassageTerm(index map[string]bool, term string) bool {
	return index[term] || len(term) >= 5 && (index[strings.TrimSuffix(term, "s")] || index[term+"s"])
}

// After ordinary search, return an explicitly documented passage as partial
// evidence. All amounts and dates still require the usual exact selection.
func (c *snapshot) answerProgrammePassage(result *documentaryAnswer, person candidate, topic string) {
	if programmeMetricQuestion.MatchString(topic) || programmeGapYear.MatchString(topic) || answerHas(topic, programmeMetricMonths...) ||
		answerHas(topic, "quel age", "quelle date", "quel taux", "quel prix", "quelle proportion", "quand") {
		return
	}
	terms := indexedTerms(topic)
	var selected answerItem
	for _, index := range c.searchIndex.candidates[person.ID] {
		m := c.Measures[index]
		if !programmeAuthorMatches(m, person, "personnel") {
			continue
		}
		for _, ref := range m.SourceRefs {
			if ref.Fact == nil {
				continue
			}
			subject := answerTerms(normalize(ref.Fact.Subject))
			if len(subject) == 0 || slices.ContainsFunc(subject, func(term string) bool { return !programmePassageTerm(terms, term) }) {
				continue
			}
			source := c.answerCitation(ref)
			fact := ref.documentedFact(source.URL)
			if fact == nil || source.Document == "" {
				continue
			}
			if selected.ID != "" {
				return
			}
			selected = c.measureAnswer(m)
			selected.Sources = []answerSource{source}
			selected.Facts = []answerFact{*fact}
			selected.Summary = ""
		}
	}
	if selected.ID != "" {
		result.Results = []answerItem{selected}
		result.finish(1, "")
		result.describe("partiel", "passage_pertinent", "Ce passage documente un élément de la question.")
	}
}
