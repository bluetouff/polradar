package main

import (
	"slices"
	"strconv"
	"strings"
)

func uniqueAnswerEntries[T comparable](entries []T) []T {
	if len(entries) < 2 {
		return entries
	}
	unique := make([]T, 0, len(entries))
	for _, entry := range entries {
		if !slices.Contains(unique, entry) {
			unique = append(unique, entry)
		}
	}
	return unique
}

func compactDocumentaryAnswer(answer documentaryAnswer) documentaryAnswer {
	answer.Results = slices.Clone(answer.Results)
	answer.Links = slices.Clone(answer.Links)
	boundAnswerPassages(&answer, answerShortSupplementBytes, answerShortSupplementTotalBytes)
	for i := range answer.Results {
		item := &answer.Results[i]
		if item.Summary == item.Title {
			item.Summary = ""
		}
		item.Sources = uniqueAnswerEntries(item.Sources)
		if len(item.Facts) == 0 || len(item.Sources) < 2 || !answerHasVersionedMeasureLink(*item) {
			continue
		}
		// Defer extra references only when the exact version remains readable.
		// Retain the first source for the item's narrative, and every passage
		// needed by its facts, including sources with ambiguous locators.
		sources := []answerSource{item.Sources[0]}
		for _, source := range item.Sources[1:] {
			if slices.ContainsFunc(item.Facts, func(fact answerFact) bool {
				if fact.SourceID != source.ID || fact.SourcePassage != "" && fact.SourcePassage != source.Passage {
					return false
				}
				if fact.URLSource != "" {
					return fact.URLSource == source.URL
				}
				return true
			}) {
				sources = append(sources, source)
			}
		}
		if len(sources) < len(item.Sources) {
			item.Sources = sources
			answer.Links = append(answer.Links, answerLink{"Toutes les sources de « " + item.Title + " »", item.URL})
		}
	}
	answer.Links = uniqueAnswerEntries(answer.Links)
	return answer
}

func answerHasVersionedMeasureLink(item answerItem) bool {
	if item.ID == "" || item.Version == "" {
		return false
	}
	suffix, ok := strings.CutPrefix(item.URL, measureURL(item.ID, 0)+"#version-")
	if !ok {
		return false
	}
	number, err := strconv.Atoi(suffix)
	return err == nil && number > 0 && item.URL == measureURL(item.ID, number)
}
