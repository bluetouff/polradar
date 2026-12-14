package main

import (
	"encoding/json"
	"regexp"
	"strings"
)

var (
	lawPower             = regexp.MustCompile(`à partir de ([1-9][0-9]*) kW de puissance`)
	lawAppointingBody    = regexp.MustCompile(`^((?:Le |La |Les |L’)[\pL ’-]{2,64}?) désigne les? `)
	lawIncidentRecipient = regexp.MustCompile(` signale à (?:l’|la |au )?([A-Z]{2,12}) `)
	lawLookupNoise       = wordSet("article loi code encadre permet pose professionnel partir communiquer kilowatts europeen niveau doivent doit ils selon apres quelle autorite signale signaler menace gravement")
)

// Bind an extracted value to a single rule and a single verified reference.
// The title of the dossier alone cannot establish the scope of the answer.
func ruleLookupFact(rule lawRule, topic string) (answerFact, bool) {
	if len(rule.Refs) != 1 || rule.Body == "" || rule.Title == "" {
		return answerFact{}, false
	}
	ref := rule.Refs[0]
	if asksLawReference(topic) {
		if !strings.Contains(ref.Label, "art. ") {
			return answerFact{}, false
		}
		return lawDossierFact(topic)(ref)
	}
	var pattern *regexp.Regexp
	var fact answerFact
	switch {
	case answerHas(topic, "quelle puissance", "combien de kilowatts"):
		pattern = lawPower
		fact = answerFact{Label: "Seuil de puissance", Unit: "kW", Condition: "À partir de cette puissance"}
	case answerHas(topic, "qui designe", "quelle autorite designe"):
		pattern = lawAppointingBody
		fact.Label = "Autorité de désignation"
	case answerHas(topic, "a qui", "a quelle autorite") && answerHas(topic, "signaler", "signale"):
		pattern = lawIncidentRecipient
		fact.Label = "Destinataire du signalement"
	default:
		return answerFact{}, false
	}
	matches := pattern.FindAllStringSubmatch(rule.Body, 2)
	if len(matches) != 1 || answerHas(normalize(rule.Body), "ne", "pas", "sauf", "ou bien") {
		return answerFact{}, false
	}
	if pattern == lawPower {
		// Installed power and power drawn from the grid need not coincide.
		suffix := strings.SplitN(rule.Body, matches[0][0], 2)[1]
		if strings.HasPrefix(suffix, " installée") || strings.HasPrefix(suffix, " informatique installée") {
			fact.Label = "Seuil de puissance installée"
		} else if answerHas(topic, "installee") {
			return answerFact{}, false
		}
	}
	fact.Value = matches[0][1]
	return fact, true
}

func (c *snapshot) specificLawRule(question, topic string) (documentaryAnswer, bool, error) {
	var out documentaryAnswer
	if !(asksLawReference(topic) || answerHas(topic, "qui designe", "quelle autorite", "quelle puissance", "combien de kilowatts") || answerHas(topic, "a qui") && answerHas(topic, "signaler", "signale")) ||
		asksEuropeanLaw(topic) || asksLawPublication(topic) || !validAnswerDates(question) || c.contract.major("droit") != dataMajor ||
		answerHas(topic, "sauf", "sans", "pas", "uniquement", "programme", "propose", "proposition", "scrutin", "en vigueur le", "applicable le", "en vigueur au", "premier", "paragraphe", "articles", "serait", "etait", "en cas de", "watt", "megawatts", "mw") {
		return out, false, nil
	}
	rows, err := c.answerRecords("droit")
	if err != nil {
		return out, false, err
	}
	var selected answerItem
	for _, row := range rows {
		if len(row["rules"]) == 0 {
			continue
		}
		var rules []lawRule
		if json.Unmarshal(row["rules"], &rules) != nil {
			return out, false, invalidCorpus
		}
		for _, rule := range rules {
			fact, ok := ruleLookupFact(rule, topic)
			if !ok {
				continue
			}
			ref := rule.Refs[0]
			label := normalize(ref.Label)
			// A date or article number may identify the instrument, never its current validity.
			if article := lawArticleQuestion.FindStringSubmatch(topic); article != nil && !answerHas(label, "art "+article[1]) {
				continue
			}
			if answerYear.MatchString(question) && (!answerHas(topic, "loi du", "loi francaise du") || len(answerDates(question)) != 1 || !answerHas(strings.ReplaceAll(topic, "loi francaise du", "loi du"), strings.Split(label, " art ")[0])) {
				continue
			}
			words := indexedTerms(rule.Title + " " + rule.Body)
			context := indexedTerms(ref.Label + " " + row.str("label") + " " + row.str("id") + " " + row.str("context") + " " + c.bySource[ref.SourceID].Title)
			hits := 0
			for _, term := range answerTerms(topic) {
				if lawLookupNoise[term] {
					continue
				}
				if programmePassageTerm(words, term) {
					hits++
					continue
				}
				if !programmePassageTerm(context, term) {
					hits = 0
					break
				}
			}
			if hits < 2 {
				continue
			}
			if selected.ID != "" {
				return out, false, nil
			}
			selected = c.lawRuleEvidence(row.str("id"), row, rule, func(lawReference) (answerFact, bool) { return fact, true }, false)
			if len(selected.Facts) != 1 || selected.URL == "" || selected.Summary != rule.Body {
				return out, false, nil
			}
		}
	}
	if selected.ID == "" {
		return out, false, nil
	}
	out = newDocumentaryAnswer("juridique")
	out.Results = []answerItem{selected}
	out.Coverage.URL = selected.URL
	out.Links = []answerLink{{"Lire le dossier de droit en vigueur", selected.URL}}
	out.finish(1, "Le dossier précise la règle et renvoie au texte applicable.")
	return out, true, nil
}
