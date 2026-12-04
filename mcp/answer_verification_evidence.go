package main

import (
	"encoding/json"
	"regexp"
	"slices"
	"strings"
)

var (
	quotedPercentage = regexp.MustCompile(`(?i)([0-9]+(?:[.,][0-9]+)?)\s*%\s+(?:du|des|de la|de l[’'])\s*[\p{L}]+(?:\s+[\p{L}]+){0,3}$`)
	missingClaimYear = regexp.MustCompile(`\b(?:exercice cite non precise|annee citee non precisee|sans indiquer l (?:exercice|annee)|absence d annee)\b`)
)

func declaredVerificationFact(row record, value string) answerFact {
	fact := answerFact{Label: "Valeur déclarée", Value: value, Unit: row.str("unit"), Period: row.str("period"), SourceID: row.str("id") + "-statement"}
	if match := quotedPercentage.FindStringSubmatch(strings.Trim(strings.TrimSpace(row.str("quote")), "«» .")); match != nil && verificationDecimal.Replace(match[1]) == value {
		fact.ValeurCitable = match[0]
		fact.Unit = strings.TrimSpace(strings.TrimPrefix(match[0], match[1]))
	}
	if missingClaimYear.MatchString(normalize(row.str("period") + " " + row.str("context"))) {
		fact.Period = "Exercice cité non précisé"
	}
	return fact
}

func (c *snapshot) attributedVerification(question, topic string, person candidate) (documentaryAnswer, bool, error) {
	// Both sides of the comparison must be named. A politician's programme and
	// an official statistical release remain separate sources.
	if !answerHas(topic, "chiffre", "pourcentage", "taux", "montant", "valeur") ||
		!answerHas(topic, "publie", "publiee", "publiees", "publies", "donne", "officiel", "officielle") ||
		!answerHas(topic, "cite", "citation", "declaration", "declare", "affirme", "affirmait", "annoncait") ||
		c.contract.major("verifications") != dataMajor || answerHas(topic, "proposerait", "promet", "promesse") {
		return documentaryAnswer{}, false, nil
	}
	rows, err := c.answerRecords("verifications")
	if err != nil {
		return documentaryAnswer{}, false, err
	}
	var chosen record
	terms := verificationKeywords(topic)
	for _, row := range rows {
		if row.str("candidate") != person.ID || row.str("observed") == "" || row.str("claimed") == "" {
			continue
		}
		var ref record
		if json.Unmarshal(row["reference"], &ref) != nil {
			return documentaryAnswer{}, false, invalidCorpus
		}
		publisher, _, _ := strings.Cut(ref.str("title"), " · ")
		if publisher == "" || !answerHas(topic, normalize(publisher)) {
			continue
		}
		if slices.ContainsFunc(answerYear.FindAllString(question, -1), func(y string) bool {
			return !strings.Contains(row.str("period"), y)
		}) {
			continue
		}
		score := 0
		for term := range verificationKeywords(row.str("title") + " " + row.str("quote")) {
			if terms[term] {
				score++
			}
		}
		if score < 2 {
			continue
		}
		if chosen != nil {
			return documentaryAnswer{}, false, nil
		}
		chosen = row
	}
	if chosen == nil {
		return documentaryAnswer{}, false, nil
	}
	result := newDocumentaryAnswer("verification")
	item := verificationAnswerItem(chosen, result.Coverage.URL, false)
	if len(item.Facts) != 2 || len(item.Sources) != 2 {
		return documentaryAnswer{}, false, nil
	}
	if item.Facts[0].Period == "Exercice cité non précisé" {
		if answerHas(topic, "annee", "exercice", "periode") && answerHas(topic, "precise", "indique", "mentionne", "renseigne") {
			item.Facts = append(item.Facts, answerFact{Label: "La déclaration précise-t-elle l’année de son chiffre ?", Value: "Non", Basis: chosen.str("context"), SourceID: item.ID + "-statement"})
		}
	}
	result.Results = []answerItem{item}
	result.finish(1, chosen.str("context"))
	return result, true, nil
}
