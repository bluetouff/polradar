package main

import (
	"encoding/json"
	"strings"
)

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
	period := economyPeriod(query.question)
	if period != "" || answerHas(query.topic, "dernier", "derniere", "actuel", "actuelle", "derniere observation") {
		addSeriesObservation(&item, row, period)
		if len(item.Facts) > 0 {
			item.Status = "observation"
		}
	}
	return item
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
