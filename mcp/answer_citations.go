package main

import (
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"
)

var answerNumberParts = regexp.MustCompile(`^(-?)(0|[1-9][0-9]*)(?:\.([0-9]+))?$`)

var answerDisplayMonths = [...]string{
	"janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre",
}

// Ranking can use a uniquely identified document. A citable proof also
// requires a unique locator when that document has several indexed passages.
func answerFactURL(fact answerFact, sources []answerSource) string {
	var url string
	for _, source := range sources {
		if !matchesFactSource(fact, source) {
			continue
		}
		if url != "" && url != source.URL {
			return ""
		}
		url = source.URL
	}
	return url
}

func matchesFactSource(fact answerFact, source answerSource) bool {
	return fact.SourceID != "" && fact.SourceStatus == "" && fact.SourceID == source.ID &&
		answerDocumentURL(source.URL) != "" && (fact.URLSource == "" || fact.URLSource == source.URL) &&
		(fact.SourcePassage == "" || fact.SourcePassage == source.Passage)
}

func answerFactReference(fact answerFact, sources []answerSource) (answerSource, bool) {
	var cited answerSource
	for _, source := range sources {
		if !matchesFactSource(fact, source) {
			continue
		}
		if cited.URL != "" && !sameAnswerSource(cited, source) {
			return answerSource{}, true
		}
		cited = source
	}
	return cited, false
}

func answerExpandedUnit(unit string) string {
	numerator, denominator, ok := strings.Cut(unit, "/")
	numerator = strings.TrimSpace(numerator)
	if !ok || numerator == "" {
		return unit
	}
	switch denominator = strings.TrimSpace(denominator); denominator {
	case "an", "mois", "trimestre", "semaine", "jour", "heure", "minute":
		return numerator + " par " + denominator
	default:
		return unit
	}
}

// Format the original digits without rounding or dropping trailing zeros.
func groupedAnswerNumber(parts []string, group, decimal rune) string {
	var localized strings.Builder
	localized.WriteString(parts[1])
	for i, digit := range parts[2] {
		if i > 0 && (len(parts[2])-i)%3 == 0 {
			localized.WriteRune(group)
		}
		localized.WriteRune(digit)
	}
	if parts[3] != "" {
		localized.WriteRune(decimal)
		localized.WriteString(parts[3])
	}
	return localized.String()
}

func answerCitationValue(fact answerFact) string {
	if fact.Unit == "" {
		if date, err := time.Parse(time.DateOnly, fact.Value); err == nil {
			return fmt.Sprintf("%d %s %d", date.Day(), answerDisplayMonths[date.Month()-1], date.Year())
		}
		return fact.Value
	}
	if fact.Unit == "année" {
		if _, err := time.Parse("2006", fact.Value); err == nil {
			return fact.Value
		}
	}
	value := fact.Value
	if parts := answerNumberParts.FindStringSubmatch(value); parts != nil {
		value = groupedAnswerNumber(parts, '\u202f', ',')
		if fact.Unit == "fois" && answerHas(normalize(fact.Label), "facteur", "multiplicateur") {
			return "×" + value
		}
	}
	return value + " " + answerExpandedUnit(fact.Unit)
}

// A minimum age can differ by population within the same passage. Carry the
// population in the citable value as well as in the original editorial label.
var minimumAgePopulation = regexp.MustCompile(`(?i)^âge (?:minimal|minimum)(?: (?:prévu|requis))? pour (.{1,120})$`)

func qualifyCitation(fact answerFact) string {
	value := fact.ValeurCitable
	if value == "" {
		value = answerCitationValue(fact)
	}
	if fact.Unit == "ans" && answerNumberParts.MatchString(fact.Value) && value == answerCitationValue(fact) {
		if match := minimumAgePopulation.FindStringSubmatch(fact.Label); match != nil {
			return "Dès " + value + " pour " + match[1]
		}
	}
	return value
}

func (answer *documentaryAnswer) bindFactCitations() {
	for i := range answer.Results {
		item := &answer.Results[i]
		item.Facts = slices.Clone(item.Facts)
		for j := range item.Facts {
			fact := &item.Facts[j]
			if fact.SourceStatus != "" {
				fact.URLSource, fact.ValeurCitable = "", ""
				continue
			}
			source, ambiguous := answerFactReference(*fact, item.Sources)
			fact.URLSource = source.URL
			if fact.URLSource == "" {
				fact.ValeurCitable = ""
				fact.SourceStatus = "source_non_attribuee"
				if ambiguous {
					fact.SourceStatus = "repere_ambigu"
				}
				continue
			}
			if item.Passage != nil || len(item.Passages) != 0 {
				fact.SourcePassage = source.Passage
			}
			fact.ValeurCitable = qualifyCitation(*fact)
		}
	}
}

func itemHasUnresolvedFacts(item answerItem) bool {
	return slices.ContainsFunc(item.Facts, func(fact answerFact) bool { return fact.SourceStatus != "" })
}

func (answer *documentaryAnswer) qualifyFactSupport() {
	if !slices.ContainsFunc(answer.Results, itemHasUnresolvedFacts) {
		return
	}
	const reason = "preuve_non_attribuee"
	const explanation = "Un ou plusieurs faits restent consultables. Leur source ou leur repère exact ne peut pas être attribué."
	if len(answer.Parts) == 0 {
		if answer.State == "documente" {
			answer.describe("partiel", reason, explanation)
		}
		return
	}
	answer.Parts = slices.Clone(answer.Parts)
	changed := false
	for i := range answer.Parts {
		part := &answer.Parts[i]
		if part.State != "documente" {
			continue
		}
		if slices.ContainsFunc(part.Items, func(index int) bool {
			return index >= 0 && index < len(answer.Results) && itemHasUnresolvedFacts(answer.Results[index])
		}) {
			part.State, part.Reason, part.Explanation = "partiel", reason, explanation
			changed = true
		}
	}
	if changed && answer.State == "documente" {
		answer.describe("partiel", "volets_incomplets", "La preuve d’un fait manque dans au moins un volet. Consultez l’état de chaque volet.")
	}
}
