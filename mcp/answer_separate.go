package main

import (
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"
)

var separateQuestion = regexp.MustCompile(`\bet (quel(?:le)?s?|combien)\b`)
var separateFraming = wordSet("annonce annoncent fixe fixent objectif objectifs ramener seuil seuils type types")

// Two explicitly separate questions can refer to two different measures.
// Do not compare the candidates on a shared topic unless the reader asks for it.
func (c *snapshot) answerSeparateProposals(result *documentaryAnswer, question string) (bool, error) {
	text := normalize(question)
	if answerHas(text, "compare", "comparez", "comparer", "comparaison", "comparatif", "difference entre") {
		return false, nil
	}
	parts := separateQuestion.FindAllStringSubmatchIndex(text, 2)
	if len(parts) != 1 {
		return false, nil
	}
	clauses := [2]string{text[:parts[0][0]], text[parts[0][2]:]}
	items := make([]answerItem, 0, len(clauses))
	for _, clause := range clauses {
		people, topic := c.answerCandidates(clause)
		if len(people) != 1 || people[0].WithdrawnOn != "" {
			return false, nil
		}
		words := strings.Join(slices.DeleteFunc(strings.Fields(programmeWords(topic)), func(word string) bool {
			return separateFraming[word]
		}), " ")
		if len(strings.Fields(words)) < 2 || utf8.RuneCountInString(words) > maxSearchQueryLength {
			return false, nil
		}
		data, _, err := c.matchMeasures(searchArgs{Query: words, Candidate: people[0].ID, Limit: 1})
		if err != nil {
			return false, err
		}
		page := data.(map[string]any)
		if page["total"].(int) != 1 {
			return false, nil
		}
		row := page["resultats"].([]map[string]any)[0]
		items = append(items, c.measureAnswer(c.Measures[c.byID[row["id"].(string)]]))
	}
	if items[0].Person == items[1].Person {
		return false, nil
	}
	*result = newDocumentaryAnswer("proposition")
	result.Results = items
	result.finish(len(items), "Chaque fiche répond à l’une des deux questions et indique son passage d’origine.")
	return true, nil
}
