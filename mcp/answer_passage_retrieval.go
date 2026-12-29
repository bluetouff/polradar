package main

import (
	"cmp"
	"slices"
	"strings"
	"unicode"
)

var passageQuestionFraming = wordSet("prevoir prevoirait souhaiterait envisage designe designer veut ferait pourrait permettrait donne donner precise indique indiquee mentionnee " +
	"niveau partir nombre concerne propose t primer retenir retenirait")

type relatedPassage struct {
	measure
	matches, titleMatches int
}

func compareRelatedPassages(a, b relatedPassage) int {
	return cmp.Or(cmp.Compare(b.matches, a.matches), cmp.Compare(b.titleMatches, a.titleMatches))
}

var personalPassageFraming = wordSet("programme programmes volet question dossier annonce annonces campagne " +
	"serait seraient est sont davantage partir mention passage conditions textes original evoque")

func (c *snapshot) answerRelatedPersonalPassages(result *documentaryAnswer, person candidate, topic string) {
	// This fallback identifies documents. A quantified answer still requires
	// the strict matching path for the requested unit, subject and conditions.
	if person.WithdrawnOn != "" || strings.ContainsFunc(topic, unicode.IsDigit) || answerHas(topic, "http", "https") ||
		programmeMetricQuestion.MatchString(topic) || programmeGapYear.MatchString(topic) || answerHas(topic, programmeMetricMonths...) ||
		answerHas(topic, "quel age", "quelle date", "quel taux", "quel prix", "quelle proportion", "quand") ||
		answerHas(topic, "parti", "formation politique", "groupe parlementaire", "contre budget", "protocole d accord") ||
		answerHas(topic, "si", "en cas de", "lorsque", "apres", "avant", "a condition", "a condition que", "sauf", "hors", "sans", "uniquement", "seulement") {
		return
	}
	terms := slices.DeleteFunc(answerTerms(topic), func(term string) bool {
		return passageQuestionFraming[term] || personalPassageFraming[term]
	})
	if len(terms) < 3 {
		return
	}
	var matches []relatedPassage
	for _, index := range c.searchIndex.candidates[person.ID] {
		m := c.Measures[index]
		if !programmeAuthorMatches(m, person, "personnel") {
			continue
		}
		if hit, ok := c.matchRelatedPassage(m, len(m.SourceRefs), terms, 1, 3); ok {
			hit.Metrics, hit.Amounts = nil, nil
			matches = append(matches, hit)
		}
	}
	best := bestRelatedPassages(matches)
	total := len(best)
	if total == 0 {
		return
	}
	for _, hit := range best[:min(total, answerLimit)] {
		item := c.measureAnswer(hit.measure)
		if total == 1 && personalStatementCovered(hit.measure, item, topic, terms) {
			// The ranked passage supports the answer. The current fiche and its
			// translation can also describe other passages: keep their citations.
			for _, ref := range c.Measures[c.byID[hit.ID]].SourceRefs {
				item.addSource(c.answerCitation(ref))
			}
			result.Results = append(result.Results, item)
			result.Coverage.URL = item.URL
			result.Coverage.Scope = "Passage sourcé de la fiche du candidat"
			result.finish(1, "La fiche et le passage cité documentent cette prise de position.")
			return
		}
		item.Facts = item.Facts[:0]
		result.Results = append(result.Results, item)
	}
	result.Coverage.Total = &total
	result.Coverage.Scope = "Passages de fiches directement attribuées à " + person.Name
	if total > 1 {
		result.describe("ambigu", "passages_a_preciser", "Plusieurs passages du dossier correspondent au sujet. Précisez le document ou le point recherché.")
		return
	}
	result.describe("partiel", "passage_pertinent", "La fiche cite un passage sur ce sujet. Le document original permet de vérifier les précisions demandées.")
}

// Restate only an open question about what was said. The supporting words
// must be found in one source and its description, or in one reviewed fact.
func personalStatementCovered(m measure, item answerItem, topic string, terms []string) bool {
	if len(item.Sources) != 1 || len(m.SourceRefs) != 1 ||
		answerHas(topic, "condition", "conditions", "quel moyen", "quels moyens", "quelle methode", "quelles methodes") {
		return false
	}
	source := item.Sources[0]
	text := ""
	switch {
	case (strings.HasPrefix(topic, "que cite ") || strings.HasPrefix(topic, "que dit ")) && m.Description != "":
		// A nonempty description is kept only when the supporting reference
		// also covers the entire original fiche.
		text = item.Title + " " + item.Summary + " " + source.Document + " " + source.Passage
	case strings.HasPrefix(topic, "quel rapprochement "), strings.HasPrefix(topic, "quelle cooperation "), strings.HasPrefix(topic, "que propose cooperation "):
		if len(item.Facts) != 1 || answerFactURL(item.Facts[0], item.Sources) != source.URL {
			return false
		}
		value := item.Facts[0].Value
		if !answerHas(normalize(value), "coalition", "accord", "cooperation") {
			return false
		}
		text = value
		terms = slices.DeleteFunc(slices.Clone(terms), func(term string) bool { return term == "cooperation" })
	default:
		return false
	}
	words := indexedTerms(text)
	return len(terms) >= 3 && !slices.ContainsFunc(terms, func(term string) bool {
		return !programmePassageTerm(words, term)
	})
}

