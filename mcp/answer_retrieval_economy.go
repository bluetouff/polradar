package main

import (
	"encoding/json"
	"math/big"
	"regexp"
	"strings"
)

var economicRequestWords = tokenSet(retrievalTerms("série Eurostat reprise Polradar montant France français française fin trimestre premier deuxième second troisième quatrième millions milliards euros arrondi arrondie arrondir décimale décimales dixième pourcentage points PIB valeur nominale courants donne indique exprime exprimé représente atteignait atteint"))
var economicPeriodWord = regexp.MustCompile(`^(?:(?:19|20)[0-9]{2}|[qt][1-4])$`)

func economicSubjectCovered(terms, title map[string]bool) bool {
	for word := range terms {
		if !title[word] && !economicRequestWords[word] && !economicPeriodWord.MatchString(word) {
			return false
		}
	}
	return true
}

func appendRetrievalSeries(row record, emit func(retrievalItem)) {
	item, err := economicSeriesItem(row)
	if err != nil || !documentaryNodeID.MatchString(item.ID) || len(item.Sources) == 0 {
		return
	}
	item.Status = "serie"
	text := []string{row.str("dataset"), row.str("group"), row.str("unit")}
	switch row.str("unit") {
	case "M€":
		text = append(text, "euros millions milliards euros courants encours valeur nominale")
	case "% du PIB":
		text = append(text, "part du PIB pourcentage du PIB points de PIB ratio")
	}
	var observations [][]string
	if json.Unmarshal(row["observations"], &observations) == nil {
		for _, observation := range observations {
			if len(observation) >= 3 && observation[1] != "" {
				text = append(text, observation[0])
			}
		}
	}
	emit(retrievalItem{collection: "economie", item: item, text: strings.Join(text, " "), recipe: "serie",
		selectFacts: func(query retrievalQuery, item answerItem) answerItem {
			return selectRetrievalSeriesFacts(query, item, row)
		}})
}

func selectRetrievalSeriesFacts(query retrievalQuery, item answerItem, row record) answerItem {
	if !seriesMatchesRequestedScope(query.topic, row) {
		return answerItem{}
	}
	unit, frequency := economyMetadataFields(query.topic)
	if unit || frequency {
		result := newDocumentaryAnswer("economie")
		answerSeriesMetadata(&result, item, row, unit, frequency)
		return result.Results[0]
	}
	period, validPeriod := economicObservationPeriod(query.question)
	if !validPeriod {
		return item
	}
	if row.str("unit") == "M€" && answerHas(query.topic, "en euros", "en millions d euros", "en milliards d euros") &&
		!economicSubjectCovered(tokenSet(retrievalTerms(query.topic)), tokenSet(retrievalTerms(row.str("title")))) {
		return item
	}
	if period != "" || answerHas(query.topic, "dernier", "derniere", "actuel", "actuelle", "derniere observation") {
		addSeriesObservation(&item, row, period)
		presentSeriesObservation(&item, query.topic)
		if len(item.Facts) > 0 {
			item.Status = "observation"
		}
	}
	return item
}

// Match the subject in the requested unit when the publisher is explicit.
func scopedEconomicSeries(rows []record, topic string) []record {
	if outsideFrenchScope(topic) || !answerHas(topic, "en euros", "en millions d euros", "en milliards d euros", "en part du pib", "en pourcentage du pib", "en points de pib") {
		return nil
	}
	terms := tokenSet(retrievalTerms(topic))
	best := 2
	var selected []record
	for _, row := range rows {
		if !seriesMatchesRequestedScope(topic, row) {
			continue
		}
		title := tokenSet(retrievalTerms(row.str("title")))
		matches := 0
		for word := range title {
			if terms[word] && !answerHas("part pib encours taux points valeur", word) {
				matches++
			}
		}
		if matches < best {
			continue
		}
		if !economicSubjectCovered(terms, title) {
			continue
		}
		if matches > best {
			best, selected = matches, nil
		}
		selected = append(selected, row)
	}
	return selected
}

func presentSeriesObservation(item *answerItem, topic string) {
	if len(item.Facts) != 1 || item.Facts[0].Unit != "M€" || !answerHas(topic, "en milliards d euros") {
		return
	}
	fact := &item.Facts[0]
	if !answerNumberParts.MatchString(fact.Value) {
		return
	}
	number, ok := new(big.Rat).SetString(fact.Value)
	if !ok {
		return
	}
	_, decimals, _ := strings.Cut(fact.Value, ".")
	number.Quo(number, big.NewRat(1000, 1))
	value := strings.TrimRight(strings.TrimRight(number.FloatString(len(decimals)+3), "0"), ".")
	if answerHas(topic, "une decimale", "au dixieme") {
		value = number.FloatString(1)
	}
	fact.Basis = strings.TrimSpace(fact.Basis + " · Valeur publiée : " + fact.Value + " M€.")
	fact.Value, fact.Unit = value, "milliards d’euros"
}

// Select compatible series before reading values. In particular a ratio to
// GDP and its underlying stock may share both the dataset and the topic.
func seriesMatchesRequestedScope(topic string, row record) bool {
	if outsideFrenchScope(topic) {
		return false
	}
	unit := row.str("unit")
	if answerHas(topic, "part du pib", "pourcentage du pib", "points de pib", "points du pib") && unit != "% du PIB" {
		return false
	}
	if answerHas(topic, "en euros", "en millions d euros", "en milliards d euros", "euros courants") && !strings.Contains(unit, "€") {
		return false
	}
	description := normalize(row.str("description"))
	if answerHas(topic, "en valeur nominale") && !answerHas(description, "en valeur nominale", "euros courants") {
		return false
	}
	if answerHas(topic, "sur un an", "sur douze mois", "en glissement annuel", "par rapport au meme trimestre de l annee precedente") &&
		!answerHas(description, "sur un an", "sur douze mois", "en glissement annuel", "par rapport au meme trimestre de l annee precedente") {
		return false
	}
	if answerHas(topic, "par rapport au trimestre precedent", "en variation trimestrielle", "d un trimestre a l autre") &&
		!answerHas(description, "trimestre precedent", "variation trimestrielle") {
		return false
	}
	return true
}
