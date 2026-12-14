package main

import (
	"regexp"
	"slices"
	"strings"
)

var (
	attributedIndependence = regexp.MustCompile(`(?i)^(?:renforcer|garantir|assurer|préserver) l[’']indépendance (?:du |de l[’']|de la |des )([\p{L}]+(?: [\p{L}]+){0,5}) (vis-à-vis (?:du |de l[’']|de la |des )[\p{L}]+(?: [\p{L}]+){0,5}?)(?: et .+)?$`)
	singlePageLocator      = regexp.MustCompile(`(?i)(?:^|, )(?:p\.|page) ([1-9][0-9]{0,3})(?:\.?$|, (?:tableau|rubrique|section|chapitre|partie|ligne|colonne)\b)`)
	pageMention            = regexp.MustCompile(`(?i)\b(?:pp?\.|pages?) [0-9]`)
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
		projectMeasurePage(item)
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

var institutionalScopeQuestion = regexp.MustCompile(`\b(?:quels? (?:magistrats?|juges?|corps|organismes?)|quelles? (?:juridictions?|institutions?|autorites?))\b`)

// A scoped institutional question can ask for the category itself. Match
// the annotated subject or a verified projection, not the unknown category.
func (c *snapshot) answerInstitutionalProgramme(result *documentaryAnswer, question, topic string, person candidate, collective *collectiveProgramme) bool {
	if (person.ID == "" && collective == nil) || !answerHas(topic, "independance") ||
		!institutionalScopeQuestion.MatchString(topic) || asksRetrievalArchive(topic) ||
		!validAnswerDates(question) || (collective != nil && (collective.document == "" || collective.amount)) ||
		answerHas(topic, "si", "sauf", "hors", "sans", "en cas de", "a condition") ||
		negatedProgrammePosition.MatchString(topic) || len(answerQuantities(question)) > 0 {
		return false
	}
	dates := answerDates(question)
	years := programmeGapYear.FindAllString(topic, -1)
	publication := programmeMetricRequest{publication: programmeMetricPublication.FindStringSubmatch(topic)}
	var match answerItem
	for _, m := range c.Measures {
		if m.Scope == "archive" || person.ID != "" && (m.Candidate != person.ID || !programmeAuthorMatches(m, person, "personnel")) {
			continue
		}
		if collective != nil {
			var ok bool
			m, ok = c.qualifiedCollectiveMeasure(m, *collective)
			if !ok {
				continue
			}
		}
		for _, ref := range m.SourceRefs {
			source := c.answerCitation(ref)
			if source.ID == "" || source.URL == "" || source.Passage == "" || !publication.sourceMatches(source, ref.SourceID) ||
				slices.ContainsFunc(dates, func(day string) bool { return source.Publication != day }) ||
				slices.ContainsFunc(years, func(year string) bool { return !strings.HasPrefix(source.Publication, year) }) {
				continue
			}
			if ref.Fact != nil && (ref.Fact.Unit != "" || !answerHas(normalize(ref.Fact.Subject), "independance") ||
				!answerHas(normalize(ref.Fact.Subject+" "+ref.Fact.Label), "juge", "juges", "magistrat", "magistrats", "juridiction", "juridictions", "parquet")) {
				continue
			}
			fact := measureReferenceFact(m, ref, source)
			if fact == nil || !institutionalScopeFits(topic, *fact) {
				continue
			}
			if match.ID != "" {
				result.specificScope = true
				result.describe("ambigu", "passages_a_preciser", "Plusieurs passages correspondent. Précisez l’institution ou le document.")
				return true
			}
			match = c.measureAnswer(m)
			match.Sources, match.Facts = []answerSource{source}, []answerFact{*fact}
			if collective != nil {
				match.Person = ""
			}
		}
	}
	result.specificScope = true
	if match.ID == "" {
		result.finish(0, "")
		return true
	}
	result.Results = []answerItem{match}
	result.finish(1, "")
	result.Coverage.URL = match.URL
	result.describe("partiel", "perimetre_du_passage", "Le passage documente le périmètre de l’indépendance dans le texte cité.")
	return true
}

var institutionalCounterpart = regexp.MustCompile(`\b(?:vis a vis|a l egard|par rapport) (?:de |du |des )?(?:l |la |le )?([a-z]+)\b`)

func institutionalScopeFits(topic string, fact answerFact) bool {
	counterpart := institutionalCounterpart.FindStringSubmatch(topic)
	return len(counterpart) == 0 || answerHas(normalize(fact.Condition), counterpart[1])
}

// A locator may contain a single PDF page without a URI fragment. Only
// project it after ranking and disambiguation, never over an existing anchor.
func projectMeasurePage(item *answerItem) {
	if len(item.Facts) == 0 {
		return
	}
	for i, s := range item.Sources {
		if !strings.HasSuffix(strings.ToLower(s.URL), ".pdf") || strings.ContainsAny(s.URL, "?#") {
			continue
		}
		match := singlePageLocator.FindStringSubmatch(s.Passage)
		if match == nil || len(pageMention.FindAllString(s.Passage, 2)) != 1 {
			continue
		}
		if slices.ContainsFunc(item.Sources, func(other answerSource) bool { return s.ID == other.ID && !sameAnswerSource(s, other) }) {
			continue
		}
		url := s.URL + "#page=" + match[1]
		item.Sources = slices.Clone(item.Sources)
		item.Sources[i].URL = url
		item.Facts = slices.Clone(item.Facts)
		for j, f := range item.Facts {
			if matchesFactSource(f, s) {
				item.Facts[j].URLSource = url
			}
		}
	}
}
