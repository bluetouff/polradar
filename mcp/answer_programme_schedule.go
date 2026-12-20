package main

import (
	"encoding/json"
	"slices"
	"strings"
	"unicode"
)

var annualScheduleSourcePhrases = strings.NewReplacer(" avec les sources ", " ", " sources a l appui ", " ")

var annualScheduleFraming = wordSet("montant montants budget budgets somme sommes enveloppe enveloppes chiffrage chiffrages financement financements " +
	"investissement investissements investir injecter verser consacrer allouer mobiliser doter " +
	"annuel annuelle annuels annuelles annee annees an ans calendrier calendriers echeance echeances duree durees temps pendant durant " +
	"prevu prevus prevue prevues annonce annoncee annonces annoncees prevoir consacre verse investi financera")

func programmeAnnualScheduleSubject(topic string) []string {
	text := programmeMetricText(topic)
	annual := answerHas(text, "par an", "tous les ans", "annuel", "annuelle", "annuels", "annuelles")
	duration := programmeAsksDuration(text) || answerHas(text, "calendrier", "calendriers", "echeance", "echeances", "duree", "durees")
	amount := answerHas(text, "montant", "montants", "somme", "sommes", "enveloppe", "enveloppes",
		"quel budget", "quel est le budget", "budget annuel", "investissement annuel", "investissements annuels", "chiffrage", "combien par an") ||
		(answerHas(text, "combien") && answerHas(text, "investir", "injecter", "verser", "consacrer", "allouer", "mobiliser", "doter"))
	if !amount || (!annual && !duration) || strings.ContainsFunc(text, unicode.IsDigit) ||
		programmeDurationValue.MatchString(text) || answerHas(text, programmeMetricMonths...) || answerHas(text,
		"parti", "formation politique", "groupe parlementaire", "contre budget", "livret", "meeting",
		"total", "totale", "cumule", "cumules", "si", "en cas de", "sauf", "hors", "sans", "uniquement",
		"par mois", "par trimestre", "par semaine", "par jour", "mensuel", "mensuelle", "trimestriel") {
		return nil
	}
	text = annualScheduleSourcePhrases.Replace(" " + text + " ")
	return slices.DeleteFunc(answerTerms(text), func(term string) bool { return annualScheduleFraming[term] })
}

func annualMoney(period, unit string) bool {
	return period == "an" && (unit == "€" || answerHas(normalize(unit), "euro", "euros"))
}

func publishedAnnualAmountCount(m measure) int {
	count := 0
	for _, raw := range m.Amounts {
		var amount struct{ Period, Unit string }
		if json.Unmarshal(raw, &amount) == nil && annualMoney(amount.Period, amount.Unit) {
			count++
		}
	}
	return count
}

func programmeAmountHasDuration(condition string) bool {
	text := normalize(condition)
	for _, span := range programmeDurationValue.FindAllStringIndex(text, -1) {
		head := strings.Fields(text[:span[0]])
		if len(head) > 0 && slices.Contains([]string{"pendant", "durant", "sur"}, head[len(head)-1]) {
			return true
		}
	}
	return false
}

// A schedule can contain several published amounts. Return the complete set
// for one current fiche, with each amount's own duration and citation.
func (c *snapshot) answerProgrammeAnnualSchedule(result *documentaryAnswer, person candidate, topic string) bool {
	if person.WithdrawnOn != "" {
		return false
	}
	terms := programmeAnnualScheduleSubject(topic)
	if len(terms) < 2 {
		return false
	}
	var selected answerItem
	for _, index := range c.searchIndex.candidates[person.ID] {
		m := c.Measures[index]
		if !programmeAuthorMatches(m, person, "personnel") || m.Timing == nil || strings.TrimSpace(*m.Timing) == "" || len(m.Amounts) < 2 {
			continue
		}
		language := indexedTerms(programmeMetricText(m.Title + " " + m.Description))
		if slices.ContainsFunc(terms, func(term string) bool { return !programmePassageTerm(language, term) }) {
			continue
		}
		amounts := publishedAnnualAmountCount(m)
		if amounts < 2 {
			continue
		}
		if selected.ID != "" {
			return false
		}
		item := c.measureAnswer(m)
		if item.Version == "" {
			return false
		}
		var schedules []answerFact
		for _, fact := range item.Facts {
			if !annualMoney(fact.Period, fact.Unit) || !programmeAmountHasDuration(fact.Condition) {
				continue
			}
			source, ambiguous := answerFactReference(fact, item.Sources)
			if !ambiguous && source.Passage != "" {
				schedules = append(schedules, fact)
			}
		}
		if len(schedules) != amounts {
			return false
		}
		item.Facts = schedules
		item.Sources = slices.DeleteFunc(item.Sources, func(source answerSource) bool {
			return !slices.ContainsFunc(schedules, func(fact answerFact) bool { return matchesFactSource(fact, source) })
		})
		selected = item
	}
	if selected.ID == "" {
		return false
	}
	result.Results = []answerItem{selected}
	result.specificScope = true
	result.Coverage.Scope = "Calendriers d’investissement de la fiche attribuée à " + person.Name
	result.finish(1, "Chaque montant annuel est présenté avec sa durée et sa référence.")
	return true
}
