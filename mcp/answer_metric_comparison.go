package main

import (
	"slices"
	"strings"
)

// Compare only two independently referenced proposals. Party programmes are
// attributed using the signature of the source of the metric itself.
var comparisonVocabulary = strings.NewReplacer(
	" remunerations ", " salaire ", " remuneration ", " salaire ", " salaires ", " salaire ",
	" enseignantes ", " enseignants ", " enseignante ", " enseignant ",
	" relancer ", " construire ", " revalorisation ", " hausse ", " augmentation ", " hausse ",
)

func comparisonTerms(s string) string {
	words := strings.Fields(normalize(s))
	for i, word := range words {
		words[i] = strings.TrimSpace(comparisonVocabulary.Replace(" " + word + " "))
	}
	return strings.Join(words, " ")
}

func (c *snapshot) comparisonMetric(person candidate, party, percent bool, terms []string) (answerItem, bool) {
	var selected answerItem
	for _, idx := range c.searchIndex.candidates[person.ID] {
		m := c.Measures[idx]
		if m.Candidate != person.ID || party && m.Scope != "parti" || !party && (person.WithdrawnOn != "" || !programmeAuthorMatches(m, person, "personnel")) {
			continue
		}
		title := indexedTerms(comparisonTerms(m.Title))
		hits := 0
		for _, term := range terms {
			if programmePassageTerm(title, term) {
				hits++
			}
		}
		if hits < 2 {
			continue
		}
		item := c.measureAnswer(m)
		if len(item.Facts) != 1 || item.Version == "" {
			continue
		}
		fact := item.Facts[0]
		words := indexedTerms(comparisonTerms(m.Title + " " + fact.Label + " " + fact.Unit))
		if fact.Unit == "" || (fact.Unit == "%") != percent || slices.ContainsFunc(terms, func(term string) bool { return !programmePassageTerm(words, term) }) {
			continue
		}
		ref, ambiguous := answerFactReference(fact, item.Sources)
		if ambiguous || ref.Passage == "" {
			return answerItem{}, false
		}
		if party {
			signer := documentDivergenceAuthor(c.DocumentAuthors[ref.ID])
			if normalize(signer) != normalize(person.Party) || m.DisplayAuthor != "Document de parti" && normalize(m.DisplayAuthor) != normalize(signer) {
				return answerItem{}, false
			}
			item.Author = signer
			item.Person = ""
		}
		if selected.ID != "" {
			return answerItem{}, false
		}
		item.Sources = []answerSource{ref}
		selected = item
	}
	return selected, selected.ID != ""
}

func (c *snapshot) recoverMetricComparison(result *documentaryAnswer, question, topic string, people []candidate) {
	percent := answerHas(topic, "pourcentages", "pourcentage", "taux")
	if !answerHas(topic, "et") || (!percent && !answerHas(topic, "combien")) || !validAnswerDates(question) || answerYear.MatchString(question) || len(answerDates(question)) != 0 ||
		answerHas(topic, "sauf", "sans", "pas", "hors", "si", "plus", "moins", "par an", "contre", "avant", "apres", "seulement", "uniquement", "ou", "ecart", "difference", "cumul", "ratio") {
		return
	}
	party := len(people) == 0
	if party {
		for _, person := range c.Candidates {
			name := normalize(person.Party)
			if strings.Contains(name, " ") && answerHas(topic, name) {
				people = append(people, person)
			}
		}
		if len(people) != 2 {
			return
		}
		slices.SortFunc(people, func(a, b candidate) int {
			return strings.Index(topic, normalize(a.Party)) - strings.Index(topic, normalize(b.Party))
		})
		for _, p := range people {
			topic = strings.ReplaceAll(" "+topic+" ", " "+normalize(p.Party)+" ", " ")
		}
	}
	if len(people) != 2 || people[0].ID == people[1].ID {
		return
	}
	terms := slices.DeleteFunc(answerTerms(comparisonTerms(topic)), func(s string) bool { return answerHas("chez respectivement figurent pourcentages pourcentage taux", s) })
	if len(terms) < 2 {
		return
	}
	a, ok := c.comparisonMetric(people[0], party, percent, terms)
	if !ok {
		return
	}
	b, ok := c.comparisonMetric(people[1], party, percent, terms)
	if !ok || a.Author == b.Author || a.Facts[0].Unit != b.Facts[0].Unit {
		return
	}
	// Relaunching an existing project need not mean new construction.
	if answerHas(topic, "relancer", "construire") && (a.Facts[0].Label == "" || a.Facts[0].Label != b.Facts[0].Label) {
		return
	}
	*result = newDocumentaryAnswer("comparaison")
	result.Results = []answerItem{a, b}
	result.Coverage.Scope = "Deux propositions chiffrées, dans les conditions propres à chaque document"
	result.finish(2, "Les valeurs sont celles des deux documents. Les conditions et les horizons peuvent différer.")
}
