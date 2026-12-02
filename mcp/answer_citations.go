package main

import (
	"fmt"
	"regexp"
	"strings"
	"time"
)

var answerNumberParts = regexp.MustCompile(`^(-?)(0|[1-9][0-9]*)(?:\.([0-9]+))?$`)

var answerDisplayMonths = [...]string{
	"janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre",
}

// Store a citation only when the fact identifies an actual source in the item.
// Several distinct links with the same source ID may point to different passages.
func answerFactURL(fact answerFact, sources []answerSource) string {
	if fact.SourceID == "" {
		return ""
	}
	var citedURL string
	for _, source := range sources {
		if fact.SourceID != source.ID || answerDocumentURL(source.URL) == "" {
			continue
		}
		if fact.URLSource != "" {
			if fact.URLSource == source.URL {
				return source.URL
			}
			continue
		}
		if citedURL != "" && citedURL != source.URL {
			return ""
		}
		citedURL = source.URL
	}
	return citedURL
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
		var localized strings.Builder
		localized.WriteString(parts[1])
		for i, digit := range parts[2] {
			if i > 0 && (len(parts[2])-i)%3 == 0 {
				localized.WriteRune('\u202f')
			}
			localized.WriteRune(digit)
		}
		if parts[3] != "" {
			localized.WriteByte(',')
			localized.WriteString(parts[3])
		}
		value = localized.String()
		if fact.Unit == "fois" && answerHas(normalize(fact.Label), "facteur", "multiplicateur") {
			return "×" + value
		}
	}
	return value + " " + answerExpandedUnit(fact.Unit)
}

func (answer *documentaryAnswer) bindFactCitations() {
	for i := range answer.Results {
		item := &answer.Results[i]
		for j := range item.Facts {
			fact := &item.Facts[j]
			fact.URLSource = answerFactURL(*fact, item.Sources)
			if fact.URLSource == "" {
				fact.ValeurCitable = ""
				continue
			}
			if fact.ValeurCitable == "" {
				fact.ValeurCitable = answerCitationValue(*fact)
			}
		}
	}
}