// Find evidence in the stated signatory's documents after strict matching has
// failed. Count extra matches from one passage at a time.
func (c *snapshot) answerRelatedCollectivePassages(result *documentaryAnswer, q collectiveProgramme) {
	terms := slices.DeleteFunc(answerTerms(q.subject), func(term string) bool { return passageQuestionFraming[term] })
	if len(terms) < 2 {
		return
	}
	var matches []relatedPassage
	for _, index := range c.searchIndex.scopes["parti"] {
		original := c.Measures[index]
		m, ok := c.qualifiedCollectiveMeasure(original, q)
		if !ok {
			continue
		}
		if hit, ok := c.matchRelatedPassage(m, len(original.SourceRefs), terms, 2, 2); ok {
			matches = append(matches, hit)
		}
	}
	best := bestRelatedPassages(matches)
	total := len(best)
	if total == 0 {
		return
	}
	for _, hit := range best[:min(total, answerLimit)] {
		c.appendCollectiveMeasure(result, hit.measure)
	}
	result.Coverage.Total = &total
	result.describe("partiel", "passages_sur_le_sujet", "Les fiches ci-dessous citent les passages les plus proches du sujet dans le périmètre demandé. Vérifiez le texte original pour les précisions que la fiche ne reprend pas.")
}

// Rank a measure by its title and a single eligible passage. The original
// reference count matters even when an author or edition filter narrowed it.
func (c *snapshot) matchRelatedPassage(m measure, originalRefs int, terms []string, minTitle, minHits int) (relatedPassage, bool) {
	title := indexedTerms(m.Title)
	titleMatches := 0
	for _, term := range terms {
		if programmePassageTerm(title, term) {
			titleMatches++
		}
	}
	best := 0
	var evidence []reference
	for _, ref := range m.SourceRefs {
		source := c.answerCitation(ref)
		if source.ID == "" || source.URL == "" || source.Passage == "" || source.Document == "" {
			continue
		}
		passage := ref.Locator
		if ref.Fact != nil {
			passage += " " + ref.Fact.Subject + " " + ref.Fact.Label
		}
		if titleMatches < minTitle {
			// A personal proposal can have a general title while one reviewed
			// passage names the entities asked for. Require three matching
			// terms on that fact and keep collective matching title-bound.
			if minTitle != 1 || ref.Fact == nil {
				continue
			}
			fact := indexedTerms(ref.Fact.Subject + " " + ref.Fact.Value)
			matches := 0
			for _, term := range terms {
				if programmePassageTerm(fact, term) {
					matches++
				}
			}
			if matches < 3 || matches*4 < len(terms)*3 {
				continue
			}
			passage += " " + ref.Fact.Value
		}
		if originalRefs == 1 {
			passage += " " + m.Description
		}
		locator := indexedTerms(passage)
		hits := 0
		for _, term := range terms {
			if programmePassageTerm(title, term) || programmePassageTerm(locator, term) {
				hits++
			}
		}
		if hits < best || hits < minHits || hits*3 < len(terms)*2 || originalRefs > 1 && hits == titleMatches {
			continue
		}
		if hits > best {
			evidence, best = nil, hits
		}
		evidence = append(evidence, ref)
	}
	if len(evidence) == 0 {
		return relatedPassage{}, false
	}
	if len(evidence) < originalRefs {
		// A fiche-wide summary or number may depend on an excluded reference.
		m.Description, m.Metrics, m.Amounts = "", nil, nil
	}
	m.SourceRefs = evidence
	return relatedPassage{m, best, titleMatches}, true
}

func bestRelatedPassages(matches []relatedPassage) []relatedPassage {
	slices.SortFunc(matches, func(a, b relatedPassage) int {
		return cmp.Or(compareRelatedPassages(a, b), cmp.Compare(a.ID, b.ID))
	})
	for i := 1; i < len(matches); i++ {
		if compareRelatedPassages(matches[i], matches[0]) != 0 {
			return matches[:i]
		}
	}
	return matches
}
