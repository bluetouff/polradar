package main

import (
	"math/big"
	"regexp"
	"slices"
	"strings"
	"unicode"
)

// Lexical postings can locate a document. They do not establish authorship,
// negation, or that a number belongs to the unit and base in the question.
var negatedProgrammePosition = regexp.MustCompile(`\b(?:ne|n) (?:[\p{L}]+ ){0,2}(?:propose(?:nt|rait|raient)?|veut|veulent|voudrait|souhaite(?:nt|rait)?|prevoit|prevoient|soutient|soutiennent|defend(?:ent)?) (?:t )?(?:(?:il|elle|ils|elles) )?(?:pas|plus|jamais)\b`)

var answerExplicitQuantity = regexp.MustCompile(`(?i)([+−-]?[0-9]+(?:[ \x{00a0}\x{202f}][0-9]{3})*(?:[.,][0-9]+)?)\s*(%|(?:(?:millions?|milliards?) (?:d['’]|de )?)?(?:€|euros?\b)|pour cent\b|points? (?:de pib|de pourcentage)\b|(?:annuites?|ans?|annees?|mois|semaines?|jours?|heures?|minutes?|kwh|mwh|gwh|twh|tonnes?|litres?|kilometres?|metres?|kg)\b)`)

var answerQuantityPeriod = regexp.MustCompile(`\b(?:par |chaque )(an|annee|mois|trimestre|semaine|jour|heure)\b`)

// Separate amounts at clause boundaries before assigning nearby labels.
var answerQuantityBoundary = regexp.MustCompile(`[;!?\n]|[.,]\s+|\s+(?:et|ou|contre|puis|soit|tandis que)\s+`)
var answerQuantityBound = regexp.MustCompile(`\b(au moins|au minimum|au plus|au maximum|jusqu a|plus de|moins de|superieur a|inferieur a|environ|pres de)(?: (?:de|d|a))?$`)
var answerReduction = regexp.MustCompile(`\b(?:baisse|baisser|diminution|diminuer|reduction|reduire) (?:[a-z]+ ){0,5}de$`)

var answerNumberText = strings.NewReplacer(" ", "", "\u00a0", "", "\u202f", "", "−", "-", ",", ".")
var answerUnits = strings.NewReplacer("euros", "€", "euro", "€", "pour cent", "%", "annees", "ans", "annee", "an", "millions", "million", "milliards", "milliard", "points ", "point ", " d'", " ", " d’", " ", " de €", " €")

type answerQuantity struct {
	value, unit, period, basis, scope, bound string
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
		left, right := 0, len(text)
		if i > 0 {
			left = matches[i-1][1]
		}
		if i+1 < len(matches) {
			right = matches[i+1][0]
		}
		before, after := text[left:loc[0]], text[loc[1]:right]
		if in := answerQuantityBoundary.FindAllStringIndex(before, -1); len(in) > 0 {
			before = before[in[len(in)-1][1]:]
		} else if i > 0 {
			// With no boundary, the gap belongs to the preceding amount.
			before = ""
		}
		if in := answerQuantityBoundary.FindStringIndex(after); in != nil {
			after = after[:in[0]]
		}
		before, after = normalize(before), normalize(strings.ReplaceAll(after, "/", " par "))
		quantity.period = mergeQuantityLabel(quantityPeriod(before), quantityPeriod(after))
		quantity.basis = mergeQuantityLabel(quantityBasis(before), quantityBasis(after))
		if unit == "%" && (answerHas(after, "du pib", "de produit interieur brut") ||
			strings.HasPrefix(after, "pib") || answerHas(before, "en pourcentage du pib", "en pour cent du pib")) {
			quantity.scope = "pib"
		}
		if bound := answerQuantityBound.FindStringSubmatch(before); len(bound) > 0 {
			switch bound[1] {
			case "au moins", "au minimum":
				quantity.bound = "minimum"
			case "au plus", "au maximum":
				quantity.bound = "maximum"
			case "jusqu a":
				quantity.bound = "horizon"
			case "plus de", "superieur a":
				quantity.bound = "plus"
			case "moins de", "inferieur a":
				quantity.bound = "moins"
			case "environ", "pres de":
				quantity.bound = "approximation"
			}
		}
		quantities = append(quantities, quantity)
	}
	return quantities
}

func mergeQuantityLabel(before, after string) string {
	switch {
	case before == "":
		return after
	case after == "" || before == after:
		return before
	default:
		return "indetermine"
	}
}

