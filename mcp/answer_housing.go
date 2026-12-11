package main

import (
	"encoding/json"
	"slices"
)

// Select the reviewed production targets, independently of names or word order.
// A date or a mention of the congress alone does not identify this topic.
func housingSupplyScope(topic string, people []candidate) bool {
	if len(people) == 0 || len(people) > 2 || slices.ContainsFunc(people, func(person candidate) bool {
		return person.ID != "philippe" && person.ID != "roussel"
	}) {
		return false
	}
	if answerHas(topic, "ffb", "grand oral", "renovation", "renover", "novembre", "euros") {
		return false
	}
	if negatedProgrammePosition.MatchString(topic) || explicitProgrammeCondition.MatchString(topic) {
		return false
	}
	for _, mention := range documentaryDayMention.FindAllString(topic, -1) {
		if documentaryDayValue(mention) != "2026-12-08" {
			return false
		}
	}
	if !answerHas(topic, "logement", "logements") {
		return false
	}
	if answerHas(topic, "fnaim") && answerHas(topic, "production", "construire", "construction", "offre") {
		return true
	}
	if len(people) == 2 && answerHas(topic, "400 000", "400000", "quatre cent mille") {
		return answerHas(topic, "construire", "neufs", "neuf", "production", "perimetre", "perimetres", "par an")
	}
	for _, person := range people {
		if person.ID == "philippe" && answerHas(topic, "4 millions de logements", "quatre millions de logements") ||
			person.ID == "roussel" && answerHas(topic, "2 millions de logements", "deux millions de logements") {
			return true
		}
	}
	return false
}

func (c *snapshot) answerHousingScope(result *documentaryAnswer, people []candidate) (bool, error) {
	const question = "logement-offre-bati"
	d, err := c.dossiers()
	if err != nil {
		return false, nil
	}
	q, rows, err := questionByID(d, question)
	if q == nil || q.str("comparisonContext") == "" || err != nil {
		return false, err
	}
	var items []answerItem
	var ids []string
	for _, person := range people {
		before := len(items)
		for _, row := range rows {
			if row.str("candidate") != person.ID {
				continue
			}
			var positions []record
			if json.Unmarshal(row["positions"], &positions) != nil {
				return false, invalidCorpus
			}
			for _, position := range positions {
				if string(position["productionTarget"]) != "true" {
					continue
				}
				item, err := c.answerQuestionPosition(question, person.ID, person.Name, "reponse", position)
				if err != nil {
					return false, err
				}
				if item.Relation == nil || item.Relation.Status != "version-courante" || len(item.Sources) == 0 {
					return false, nil
				}
				if !slices.ContainsFunc(item.Facts, func(fact answerFact) bool {
					return fact.SourceID != "" && answerFactURL(fact, item.Sources) != ""
				}) {
					return false, nil
				}
				item.Summary = item.Relation.Justification
				items = append(items, item)
				ids = append(ids, person.ID)
			}
		}
		if len(items) != before+1 {
			return false, nil
		}
	}
	result.Coverage.URL = answerPageURL(q.str("url"))
	result.Title = "Objectifs de production et de mise sur le marché de logements"
	result.Results = items
	message := "Le périmètre et l’horizon sont précisés dans les passages cités."
	if coverage := result.Coverage.Comparison; coverage != nil {
		for i := range result.Results {
			result.Results[i].Comparison = &answerCandidateComparison{
				State: "position", Positions: 1, URL: result.Coverage.URL + "#candidat-" + ids[i],
				Supplements: []answerComparisonSupplement{},
			}
		}
		coverage.Processed, coverage.WithPosition = len(items), len(items)
		result.Links = append(result.Links, answerLink{"Comparer dans cette édition", comparisonURL(ids, question, c.commit)})
		message = q.str("comparisonContext")
	}
	result.finish(len(items), message)
	return true, nil
}
