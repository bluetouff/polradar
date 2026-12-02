package main

import (
	"fmt"
	"regexp"
	"slices"
	"strings"
)

const programmeMetricLead = `(?:combien|(?:quel(?: est le)?|quels) (?:montant|nombre|ratio|delais?|minimum|maximum|seuil|plafond|horizon)|(?:quelle|quelles) (?:duree|decote|somme|annee)|quels sont les delais)`

var programmeMetricQuestion = regexp.MustCompile(`\b` + programmeMetricLead + `\b`)
var programmeMetricNext = regexp.MustCompile(`\bet (?:a |en )?` + programmeMetricLead + `\b`)
var programmeMetricPeriod = regexp.MustCompile(`\b(?:par |(?:en|sur) (?:un|une|[0-9]+) )(?:an|ans|annee|annees|trimestre|mois|semaine|semaines|jour|jours|heure|heures)\b`)
var programmeMetricDuration = regexp.MustCompile(`\bcombien (?:de |d )(?:ans?|annees?|mois|semaines?|jours?|heures?|minutes?)\b`)

var programmeMetricMonths = []string{"janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"}
var programmeMetricPublication = regexp.MustCompile(`\b(?:du |(?:presente|publie|paru) (?:le |en ))(?:([0-9]{1,2}) )?(` + strings.Join(programmeMetricMonths, "|") + `)(?: ((?:19|20)[0-9]{2}))?\b`)

var programmeMetricPhrases = strings.NewReplacer(
	" revenus salariaux ", " revenus du travail ",
	" garder integralement ", " cumul integral ", " cumuler integralement ", " cumul integral ",
	" chaque annee ", " par an ",
	" proches aidants ", " aidants ",
	" faire intervenir des medecins ", " medecins ",
	" zones sous dotees ", " zone sous dotee ",
	" trajectoire budgetaire ", " plan budgetaire ",
	" plan de redressement budgetaire ", " plan budgetaire ",
	" au dela des ", " en plus des ",
	" decision finale ", " decision definitive ",
	" trancher un dossier ", " decision ",
	" delai court jusqu a ", " delai pour ",
)

var programmeMetricWords = map[string]string{
	"former": "formation", "formes": "formation",
	"recruter": "recrutement", "recrutes": "recrutement",
	"dure": "duree", "durera": "duree", "durerait": "duree",
	"acceder": "acces",
	"euros":   "euro", "prives": "prive", "publics": "public",
	"reprend": "reprise", "reprendre": "reprise", "salaire": "revenus du travail",
	"annuellement": "par an", "minimale": "minimum", "minimal": "minimum",
	"totale": "total", "delais": "delai",
	"ajouter": "supplementaire", "supplementaires": "supplementaire",
	"additionnel": "supplementaire", "additionnels": "supplementaire", "six": "6",
	"prevus": "prevu",
}

// These words describe the reader's question, not a document's scope.
var programmeMetricFraming = wordSet("combien montant nombre duree ratio temps pendant fixe fixer fixera fixerait objectif volet programme permettre permettrait touche " +
	"envisage envisagee envisages prevues prevue annonce annonces annoncee demande proposes proposees indique retient viser visee visees " +
	"quels sont les somme fois")
var programmeDurationUnits = wordSet("an ans annee annees mois semaine semaines jour jours heure heures minute minutes")

func programmeMetricText(text string) string {
	words := strings.Fields(programmeMetricPhrases.Replace(" " + normalize(text) + " "))
	for i, word := range words {
		if canonical := programmeMetricWords[word]; canonical != "" {
			words[i] = canonical
		}
	}
	return strings.Join(words, " ")
}

type programmeMetricRequest struct {
	terms, periods           []string
	duration, horizon, money bool
	financeUnit              string
	publication              []string
	sameMeasure              bool
}

func programmeMetricRequests(topic string) []programmeMetricRequest {
	if !programmeMetricQuestion.MatchString(topic) || answerHas(topic, "parti", "formation politique", "groupe parlementaire", "contre budget") {
		return nil
	}
	publication := programmeMetricPublication.FindStringSubmatch(topic)
	if publication != nil {
		topic = strings.Replace(topic, publication[0], " ", 1)
	}
	parts := []string{topic}
	sharedDelay := false
	if where := programmeMetricNext.FindAllStringIndex(topic, 2); len(where) > 0 {
		if len(where) != 1 || !programmeMetricQuestion.MatchString(topic[:where[0][0]]) {
			return nil
		}
		parts = []string{topic[:where[0][0]], topic[where[0][0]+3:]}
	} else if answerHas(topic, "quels delais", "quels sont les delais") {
		if first, second, found := strings.Cut(topic, " et pour "); found && !strings.Contains(second, " et pour ") {
			parts, sharedDelay = []string{first, second}, true
		}
	}
	requests := make([]programmeMetricRequest, 0, len(parts))
	for i, part := range parts {
		text := programmeMetricText(part)
		horizon := answerHas(text, "quel horizon", "quelle annee")
		terms := slices.DeleteFunc(answerTerms(text), func(word string) bool { return programmeMetricFraming[word] || word == "delai" })
		if len(terms) < 2 && !(horizon && i == 1) {
			return nil
		}
		financeUnit := ""
		for _, unit := range []string{"euro prive", "euro public"} {
			if answerHas(text, "combien d "+unit) {
				financeUnit = unit
				break
			}
		}
		requests = append(requests, programmeMetricRequest{
			terms:       terms,
			periods:     programmeMetricPeriod.FindAllString(text, -1),
			duration:    sharedDelay || programmeMetricDuration.MatchString(text) || answerHas(text, "combien de temps", "quelle duree", "quel delai", "quel est le delai", "quels sont les delai"),
			horizon:     horizon,
			money:       answerHas(text, "quelle somme"),
			financeUnit: financeUnit,
			publication: publication,
			sameMeasure: i == 1 && (sharedDelay || horizon && len(terms) < 2),
		})
	}
	return requests
}