func quantityPeriod(text string) string {
	if match := answerQuantityPeriod.FindStringSubmatch(text); len(match) > 0 {
		if match[1] == "annee" {
			return "an"
		}
		return match[1]
	}
	switch {
	case answerHas(text, "annuel", "annuelle", "annuels", "annuelles"):
		return "an"
	case answerHas(text, "mensuel", "mensuelle", "mensuels", "mensuelles"):
		return "mois"
	case answerHas(text, "hebdomadaire", "hebdomadaires"):
		return "semaine"
	case answerHas(text, "horaire", "horaires"):
		return "heure"
	}
	return ""
}

func quantityBasis(text string) string {
	switch {
	case answerHas(text, "brut", "bruts", "brute", "brutes"):
		return "brut"
	case answerHas(text, "net", "nets", "nette", "nettes"):
		return "net"
	case answerHas(text, "ht", "hors taxes"):
		return "ht"
	case answerHas(text, "ttc", "toutes taxes comprises"):
		return "ttc"
	}
	return ""
}

func (wanted answerQuantity) supports(actual answerQuantity) bool {
	if actual.unit != wanted.unit || wanted.period == "indetermine" || wanted.basis == "indetermine" ||
		(wanted.period != "" && actual.period != wanted.period) ||
		(wanted.basis != "" && actual.basis != wanted.basis) || (wanted.scope != "" && actual.scope != wanted.scope) {
		return false
	}
	if wanted.value == actual.value {
		switch wanted.bound {
		case "plus", "moins":
			return wanted.bound == actual.bound
		case "minimum":
			return actual.bound == "" || actual.bound == "minimum" || actual.bound == "plus"
		case "horizon":
			return actual.bound == "" || actual.bound == "horizon" || actual.bound == "maximum"
		case "maximum":
			return actual.bound == "" || actual.bound == "maximum" || actual.bound == "moins"
		default:
			return wanted.bound == actual.bound
		}
	}
	// An upper bound cannot establish a minimum, and an approximation
	// cannot substantiate an exact threshold.
	if wanted.bound == "" || (wanted.bound == "approximation" || wanted.bound == "horizon") || actual.bound == "approximation" {
		return false
	}
	requested, _ := new(big.Rat).SetString(wanted.value)
	documented, _ := new(big.Rat).SetString(actual.value)
	if requested == nil || documented == nil {
		return false
	}
	switch wanted.bound {
	case "minimum", "plus":
		return documented.Cmp(requested) > 0 && (actual.bound == "" || actual.bound == "minimum" || actual.bound == "plus")
	case "maximum", "moins":
		return documented.Cmp(requested) < 0 && (actual.bound == "" || actual.bound == "maximum" || actual.bound == "moins")
	}
	return false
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

var answerSupportFraming = wordSet("sait decrit decrite expose exposee explique forme figurent mentionne mentionnent cite citent programme programmes proposees proposes savoir")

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

var explicitProgrammeCondition = regexp.MustCompile(`\b(?:si|sauf|sans|a condition que|en cas de) ([\p{L}0-9 ]+)$`)

type programmeClaim struct {
	quantities []answerQuantity
	condition  string
	negative   bool
}

func requestedProgrammeClaim(question, topic string) programmeClaim {
	claim := programmeClaim{
		quantities: answerQuantities(question),
		negative:   negatedProgrammePosition.MatchString(topic),
	}
	if match := explicitProgrammeCondition.FindStringSubmatch(topic); len(match) > 0 {
		claim.condition = match[0]
	}
	return claim
}

func (claim programmeClaim) required() bool {
	return claim.negative || claim.condition != "" || len(claim.quantities) != 0
}

func (claim programmeClaim) supports(item answerItem) bool {
	if claim.negative || !itemSupportsQuantities(item, claim.quantities) {
		return false
	}
	if claim.condition == "" {
		return true
	}
	if len(item.Sources) == 1 && item.Sources[0].Passage != "" &&
		(answerHas(normalize(item.Title), claim.condition) || answerHas(normalize(item.Summary), claim.condition)) {
		return true
	}
	return slices.ContainsFunc(item.Facts, func(fact answerFact) bool {
		return answerFactURL(fact, item.Sources) != "" && answerHas(normalize(fact.Condition), claim.condition) &&
			itemSupportsQuantities(answerItem{Facts: []answerFact{fact}, Sources: item.Sources}, claim.quantities)
	})
}

func (a *documentaryAnswer) qualifyProgrammeClaims(question, topic string) bool {
	claim := requestedProgrammeClaim(question, topic)
	if !claim.required() {
		return false
	}
	kept := make([]answerItem, 0, len(a.Results))
	for _, item := range a.Results {
		if claim.supports(item) {
			kept = append(kept, item)
		} else {
			a.addRelatedDocument(item, topic)
		}
	}
	if len(kept) != len(a.Results) {
		a.Results = kept
		a.finish(len(kept), "Les passages doivent étayer la quantité, le périmètre et les conditions de la demande.")
	}
	return true
}
