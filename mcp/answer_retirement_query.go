package main

import (
	_ "embed"
	"encoding/json"
	"slices"
	"strings"
)

// Short cohort queries use the same vocabulary as the browser. The years,
// amounts, dates and links come from the requested edition, never this lexicon.
//
//go:embed retirement-query.json
var retirementQueryJSON []byte

type retirementQueryTerms struct {
	Topics []string
	Words  string
	Months string
}

var retirementQuery = func() retirementQueryTerms {
	var terms retirementQueryTerms
	if json.Unmarshal(retirementQueryJSON, &terms) != nil || len(terms.Topics) == 0 || len(strings.Fields(terms.Months)) != 12 {
		panic("Lexique des générations incompatible.")
	}
	return terms
}()
var retirementWords = wordSet(retirementQuery.Words)

// A year by itself, a date of retirement or a policy question must not turn
// into an assumed birth date. Keep the existing long-form scenario parser.
func shortRetirementQuery(question, text string) bool {
	if !strings.Contains(text, "19") || strings.ContainsAny(question, "€%$") ||
		!answerHas(text, retirementQuery.Topics...) ||
		answerHas(text, "retraite en", "retraites en", "depart en", "partir en", "pension en") {
		return false
	}
	var year, month bool
	for _, word := range strings.Fields(text) {
		switch {
		case retirementWords[word]:
		case !year && strings.HasPrefix(word, "19") && scenarioYear.MatchString(word):
			year = true
		case !month && slices.Contains(answerMonths, word):
			month = true
		default:
			return false
		}
	}
	return year
}
