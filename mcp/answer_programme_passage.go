package main

import (
	"cmp"
	"slices"
	"strings"
)

func programmePassageTerm(index map[string]bool, term string) bool {
	return index[term] || len(term) >= 5 && (index[strings.TrimSuffix(term, "s")] || index[term+"s"])
}

type programmePassageKey struct {
	subject, label                          string
	scope, edition, basis, unit             string
	period, condition, value                string
	documentAuthor, documentKind, published string
}

type programmePassage struct {
	key     programmePassageKey
	measure uint32
	fact    answerFact
	source  answerSource
}

func passageTextKey(text string) string {
	// Preserve symbols such as inequalities and decimal separators.
	return strings.ToLower(strings.Join(strings.Fields(text), " "))
}

func compareProgrammePassageKeys(a, b programmePassageKey) int {
	return cmp.Or(cmp.Compare(strings.Count(b.subject, " "), strings.Count(a.subject, " ")),
		cmp.Compare(a.subject, b.subject), cmp.Compare(a.label, b.label),
		cmp.Compare(a.scope, b.scope), cmp.Compare(a.edition, b.edition),
		cmp.Compare(a.documentAuthor, b.documentAuthor), cmp.Compare(a.documentKind, b.documentKind), cmp.Compare(a.published, b.published),
		cmp.Compare(a.basis, b.basis), cmp.Compare(a.unit, b.unit),
		cmp.Compare(a.period, b.period), cmp.Compare(a.condition, b.condition), cmp.Compare(a.value, b.value))
}

func (a programmePassageKey) sameContext(b programmePassageKey) bool {
	return a.scope == b.scope && a.edition == b.edition && a.basis == b.basis &&
		a.unit == b.unit && a.period == b.period && a.condition == b.condition &&
		a.documentAuthor == b.documentAuthor && a.documentKind == b.documentKind && a.published == b.published
}

// After ordinary search, return an explicitly documented passage as partial
// evidence. All amounts and dates still require the usual exact selection.
func (c *snapshot) answerProgrammePassage(result *documentaryAnswer, person candidate, topic string) {
	if programmeMetricQuestion.MatchString(topic) || programmeGapYear.MatchString(topic) || answerHas(topic, programmeMetricMonths...) ||
		answerHas(topic, "quel age", "quelle date", "quel taux", "quel prix", "quelle proportion", "quand") {
		return
	}
	terms := indexedTerms(topic)
	var passages []programmePassage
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
			if fact == nil || source.ID == "" || source.Document == "" {
				continue
			}
			slices.Sort(subject)
			edition := passageTextKey(m.Edition)
			if edition == "" {
				// Without an explicit edition, only compare passages on the same fiche.
				edition = "fiche:" + m.ID
			}
			value := "texte:" + passageTextKey(fact.Value)
			if number := numericDocumentValue(fact.Value); number != nil {
				value = "nombre:" + number.RatString()
			}
			passages = append(passages, programmePassage{
				key: programmePassageKey{
					subject: strings.Join(subject, " "), label: passageTextKey(fact.Label),
					scope: m.Scope, edition: edition,
					basis: passageTextKey(fact.Basis), unit: passageTextKey(fact.Unit), period: passageTextKey(fact.Period),
					condition: passageTextKey(fact.Condition), value: value,
					documentAuthor: documentDivergenceAuthor(c.DocumentAuthors[ref.SourceID]),
					documentKind:   c.bySource[ref.SourceID].Kind, published: source.Publication,
				},
				measure: index, fact: *fact, source: source,
			})
		}
	}
	if len(passages) == 0 {
		return
	}
	slices.SortFunc(passages, func(a, b programmePassage) int {
		return cmp.Or(compareProgrammePassageKeys(a.key, b.key),
			cmp.Compare(c.Measures[a.measure].ID, c.Measures[b.measure].ID),
			cmp.Compare(a.source.ID, b.source.ID), cmp.Compare(a.source.URL, b.source.URL),
			cmp.Compare(a.source.Passage, b.source.Passage), cmp.Compare(a.fact.Value, b.fact.Value),
			cmp.Compare(a.fact.Label, b.fact.Label), cmp.Compare(a.fact.Basis, b.fact.Basis))
	})
	var groups [][]programmePassage
	for start := 0; start < len(passages); {
		end := start + 1
		for end < len(passages) && passages[end].key == passages[start].key {
			end++
		}
		groups = append(groups, passages[start:end])
		start = end
	}
	c.presentProgrammePassages(result, groups)
}

