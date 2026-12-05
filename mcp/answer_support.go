package main

import (
	"regexp"
	"slices"
	"strings"
	"unicode"
)

// Lexical postings can locate a document. They do not establish authorship,
// negation, or that a number belongs to the unit and base in the question.
var negatedProgrammePosition = regexp.MustCompile(`\b(?:ne|n) (?:[\p{L}]+ ){0,2}(?:propose(?:nt|rait|raient)?|veut|veulent|voudrait|souhaite(?:nt|rait)?|prevoit|prevoient|soutient|soutiennent|defend(?:ent)?) (?:t )?(?:(?:il|elle|ils|elles) )?(?:pas|plus|jamais)\b`)

var answerExplicitQuantity = regexp.MustCompile(`(?i)([+−-]?[0-9]+(?:[ \x{00a0}\x{202f}][0-9]{3})*(?:[.,][0-9]+)?)\s*(%|(?:(?:millions?|milliards?) (?:d['’]|de )?)?(?:€|euros?\b)|pour cent\b|points? (?:de pib|de pourcentage)\b|(?:ans?|annees?|mois|semaines?|jours?|heures?|minutes?|kwh|mwh|gwh|twh|tonnes?|litres?|kilometres?|metres?|kg)\b)`)

var answerQuantityPeriod = regexp.MustCompile(`\b(?:par |chaque )(an|annee|mois|trimestre|semaine|jour|heure)\b`)
var answerReduction = regexp.MustCompile(`\b(?:baisse|baisser|diminution|diminuer|reduction|reduire) (?:[a-z]+ ){0,5}de$`)

var answerNumberText = strings.NewReplacer(" ", "", "\u00a0", "", "\u202f", "", "−", "-", ",", ".")
var answerUnits = strings.NewReplacer("euros", "€", "euro", "€", "pour cent", "%", "annees", "ans", "annee", "an", "millions", "million", "milliards", "milliard", "points ", "point ", " d'", " ", " d’", " ", " de €", " €")

type answerQuantity struct {
	value, unit, period, basis, scope string
}

func answerQuantities(text string) []answerQuantity {
	text = accents.Replace(strings.ToLower(strings.ReplaceAll(text, "’", "'")))
	var quantities []answerQuantity
	matches := answerExplicitQuantity.FindAllStringSubmatchIndex(text, -1)
	for i, loc := range matches {
		// A hyphen inside an identifier or date is not a negative amount.
		if loc[0] > 0 && text[loc[0]-1] >= '0' && text[loc[0]-1] <= '9' {
			continue
		}
		value := answerNumberText.Replace(text[loc[2]:loc[3]])
		if !strings.HasPrefix(value, "+") && !strings.HasPrefix(value, "-") && answerReduction.MatchString(normalize(text[:loc[0]])) {
			value = "-" + value
		}
		number := numericDocumentValue(strings.TrimPrefix(value, "+"))
		if number == nil {
			continue
		}
		value = number.RatString()
		unit := answerUnits.Replace(text[loc[4]:loc[5]])
		if unit != "mois" {
			unit = strings.TrimSuffix(unit, "s")
		}
		quantity := answerQuantity{value: value, unit: unit}
		// Qualifiers after an amount belong only to that amount. This avoids
		// borrowing a period or base from a neighbouring figure.
		end := len(text)
		if i+1 < len(matches) {
			end = matches[i+1][0]
		}
		qualifiers := normalize(strings.ReplaceAll(text[loc[1]:end], "/", " par "))
		if match := answerQuantityPeriod.FindStringSubmatch(qualifiers); len(match) > 0 {
			quantity.period = match[1]
		} else if answerHas(qualifiers, "annuel", "annuelle", "annuels", "annuelles") {
			quantity.period = "an"
		} else if answerHas(qualifiers, "mensuel", "mensuelle", "mensuels", "mensuelles") {
			quantity.period = "mois"
		}
		if quantity.period == "annee" {
			quantity.period = "an"
		}
		if answerHas(qualifiers, "brut", "bruts", "brute", "brutes") {
			quantity.basis = "brut"
		} else if answerHas(qualifiers, "net", "nets", "nette", "nettes") {
			quantity.basis = "net"
		} else if answerHas(qualifiers, "ht", "hors taxes") {
			quantity.basis = "ht"
		} else if answerHas(qualifiers, "ttc", "toutes taxes comprises") {
			quantity.basis = "ttc"
		}
		if unit == "%" && (answerHas(qualifiers, "du pib", "de produit interieur brut") || strings.HasPrefix(qualifiers, "pib")) {
			quantity.scope = "pib"
		}
		quantities = append(quantities, quantity)
	}
	return quantities
}

