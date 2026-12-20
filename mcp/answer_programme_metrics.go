package main

import (
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"unicode"
)

const programmeMetricLead = `(?:combien|(?:quel(?: est le)?|quels) (?:montant|nombre|ratio|delais?|minimum|maximum|seuil|plafond|horizon)|(?:quelle|quelles) (?:duree|decote|somme|annee)|quels sont les delais)`

var programmeMetricQuestion = regexp.MustCompile(`\b` + programmeMetricLead + `\b`)
var programmeMetricNext = regexp.MustCompile(`\bet (?:a |en )?` + programmeMetricLead + `\b`)
var programmeMetricPeriod = regexp.MustCompile(`\b(?:par |(?:en|sur) (?:un|une|[0-9]+) )(?:an|ans|annee|annees|trimestre|mois|semaine|semaines|jour|jours|heure|heures)\b`)
var programmeMetricDuration = regexp.MustCompile(`\bcombien (?:de |d )(?:ans?|annees?|mois|semaines?|jours?|heures?|minutes?)\b`)
var programmeDurationValue = regexp.MustCompile(`\b(?:[0-9]+|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingt|trente|quarante|cinquante|soixante|cent) (ans?|annees?|mois|semaines?|jours?|heures?|minutes?)\b`)

func programmeAsksDuration(topic string) bool {
	return programmeMetricDuration.MatchString(topic) || answerHas(topic, "combien de temps", "quelle duree", "quel delai", "quel est le delai", "quels sont les delais")
}

// This fallback returns an attributed passage to read, never an inferred
// quantity. Do not silently drop a requested date, unit, author or condition.
func (c *snapshot) programmeDurationPassage(item answerItem, person candidate, topic string) (documentPassage, bool) {
	n, ok := c.byID[item.ID]
	if !ok || !programmeAsksDuration(topic) || person.WithdrawnOn != "" || asksRetrievalArchive(topic) ||
		programmeGapYear.MatchString(topic) || answerHas(topic, programmeMetricMonths...) || strings.ContainsFunc(topic, unicode.IsDigit) ||
		answerHas(topic, "parti", "groupe parlementaire", "contre budget", "si", "en cas de", "sauf", "hors", "uniquement", "seulement", "sans", "a condition") {
		return documentPassage{}, false
	}
	m := c.Measures[n]
	if m.Candidate != person.ID || !programmeAuthorMatches(m, person, "personnel") || len(m.SourceRefs) != 1 ||
		!slices.ContainsFunc(c.history[m.ID], func(v edition) bool { return v.Number == m.Revision && v.ID == item.Version }) {
		return documentPassage{}, false
	}
	source := c.answerCitation(m.SourceRefs[0])
	if source.ID == "" || source.URL == "" || source.Passage == "" || !slices.Contains(item.Sources, source) {
		return documentPassage{}, false
	}
	terms := tokenSet(retrievalTerms(topic))
	titleHits := 0
	for term := range tokenSet(retrievalTerms(m.Title)) {
		if programmePassageTerm(terms, term) && !programmeMetricFraming[term] && !programmeDurationUnits[term] {
			titleHits++
		}
	}
	if titleHits < 2 {
		return documentPassage{}, false
	}
	document := normalize(m.Title + " " + m.Description + " " + source.Passage)
	for _, relation := range []string{" avant ", " apres "} {
		if _, clause, found := strings.Cut(" "+topic+" ", relation); found {
			words := tokenSet(retrievalTerms(document))
			if !slices.ContainsFunc(retrievalTerms(clause), func(t string) bool { return programmePassageTerm(words, t) }) {
				return documentPassage{}, false
			}
		}
	}
	requested := programmeMetricDuration.FindString(topic)
	periods := programmeMetricPeriod.FindAllString(programmeMetricText(topic), -1)
	for _, field := range []struct{ key, label, text string }{{"title", "Intitulé", m.Title}, {"description", "Présentation", m.Description}} {
		for _, sentence := range retrievalSentence.Split(field.text, -1) {
			text := normalize(sentence)
			if slices.ContainsFunc(periods, func(period string) bool { return !answerHas(programmeMetricText(text), period) }) {
				continue
			}
			if answerHas(topic, "au minimum", "duree minimale") && !answerHas(text, "au moins", "minimum", "minimale") ||
				answerHas(topic, "au maximum", "duree maximale") && !answerHas(text, "au plus", "maximum", "maximale") {
				continue
			}
			duration := slices.ContainsFunc(programmeDurationValue.FindAllStringSubmatch(text, -1), func(match []string) bool {
				return requested == "" || strings.TrimSuffix(strings.Fields(requested)[2], "s") == strings.TrimSuffix(match[1], "s")
			})
			if duration && slices.ContainsFunc(retrievalTerms(text), func(term string) bool {
				return programmePassageTerm(terms, term) && !programmeMetricFraming[term] && !programmeDurationUnits[term]
			}) {
				return c.editorialPassage(item, m, field.key, field.label, field.text), true
			}
		}
	}
	return documentPassage{}, false
}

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

