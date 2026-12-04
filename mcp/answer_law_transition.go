package main

import (
	"encoding/json"
	"regexp"
	"strings"
)

var transitionLimit = regexp.MustCompile(`(?i)^jusqu[’']au ([^,.]+), ([^.!?]+?) (?:sont|est|restent|reste|demeurent|demeure) plafonn(?:é|ée)s? (?:aux|au|à la|à l[’'])\s*((?:[^.!?]|\.[0-9])+)[.!?]`)

// A documented end date and amount belong together. Retain the complete
// condition (including exceptions) in the projected fact.
func transitionalCeiling(ref lawReference, day string) (answerFact, bool) {
	fact, ok := ref.structuredFact()
	if !ok || ref.Fact.Kind != "date-effet" || !dayOK(day) {
		return answerFact{}, false
	}
	match := transitionLimit.FindStringSubmatch(fact.Condition)
	if match == nil || answerHas(normalize(match[2]), "ne", "ni", "aucun", "aucune", "sauf", "si") || documentaryDayValue(normalize(match[1])) != day || day >= fact.Value {
		return answerFact{}, false
	}
	fact.Label = "Plafond applicable"
	fact.Value = strings.TrimSpace(match[3])
	fact.Unit = ""
	fact.Period = day
	return fact, true
}

// Answer only on a documented boundary. A consultation date, or an end date
// alone, does not establish when the preceding legal regime began.
func (c *snapshot) lawTransition(question, topic string) (documentaryAnswer, bool, error) {
	if !answerHas(topic, "plafond", "plafonnes", "plafonnee", "limite", "montant maximal") || !validAnswerDates(question) || c.contract.major("droit") != dataMajor ||
		answerHas(topic, "programme", "proposition", "promesse", "vote", "sondage") {
		return documentaryAnswer{}, false, nil
	}
	dates := answerDates(question)
	if len(dates) != 1 || !dayOK(dates[0]) {
		return documentaryAnswer{}, false, nil
	}
	rows, err := c.answerRecords("droit")
	if err != nil {
		return documentaryAnswer{}, false, err
	}
	var hit answerItem
	terms := tokenSet(retrievalTerms(topic))
	for _, row := range rows {
		if row["rules"] == nil {
			continue
		}
		var rules []lawRule
		if json.Unmarshal(row["rules"], &rules) != nil {
			return documentaryAnswer{}, false, invalidCorpus
		}
		for _, rule := range rules {
			for _, ref := range rule.Refs {
				ceiling, ok := transitionalCeiling(ref, dates[0])
				if !ok {
					continue
				}
				hits := 0
				for term := range tokenSet(retrievalTerms(row.str("id") + " " + rule.Title + " " + ref.Fact.Label)) {
					if programmePassageTerm(terms, term) {
						hits++
					}
				}
				if hits < 3 {
					continue
				}
				selected := rule
				selected.Refs = []lawReference{ref}
				item := c.lawRuleEvidence(row.str("id"), row, selected, lawReference.structuredFact, false)
				if len(item.Facts) != 1 || len(item.Sources) != 1 {
					continue
				}
				if hit.ID != "" {
					return documentaryAnswer{}, false, nil
				}
				ceiling.SourceID, ceiling.URLSource = item.Sources[0].ID, item.Sources[0].URL
				item.Facts = append([]answerFact{ceiling}, item.Facts...)
				hit = item
			}
		}
	}
	if hit.ID == "" {
		return documentaryAnswer{}, false, nil
	}
	result := newDocumentaryAnswer("juridique")
	result.Results = []answerItem{hit}
	result.Coverage.URL = hit.URL
	result.finish(1, "Le texte distingue le plafond transitoire et la date d’effet de la règle suivante. Les exceptions figurent avec les deux valeurs.")
	return result, true, nil
}