func (wanted answerQuantity) supports(actual answerQuantity) bool {
	return actual.value == wanted.value && actual.unit == wanted.unit &&
		(wanted.period == "" || actual.period == wanted.period) && (wanted.basis == "" || actual.basis == wanted.basis) &&
		(wanted.scope == "" || actual.scope == wanted.scope)
}

func itemSupportsQuantities(item answerItem, wanted []answerQuantity) bool {
	var documented []answerQuantity
	if slices.ContainsFunc(item.Sources, func(source answerSource) bool { return source.ID != "" && source.Passage != "" }) {
		documented = answerQuantities(item.Title)
		if len(item.Sources) == 1 {
			for _, sentence := range retrievalSentence.Split(item.Summary, -1) {
				documented = append(documented, answerQuantities(sentence)...)
			}
		}
	}
	for _, fact := range item.Facts {
		if answerFactURL(fact, item.Sources) != "" {
			documented = append(documented, answerQuantities(fact.Value+" "+fact.Unit+" "+fact.Basis+" "+fact.Period)...)
		}
	}
	return !slices.ContainsFunc(wanted, func(quantity answerQuantity) bool {
		return !slices.ContainsFunc(documented, quantity.supports)
	})
}

func (a *documentaryAnswer) addRelatedDocument(item answerItem, topic string) {
	if len(a.Leads) >= answerLimit || item.Title == "" {
		return
	}
	key := indexedTerms(item.Title + " " + item.Summary)
	if !slices.ContainsFunc(retrievalTerms(topic), func(term string) bool {
		return strings.IndexFunc(term, unicode.IsLetter) >= 0 && !answerSupportFraming[term] && !programmeDurationUnits[term] && programmePassageTerm(key, term)
	}) {
		return
	}
	if dest := answerDocumentURL(item.URL); dest != "" && !slices.ContainsFunc(a.Leads, func(link answerLink) bool { return link.URL == dest }) {
		a.Leads = append(a.Leads, answerLink{item.Title, dest})
	}
}

var answerSupportFraming = wordSet("sait decrit decrite expose exposee explique programme programmes proposees proposes savoir")

// Recover a positive result only when the title of a precisely cited piece
// identifies the requested subject. Ranking can nominate candidates, but
// source, date and programme qualifications require their specific paths.
func exactDocumentSubject(item answerItem, question, topic string) bool {
	if negatedProgrammePosition.MatchString(topic) ||
		programmeMetricQuestion.MatchString(topic) || answerHas(topic, "programme", "programmes", "si", "sauf", "hors", "sans", "uniquement", "seulement", "a condition") ||
		!slices.ContainsFunc(item.Sources, func(source answerSource) bool { return source.ID != "" && source.Passage != "" }) {
		return false
	}
	wanted := answerQuantities(question)
	if strings.ContainsFunc(topic, unicode.IsDigit) && (len(wanted) == 0 || !itemSupportsQuantities(item, wanted)) {
		return false
	}
	terms := slices.DeleteFunc(retrievalTerms(topic), func(term string) bool { return answerSupportFraming[term] })
	key := indexedTerms(item.Title)
	if len(item.Sources) == 1 {
		// Scope words may appear in the title of the cited document.
		// Only use a single reference to avoid joining unrelated sources.
		for term := range indexedTerms(item.Sources[0].Document) {
			key[term] = true
		}
	}
	if key["plafond"] || key["plafonner"] {
		key["limite"] = true
	}
	if len(wanted) > 0 && len(item.Sources) == 1 && key["horizon"] && key["exploitation"] && answerHas(normalize(item.Summary), "exploitation au dela") {
		// A sourced operating horizon and the stated conditions for
		// operation beyond the previous horizon document an extension.
		key["prolonger"] = true
	}
	return len(terms) >= 2 && !slices.ContainsFunc(terms, func(term string) bool { return !programmePassageTerm(key, term) })
}

func (a *documentaryAnswer) qualifyProgrammeClaims(question, topic string) bool {
	wanted := answerQuantities(question)
	negative := negatedProgrammePosition.MatchString(topic)
	if len(wanted) == 0 && !negative {
		return false
	}
	kept := make([]answerItem, 0, len(a.Results))
	for _, item := range a.Results {
		if !negative && itemSupportsQuantities(item, wanted) {
			kept = append(kept, item)
		} else {
			a.addRelatedDocument(item, topic)
		}
	}
	if len(kept) != len(a.Results) {
		a.Results = kept
		a.finish(len(kept), "Seules les fiches qui précisent la quantité demandée dans son unité et sa période sont présentées.")
	}
	return true
}