func (request programmeMetricRequest) sourceMatches(s answerSource, sourceID string) bool {
	if s.ID != sourceID || s.URL == "" || s.Passage == "" {
		return false
	}
	if date := request.publication; date != nil {
		if !dayOK(s.Publication) {
			return false
		}
		month := fmt.Sprintf("%02d", slices.Index(programmeMetricMonths, date[2])+1)
		return s.Publication[5:7] == month &&
			(date[1] == "" || strings.TrimPrefix(s.Publication[8:], "0") == strings.TrimPrefix(date[1], "0")) &&
			(date[3] == "" || s.Publication[:4] == date[3])
	}
	return true
}

func programmeMetricFactText(fact answerFact) string {
	return programmeMetricText(fact.Label + " " + answerExpandedUnit(fact.Unit) + " " + fact.Period + " " + fact.Basis)
}

func (request programmeMetricRequest) facts(item answerItem, language map[string]bool) []answerFact {
	for _, term := range request.terms {
		if !language[term] {
			return nil
		}
	}
	unitTerms := map[string]bool{}
	for _, fact := range item.Facts {
		for word := range indexedTerms(programmeMetricText(answerExpandedUnit(fact.Unit))) {
			unitTerms[word] = true
		}
	}
	var matches []answerFact
	best := -1
	for _, fact := range item.Facts {
		unit := programmeMetricText(answerExpandedUnit(fact.Unit))
		first, _, _ := strings.Cut(unit, " ")
		if fact.Unit == "" || request.duration && !programmeDurationUnits[first] ||
			request.horizon && first != "annee" ||
			request.money && !answerHas(unit, "euro") ||
			request.financeUnit != "" && unit != request.financeUnit ||
			!slices.ContainsFunc(item.Sources, func(s answerSource) bool { return request.sourceMatches(s, fact.SourceID) }) {
			continue
		}
		factText := programmeMetricFactText(fact)
		if slices.ContainsFunc(request.periods, func(period string) bool { return !answerHas(factText, period) }) {
			continue
		}
		words := indexedTerms(factText)
		if slices.ContainsFunc(request.terms, func(term string) bool { return unitTerms[term] && !words[term] }) {
			continue
		}
		score := 0
		for _, term := range request.terms {
			if words[term] {
				score++
			}
		}
		if (score == 0 && !request.horizon) || score < best {
			continue
		}
		if score > best {
			matches, best = nil, score
		}
		matches = append(matches, fact)
	}
	return matches
}

// Require all terms of each question, exactly one match, and a source for the
// requested measure. The ordinary search still handles other formulations.
func (c *snapshot) answerProgrammeMetrics(result *documentaryAnswer, person candidate, topic string) {
	requests := programmeMetricRequests(topic)
	if person.WithdrawnOn != "" || len(requests) == 0 {
		return
	}
	items := make([]answerItem, len(requests))
	for _, index := range c.searchIndex.candidates[person.ID] {
		m := c.Measures[index]
		if !programmeAuthorMatches(m, person, "personnel") || len(m.Metrics)+len(m.Amounts) == 0 {
			continue
		}
		item := c.measureAnswer(m)
		text := item.Title + " " + item.Summary + " " + m.Theme + " " + m.Edition
		if m.Timing != nil {
			text += " " + *m.Timing
		}
		language := indexedTerms(programmeMetricText(text))
		for _, fact := range item.Facts {
			for word := range indexedTerms(programmeMetricFactText(fact)) {
				language[word] = true
			}
		}
		for i, request := range requests {
			if request.sameMeasure && len(requests[0].facts(item, language)) != 1 {
				continue
			}
			if facts := request.facts(item, language); len(facts) == 1 {
				if items[i].ID != "" {
					return
				}
				items[i] = item
				items[i].Facts = facts
			}
		}
	}
	if slices.ContainsFunc(items, func(item answerItem) bool { return item.ID == "" }) {
		return
	}
	if len(items) == 2 && items[0].ID == items[1].ID {
		if items[0].Facts[0] != items[1].Facts[0] {
			items[0].Facts = append(items[0].Facts, items[1].Facts[0])
		}
		items = items[:1]
	}
	for i := range items {
		item := &items[i]
		item.Summary = ""
		item.Sources = slices.DeleteFunc(item.Sources, func(source answerSource) bool {
			return !slices.ContainsFunc(item.Facts, func(fact answerFact) bool { return fact.SourceID == source.ID })
		})
	}
	result.Results = items
	result.Coverage.Scope = "Chiffres sourcés des propositions attribuées à " + person.Name
	result.finish(len(items), "Les chiffres reprennent les unités du document cité.")
}
