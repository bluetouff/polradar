package main

import (
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

const publicAccountsCollection = "simulation-budgetaire"
const publicAccountsID = "comptes-publics-reference"
const publicAccountsYear = `(?:19|20)[0-9]{2}`

var (
	publicBalanceYear         = regexp.MustCompile(`\bsolde(?: signe)? (?:public|(?:de l ensemble )?des administrations publiques|des comptes publics)(?: francais(?:es)?| en france)?(?: annuel)? (?:(?:en|pour|de) |(?:de |pour |au titre de )?(?:l )?(?:exercice|annee) )?(` + publicAccountsYear + `)\b`)
	publicDebtYear            = regexp.MustCompile(`\b(?:dette (?:publique(?: brute)?|brute des administrations publiques|des administrations publiques(?: brute)?)|(?:ratio d )?endettement public brut)(?: francais(?:es)?| en france)? (?:(?:a |pour )?(?:la )?fin(?: de)? )?(` + publicAccountsYear + `)\b`)
	publicAccountsPublication = regexp.MustCompile(`\b(?:comptes(?: publics| nationaux| de reference)?(?: annuels)?(?: parus| publies| diffuses)?|publication(?: des comptes(?: publics| nationaux| de reference)?(?: annuels)?)?|parus?|publie(?:s|es?)?|diffuse(?:s|es?)?)(?: en| le| du| de| d)? ((?:[0-9]{1,2}(?:er)? )?(?:` +
		strings.Join(answerMonths, "|") + `) ` + publicAccountsYear + `|` + publicAccountsYear + ` [0-9]{2}(?: [0-9]{2})?)\b`)
	publicBalanceUnit    = regexp.MustCompile(`\b(points? (?:de pib|de produit interieur brut)|pourcentage (?:du pib|du produit interieur brut))\b`)
	publicBalanceFraming = tokenSet(strings.Fields("a affiche apres article aux chiffre combien dans d de des dites donne donnez du en est figure figurait figurant france indique indiquee indiquez insee il l la le les moi par paru parus pour publie publiee publies qu quel quelle s selon eleve t tel telle tire titre un une valeur vaut"))
)

type publicAccountsMetric struct {
	field, title, passage string
	pattern               *regexp.Regexp
}

var publicAccountMetrics = []publicAccountsMetric{
	{"balance", "Solde des administrations publiques", "Déficit au sens de Maastricht", publicBalanceYear},
	{"debt", "Dette brute des administrations publiques", "Dette des administrations publiques (brute)", publicDebtYear},
}

// Recognize one indicator with a publication date separate from its fiscal year.
func publicAccountsRequest(question string) (metric publicAccountsMetric, year int, days documentaryDays, unit string, ok bool) {
	if strings.Count(question, "?") > 1 || strings.Contains(question, ";") {
		return
	}
	text := normalize(strings.ReplaceAll(question, "%", " pourcentage "))
	var years [][]string
	for _, candidate := range publicAccountMetrics {
		found := candidate.pattern.FindAllStringSubmatch(text, 2)
		if len(found) == 0 {
			continue
		}
		if len(years) > 0 {
			return
		}
		years, metric = found, candidate
	}
	editions := publicAccountsPublication.FindAllStringSubmatch(text, 2)
	units := publicBalanceUnit.FindAllStringSubmatch(text, 2)
	if len(years) == 0 {
		return additionalPublicAccountsRequest(text, editions)
	}
	if len(years) != 1 || len(editions) != 1 || len(units) > 1 {
		return
	}
	framing := publicBalanceUnit.ReplaceAllString(publicAccountsPublication.ReplaceAllString(metric.pattern.ReplaceAllString(text, " "), " "), " ")
	for _, word := range strings.Fields(framing) {
		if !publicBalanceFraming[word] {
			return
		}
	}
	year, _ = strconv.Atoi(years[0][1])
	days, ok = publicAccountsEdition(editions)
	if !ok || days.first[:4] < years[0][1] {
		return publicAccountsMetric{}, 0, documentaryDays{}, "", false
	}
	unit = "% du PIB"
	if len(units) == 1 && strings.HasPrefix(units[0][1], "point") {
		unit = "points de PIB"
	}
	return
}

func publicAccountsEdition(editions [][]string) (documentaryDays, bool) {
	if len(editions) == 0 {
		return documentaryDays{}, true
	}
	if len(editions) != 1 {
		return documentaryDays{}, false
	}
	period := documentaryDayValue(editions[0][1])
	if period == "" {
		parts := strings.Fields(editions[0][1])
		if len(parts) != 2 {
			return documentaryDays{}, false
		}
		if month := slices.Index(answerMonths, parts[0]); month >= 0 {
			period = fmt.Sprintf("%s-%02d", parts[1], month+1)
		} else {
			period = strings.Join(parts, "-")
		}
	}
	return calendarPeriodDays(period)
}

func additionalPublicAccountsRequest(text string, editions [][]string) (metric publicAccountsMetric, year int, days documentaryDays, unit string, ok bool) {
	if !answerHas(text, "insee", "simulateur budgetaire") ||
		answerHas(text, "hors", "excluant", "simuler", "projection", "scenario", "hypothese", "prevision", "candidat", "avec cette mesure", "si", "serait", "seraient") {
		return
	}
	days, known := publicAccountsEdition(editions)
	if !known {
		return
	}
	exerciseText := publicAccountsPublication.ReplaceAllString(text, " ")
	years := programmeGapYear.FindAllString(exerciseText, 3)
	revenue := answerHas(text, "recettes publiques", "recettes des administrations publiques")
	spending := answerHas(text, "depenses publiques", "depenses de toutes les administrations publiques", "depenses des administrations publiques")
	state := answerHas(text, "solde de l etat", "financement de l etat", "deficit de l etat")
	switch {
	case len(years) == 1 && state && !spending && !revenue && answerHas(text, "milliards d euros", "md"):
		metric, unit = publicAccountsMetric{field: "solde-etat", title: "Besoin de financement de l’État"}, "Md€"
	case len(years) == 2 && revenue && !spending && !state && answerHas(text, "euros courants", "en valeur", "nominale", "nominal") &&
		answerHas(text, "augmente", "augmentation", "hausse", "variation", "evolution"):
		first, _ := strconv.Atoi(years[0])
		last, _ := strconv.Atoi(years[1])
		if last != first+1 {
			return
		}
		metric, unit = publicAccountsMetric{field: "variation-recettes-publiques", title: "Variation nominale des recettes publiques"}, "%"
	case len(years) == 1 && spending != revenue && !state && answerHas(text, "pib", "produit interieur brut") &&
		!(answerHas(text, "depenses") && answerHas(text, "recettes")) &&
		!answerHas(text, "milliards d euros", "augmentation", "attendues", "prevues", "variation"):
		metric, unit = publicAccountsMetric{field: "spending", title: "Part des dépenses publiques dans le PIB", passage: "Dépenses publiques"}, "% du PIB"
		if revenue {
			metric = publicAccountsMetric{field: "revenue", title: "Part des recettes publiques dans le PIB", passage: "Recettes publiques"}
		}
	default:
		return
	}
	year, _ = strconv.Atoi(years[len(years)-1])
	return metric, year, days, unit, days.first == "" || days.first[:4] >= years[len(years)-1]
}

func (c *snapshot) answerPublicAccounts(question string) (documentaryAnswer, bool, error) {
	metric, year, edition, unit, matched := publicAccountsRequest(question)
	if !matched {
		return documentaryAnswer{}, false, nil
	}
	result := newDocumentaryAnswer("economie")
	result.Title = metric.title
	result.Coverage.URL = site + "/economie/finances-publiques/"
	result.Coverage.Scope = "Comptes publics de référence de l’édition du corpus"
	result.Links = []answerLink{{"Consulter les finances publiques", result.Coverage.URL}}
	result.finish(0, "")
	result.describe("sans-resultat", "comptes_publics_non_disponibles", "Le corpus ne contient pas ce chiffre pour cet exercice dans l’édition demandée.")
	if c.contract.major(publicAccountsCollection) != dataMajor {
		return result, true, nil
	}
	data, err := c.publishedCollection(publicAccountsCollection, collections[publicAccountsCollection], answerCollectionLimit)
	if err != nil {
		return result, true, err
	}
	if metric.field == "solde-etat" || metric.field == "variation-recettes-publiques" {
		answerPublicAccountObservation(&result, data.publication(metric.field), year, edition, unit)
		return result, true, nil
	}
	row := data.publication(publicAccountsID)
	date, title, scope := row.str("date"), row.str("title"), row.str("scope")
	var exercise int
	if json.Unmarshal(row["year"], &exercise) != nil || exercise != year || !dayOK(date) ||
		(edition.first != "" && !edition.contains(date)) || row.str("unit") != "% du PIB" || title == "" || scope == "" {
		return result, true, nil
	}
	var values, original record
	if json.Unmarshal(row["values"], &values) != nil || json.Unmarshal(row["source"], &original) != nil {
		return result, true, nil
	}
	value := string(values[metric.field])
	source := answerSource{ID: publicAccountsID, Document: original.str("title"),
		URL: answerDocumentURL(original.str("url")), Publication: date, Passage: fmt.Sprintf("Tableau des comptes, ligne « %s », colonne %d", metric.passage, year)}
	if !answerNumberParts.MatchString(value) || source.URL == "" || source.Document == "" {
		return result, true, nil
	}
	condition := ""
	switch row.str("status") {
	case "provisional":
		condition = "Données provisoires."
	case "semi-definitive":
		condition = "Données semi-définitives."
	case "definitive":
		condition = "Données définitives."
	default:
		return result, true, nil
	}
	item := newAnswerItem(publicAccountsID, title, source.URL)
	item.Date, item.Kind, item.Status = date, "publication", row.str("status")
	item.addSource(source)
	period := strconv.Itoa(year)
	if metric.field == "debt" {
		period = "Fin " + period
		scope += " Dette au sens de Maastricht."
	}
	item.Facts = []answerFact{{Label: result.Title, Value: value, Unit: unit, Period: period,
		Basis: scope, Condition: condition, SourceID: source.ID}}
	result.Results = []answerItem{item}
	result.finish(1, "Valeur publiée dans les comptes publics de référence.")
	return result, true, nil
}

func answerPublicAccountObservation(result *documentaryAnswer, row record, year int, edition documentaryDays, unit string) {
	var exercise int
	date, scope, passage := row.str("date"), row.str("scope"), row.str("passage")
	value, id := string(row["value"]), row.str("id")
	if json.Unmarshal(row["year"], &exercise) != nil || exercise != year || !dayOK(date) ||
		(edition.first != "" && !edition.contains(date)) || row.str("unit") != unit ||
		id == "" || scope == "" || passage == "" || !answerNumberParts.MatchString(value) {
		return
	}
	period := strconv.Itoa(year)
	if id == "variation-recettes-publiques" {
		var before int
		if json.Unmarshal(row["previousYear"], &before) != nil || before != year-1 {
			return
		}
		period = fmt.Sprintf("%d par rapport à %d", year, before)
	}
	var original record
	if json.Unmarshal(row["source"], &original) != nil {
		return
	}
	source := answerSource{ID: original.str("id"), Document: original.str("title"), URL: answerDocumentURL(original.str("url")), Passage: passage, Publication: date}
	if source.ID == "" {
		source.ID = id
	}
	if source.Document == "" || source.URL == "" {
		return
	}
	item := newAnswerItem(id, result.Title, source.URL)
	item.Date, item.Kind = date, "publication"
	item.addSource(source)
	item.Facts = append(item.Facts, answerFact{Label: result.Title, Value: value, Unit: unit, Period: period,
		Basis: scope, SourceID: source.ID, URLSource: source.URL, SourcePassage: passage})
	result.Results = []answerItem{item}
	result.finish(1, "Valeur publiée par l’Insee dans le périmètre et l’unité indiqués.")
}