// Match a joint request only where the same current, personally attributed
// version documents both parameters. Leave claims containing numbers, a
// different author, a date or other conditions to the normal claim checks.
var retirementTermsWords = wordSet("a au apres age et cotisation cotisations de d des du depart combien duree annees annuites annuite la le les legal pour propose proposee proposees souhaite envisage veut prevoit il elle t quel quelle quels quelles est sont en partir retraite retraites cible faut nombre fixer fixe")

func (c *snapshot) answerRetirementTerms(result *documentaryAnswer, person candidate, topic string) bool {
	if !answerHas(topic, "age") || !answerHas(topic, "retraite", "retraites") || !answerHas(topic, "annuites", "annuite", "duree de cotisation", "annees de cotisation", "annees de cotisations") {
		return false
	}
	for _, word := range strings.Fields(topic) {
		if !retirementTermsWords[word] {
			return false
		}
	}
	var selected answerItem
	for _, i := range c.searchIndex.candidates[person.ID] {
		m := c.Measures[i]
		if m.Candidate != person.ID || m.Scope != "campagne" || !programmeAuthorMatches(m, person, "personnel") {
			continue
		}
		if len(m.Metrics) < 2 {
			continue
		}
		item := c.measureAnswer(m)
		if item.Version == "" {
			continue
		}
		var joint []answerFact
		for _, raw := range m.Metrics {
			var metric struct {
				Key, Label, Unit, SourceID string
				Value                      json.Number
			}
			if json.Unmarshal(raw, &metric) != nil {
				return false
			}
			if metric.Key != "age-depart" && metric.Key != "annuites" {
				continue
			}
			if metric.Key == "age-depart" && metric.Unit != "ans" || metric.Key == "annuites" && metric.Unit != "annuités" {
				return false
			}
			for _, fact := range item.Facts {
				if fact.Label == metric.Label && fact.Unit == metric.Unit && fact.SourceID == metric.SourceID && fact.Value == metric.Value.String() && answerFactURL(fact, item.Sources) != "" {
					joint = append(joint, fact)
				}
			}
		}
		if len(joint) != 2 || joint[0].Unit == joint[1].Unit || joint[0].SourceID != joint[1].SourceID {
			continue
		}
		if selected.ID != "" {
			return false
		}
		item.Facts = joint
		for _, detail := range []*string{m.Timing, m.Beneficiaries} {
			if detail != nil && !strings.Contains(item.Summary, *detail) {
				item.Summary += " " + *detail
			}
		}
		selected = item
	}
	if selected.ID == "" {
		return false
	}
	result.Results = []answerItem{selected}
	result.Coverage.Scope = "Proposition de campagne attribuée à " + person.Name
	result.finish(1, "L’âge de départ et la durée de cotisation proviennent de la même fiche.")
	if answerHas(topic, "legal") {
		result.describe("partiel", "age_legal_non_etabli", "La fiche donne un âge de départ cible. Elle ne suffit pas à établir qu’il s’agit de l’âge légal.")
	}
	return true
}

// Require all terms of each question, exactly one match, and a source for the
// requested measure. The ordinary search still handles other formulations.
func (c *snapshot) answerProgrammeMetrics(result *documentaryAnswer, person candidate, topic string) {
	if c.answerProgrammeAnnualSchedule(result, person, topic) {
		return
	}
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
