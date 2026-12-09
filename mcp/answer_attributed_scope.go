package main

import (
	"regexp"
	"slices"
	"strings"
)

var (
	attributedIndependence = regexp.MustCompile(`(?i)^(?:renforcer|garantir|assurer|préserver) l[’']indépendance (?:du |de l[’']|de la |des )([\p{L}]+(?: [\p{L}]+){0,5}) (vis-à-vis (?:du |de l[’']|de la |des )[\p{L}]+(?: [\p{L}]+){0,5}?)(?: et .+)?$`)
	attributedPage         = regexp.MustCompile(`^page=[1-9][0-9]*$`)
)

// These are projections of selected, versioned evidence. They are kept out
// of the search postings so an already published index ranks the same way.
func (c *snapshot) finalizeScopedAnswer(result documentaryAnswer, format string) (any, bool, error) {
	result.Results = slices.Clone(result.Results)
	for i := range result.Results {
		item := &result.Results[i]
		person := c.people[item.Person]
		if url := answerDocumentURL(c.bySource[person.StatusSource].URL); person.Status != "" && url != "" {
			item.CandidateStatus, item.CurrentStatus, item.StatusSource = person.Status, person.Status, url
			if dayOK(person.WithdrawnOn) {
				item.WithdrawnOn = person.WithdrawnOn
			}
		}
		n, ok := c.byID[item.ID]
		if !ok || item.Version == "" {
			continue
		}
		version, found := findAnswerEdition(c.history[item.ID], item.Version)
		if !found {
			continue
		}
		m := c.versionMeasure(c.Measures[n], version)
		c.projectInstitutionalScope(item, m)
	}
	return finalizeAnswer(result, format)
}

func (c *snapshot) projectInstitutionalScope(item *answerItem, m measure) {
	for _, ref := range m.SourceRefs {
		source := c.answerCitation(ref)
		if !slices.ContainsFunc(item.Sources, func(s answerSource) bool { return sameAnswerSource(s, source) }) {
			continue
		}
		fact := measureReferenceFact(m, ref, source)
		if fact == nil {
			continue
		}
		if ref.Fact == nil {
			if len(item.Facts) < answerFactLimit && !slices.ContainsFunc(item.Facts, func(f answerFact) bool {
				return f.Label == fact.Label && f.Value == fact.Value && f.URLSource == fact.URLSource && f.SourcePassage == fact.SourcePassage
			}) {
				item.Facts = append(slices.Clone(item.Facts), *fact)
			}
			continue
		}
		if fact.ValeurCitable == ref.Fact.Value {
			continue
		}
		match := slices.IndexFunc(item.Facts, func(f answerFact) bool {
			return f.Label == fact.Label && f.Value == fact.Value && f.SourceID == source.ID && f.URLSource == source.URL && f.SourcePassage == source.Passage
		})
		if match >= 0 {
			item.Facts = slices.Clone(item.Facts)
			item.Facts[match].ValeurCitable = fact.ValeurCitable
		}
	}
}

func measureReferenceFact(m measure, ref reference, source answerSource) *answerFact {
	if fact := ref.documentedFact(source.URL); fact != nil {
		// In an annotated scope, the category is the short answer. Keep
		// exclusivity in the full value and retain the documentary caveat.
		if fact.Unit == "" && fact.Condition != "" && answerHas(normalize(ref.Fact.Subject), "independance") {
			if category, ok := strings.CutSuffix(fact.Value, " uniquement"); ok && category != "" {
				fact.ValeurCitable = category
			}
		}
		return fact
	}
	// Project only an explicit institution and its counterpart from a
	// published measure with one precise page reference. The cited title
	// remains visible, and the basis identifies the editorial projection.
	if ref.Fact != nil || len(m.SourceRefs) != 1 || source.Passage == "" || !attributedPage.MatchString(ref.Fragment) {
		return nil
	}
	parts := attributedIndependence.FindStringSubmatch(m.Title)
	if parts == nil || answerHas(normalize(parts[1]), "ou", "et", "notamment") {
		return nil
	}
	return &answerFact{
		Label: "Institution dont le texte entend renforcer l’indépendance",
		Value: parts[1], Basis: "Intitulé de la proposition, avec renvoi au passage du document original.",
		Condition: "Indépendance " + parts[2] + ".", SourceID: source.ID, URLSource: source.URL, SourcePassage: source.Passage,
	}
}
