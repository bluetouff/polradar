package main

import (
	"regexp"
	"slices"
	"strings"
)

var reviewedQuestion = regexp.MustCompile(`\b(?:quel|quels|quelle|quelles|combien|qui|comment)\b`)
var reviewedProgrammeAliases = strings.NewReplacer(
	" education a la vie affective relationnelle et a la sexualite ", " evars ",
	" intelligence artificielle ", " ia ",
	" negocier ", " negociation ",
	" accords de branches ", " accords de branche ",
)

func reviewedSubjectTerms(text string) []string {
	return retrievalTerms(strings.TrimSpace(reviewedProgrammeAliases.Replace(" " + programmeMetricText(text) + " ")))
}

func reviewedSubjectMatches(subject string, words map[string]bool) int {
	terms := reviewedSubjectTerms(subject)
	if len(terms) == 0 || slices.ContainsFunc(terms, func(term string) bool {
		return !programmePassageTerm(words, term)
	}) {
		return 0
	}
	return len(terms)
}

func reviewedDocumentMatches(m measure, source answerSource, topic string, foundSubject int) bool {
	for _, name := range strings.Split(m.DisplayAuthor, "·") {
		name := normalize(name)
		if len(strings.Fields(name)) >= 2 && answerHas(topic, name) {
			return true
		}
	}
	title, _, _ := strings.Cut(source.Document, ":")
	title = normalize(title)
	if len(strings.Fields(title)) >= 3 && answerHas(topic, title) {
		return true
	}
	if foundSubject < 2 {
		return false
	}
	// An explicitly named act can identify its movement when that is itself
	// the question. A shared subject alone does not identify a programme.
	document := collectiveActDocument.FindStringSubmatch(topic)
	return len(document) == 2 && answerHas(normalize(source.Document), document[1]) &&
		answerHas(topic, "quel mouvement", "quelle formation politique", "quel parti")
}

var reviewedConditionFraming = wordSet("personne concerne concernee demande envisage permet permettre veut touche")

func reviewedProgrammeSupports(question, topic string, witness answerItem) bool {
	claim := requestedProgrammeClaim(question, topic)
	if claim.negative || !itemSupportsQuantities(witness, claim.quantities) {
		return false
	}
	periods := programmeMetricPeriod.FindAllString(programmeMetricText(topic), -1)
	if slices.ContainsFunc(periods, func(period string) bool {
		return !slices.ContainsFunc(witness.Facts, func(fact answerFact) bool {
			return answerHas(programmeMetricFactText(fact), period)
		})
	}) {
		return false
	}
	if claim.condition == "" {
		return true
	}
	// The introductory condition ends before the interrogative clause.
	head, tail, separated := strings.Cut(strings.TrimSpace(question), ",")
	condition, introduced := strings.CutPrefix(normalize(head), "si ")
	if !separated || !introduced || !reviewedQuestion.MatchString(normalize(tail)) {
		return claim.supports(witness)
	}
	terms := slices.DeleteFunc(reviewedSubjectTerms(condition), func(term string) bool {
		return reviewedConditionFraming[term]
	})
	return len(terms) >= 2 && slices.ContainsFunc(witness.Facts, func(fact answerFact) bool {
		if fact.Condition == "" || answerFactURL(fact, witness.Sources) == "" {
			return false
		}
		words := tokenSet(reviewedSubjectTerms(fact.Condition + " " + fact.Basis))
		return !slices.ContainsFunc(terms, func(term string) bool {
			return !programmePassageTerm(words, term)
		})
	})
}

// A reviewed fact can answer a precise question only when the reader names its
// subject and there is a unique matching fiche in the requested author scope.
// The facts come from the references themselves, never from a matching URL or
// from numbers inferred out of a nearby paragraph.
func (c *snapshot) answerReviewedProgramme(result *documentaryAnswer, question, topic string, person candidate, collective *collectiveProgramme) bool {
	if result.Intent != "proposition" || !reviewedQuestion.MatchString(topic) || person.WithdrawnOn != "" ||
		asksRetrievalArchive(topic) || !validAnswerDates(question) || (collective != nil && collective.amount) {
		return false
	}
	words := tokenSet(reviewedSubjectTerms(topic))
	years := programmeGapYear.FindAllString(topic, -1)
	dates := answerDates(question)
	publication := programmeMetricRequest{publication: programmeMetricPublication.FindStringSubmatch(topic)}
	var best answerItem
	bestOverlap, ambiguous := 0, false
	for _, m := range c.Measures {
		if m.Scope == "archive" || (person.ID != "" && person.ID != m.Candidate) || c.people[m.Candidate].WithdrawnOn != "" ||
			!slices.ContainsFunc(m.SourceRefs, func(ref reference) bool { return ref.Fact != nil }) {
			continue
		}
		if collective != nil {
			qualified, ok := c.qualifiedCollectiveMeasure(m, *collective)
			if !ok {
				continue
			}
			m = qualified
		}
		var refs []reference
		overlap := 0
		for _, ref := range m.SourceRefs {
			if ref.Fact == nil {
				continue
			}
			n := reviewedSubjectMatches(ref.Fact.Subject, words)
			if n == 0 {
				continue
			}
			source := c.answerCitation(ref)
			if !publication.sourceMatches(source, ref.SourceID) ||
				(person.ID == "" && collective == nil && !reviewedDocumentMatches(m, source, topic, n)) ||
				slices.ContainsFunc(years, func(year string) bool {
					return !strings.HasPrefix(source.Publication, year) &&
						!answerHas(normalize(m.Edition+" "+ref.Fact.Basis+" "+ref.Fact.Period), year)
				}) ||
				slices.ContainsFunc(dates, func(day string) bool { return source.Publication != day }) {
				continue
			}
			overlap = max(overlap, n)
			refs = append(refs, ref)
		}
		if overlap == 0 || overlap < bestOverlap {
			continue
		}
		m.SourceRefs, m.Metrics, m.Amounts = refs, nil, nil
		witness := c.measureAnswer(m)
		if !reviewedProgrammeSupports(question, topic, witness) {
			continue
		}
		if overlap == bestOverlap {
			ambiguous = true
			continue
		}
		if len(witness.Facts) == 0 {
			continue
		}
		if collective != nil {
			witness.Person = ""
		}
		// Keep the cited fiche text, which often states several related values
		// together, as a readable passage alongside the structured facts.
		editorial := m
		editorial.SourceRefs = nil
		c.attachMeasurePassages(&witness, editorial, topic)
		c.attachMeasurePassages(&witness, m, topic)
		best, bestOverlap, ambiguous = witness, overlap, false
	}
	if best.ID == "" || ambiguous {
		return false
	}
	result.Results = []answerItem{best}
	result.Coverage.URL = best.URL
	result.Coverage.Scope = "Passages sourcés de la fiche et attribution du document"
	result.specificScope = true
	result.finish(1, "Les éléments citables sont rattachés au passage d’origine qui les établit.")
	if slices.ContainsFunc(best.Facts, func(fact answerFact) bool { return fact.Value == "non" }) {
		result.describe("partiel", "perimetre_du_passage", "Le passage documente la réponse dans le périmètre et avec les conditions indiqués.")
	}
	return true
}