func (c *snapshot) presentProgrammePassages(result *documentaryAnswer, groups [][]programmePassage) {
	const (
		compatible = iota
		differentContexts
		unqualifiedDifference
		contradictory
	)
	severity := compatible
	var priority []int
	for i := 1; i < len(groups); i++ {
		first, second := groups[i-1][0], groups[i][0]
		a, b := first.key, second.key
		if a.subject != b.subject || a.label != b.label {
			continue
		}
		if a.sameContext(b) {
			if a.value == b.value {
				continue
			}
			if c.programmePassagesConflict(first, second) {
				severity, priority = contradictory, []int{i - 1, i}
				break
			}
			if severity < unqualifiedDifference {
				severity, priority = unqualifiedDifference, []int{i - 1, i}
			}
			continue
		}
		if severity == compatible {
			severity, priority = differentContexts, []int{i - 1, i}
		}
	}
	order := append(make([]int, 0, len(groups)), priority...)
	matched := make(map[uint32]bool)
	for i := range groups {
		matched[groups[i][0].measure] = true
		if !slices.Contains(priority, i) {
			order = append(order, i)
		}
	}

	items := make(map[uint32]int, answerLimit)
	var selected []int
	truncated := false
	for _, i := range order {
		proof := groups[i][0]
		n, ok := items[proof.measure]
		if !ok {
			if len(result.Results) == answerLimit {
				truncated = true
				continue
			}
			m := c.Measures[proof.measure]
			item := c.measureAnswer(m)
			item.Facts, item.Sources = item.Facts[:0], item.Sources[:0]
			item.Summary = ""
			if severity != compatible && m.Edition != "" {
				item.Summary = "Édition du document · " + m.Edition
			}
			n = len(result.Results)
			items[proof.measure] = n
			result.Results = append(result.Results, item)
		}
		item := &result.Results[n]
		if len(item.Facts) == answerFactLimit ||
			len(item.Sources) == answerSourceLimit && !slices.Contains(item.Sources, proof.source) {
			truncated = true
			continue
		}
		item.Facts = append(item.Facts, proof.fact)
		item.addSource(proof.source)
		selected = append(selected, i)
	}
	// Preserve the primary source of every returned fact before adding its
	// corroborating passages to the bounded list of sources.
	for _, i := range selected {
		item := &result.Results[items[groups[i][0].measure]]
		for _, proof := range groups[i][1:] {
			if slices.Contains(item.Sources, proof.source) {
				continue
			}
			if len(item.Sources) == answerSourceLimit {
				truncated = true
				break
			}
			item.addSource(proof.source)
		}
	}

	total := len(matched)
	result.Coverage.Total = &total
	state, reason, explanation := "partiel", "passage_pertinent", "Les passages ci-dessous documentent des éléments de la question."
	switch severity {
	case contradictory:
		state, reason, explanation = "ambigu", "passages_contradictoires", "Les passages donnent des valeurs incompatibles dans le même périmètre documenté. Vérifiez chacun à son repère avant de retenir une valeur."
	case unqualifiedDifference:
		state, reason, explanation = "ambigu", "passages_a_verifier", "Les passages donnent des valeurs ou formulations différentes. Lisez chaque repère pour vérifier l’attribution et leur périmètre avant de qualifier l’écart."
	case differentContexts:
		state, reason, explanation = "ambigu", "perimetres_a_preciser", "Des passages répondent au même élément avec des valeurs ou des conditions différentes selon le périmètre. Précisez l’édition, le statut ou la condition recherchée."
	}
	if truncated {
		explanation += " La liste des faits ou des sources affichés est limitée."
	}
	result.describe(state, reason, explanation)
}

func (c *snapshot) programmePassagesConflict(a, b programmePassage) bool {
	if !strings.HasPrefix(a.key.value, "nombre:") || !strings.HasPrefix(b.key.value, "nombre:") || sameDocumentAddress(a.source.URL, b.source.URL) {
		return false
	}
	first := documentDivergenceClaim{measure: c.Measures[a.measure], source: a.source, author: a.key.documentAuthor, subject: a.key.subject, fact: a.fact}
	second := documentDivergenceClaim{measure: c.Measures[b.measure], source: b.source, author: b.key.documentAuthor, subject: b.key.subject, fact: b.fact}
	return comparableDocumentScope(first, second, a.key.documentKind, b.key.documentKind)
}
