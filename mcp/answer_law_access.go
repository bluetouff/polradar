package main

import (
	"encoding/json"
	"regexp"
	"strings"
)

type digitalWalletFields struct {
	access  bool
	minimum bool
}

func requestedWalletFields(topic string) digitalWalletFields {
	if !answerHas(topic, "portefeuille", "portefeuilles") ||
		!answerHas(topic, "identite numerique", "identite europeen", "eidas") ||
		answerHas(topic, "proposition", "programme", "propose", "sondage", "reforme", "abroger", "combien de temps") ||
		asksLawReference(topic) || asksDatedLawValidity(topic) {
		return digitalWalletFields{}
	}
	return digitalWalletFields{
		access: answerHas(topic, "services publics", "services prives") &&
			answerHas(topic, "acceder", "acces", "accessibles") &&
			!answerHas(topic, "refuser l acces", "refuse l acces", "interdire l acces", "interdit l acces", "bloquer l acces", "imposer", "impose") &&
			answerHas(topic, "autre moyen", "autres moyens", "refuser", "refuse", "sans portefeuille", "sans le portefeuille", "sans utiliser", "sans l utiliser", "sans ce portefeuille", "n utilise pas", "n ai pas"),
		minimum: answerHas(topic, "etat membre", "etats membres") &&
			answerHas(topic, "combien", "minimum", "nombre", "au moins"),
	}
}

// The public dossier explicitly attributes both rules to these paragraphs.
// Require the full attributed rule and use its separate propositions so an
// access guarantee never inherits the minimum that applies to Member States.
var walletSupply = regexp.MustCompile(`^le cadre eidas demande a chaque etat membre de fournir au moins (un|[1-9][0-9]*) portefeuille(s)? d identite numerique$`)

func summarizedWalletFacts(rule lawRule, fields digitalWalletFields) []answerFact {
	if len(rule.Refs) != 1 || rule.Refs[0].SourceID != "eurlex-eidas-2024" ||
		normalize(rule.Refs[0].Label) != "eidas art 5 bis 1 et 15" {
		return nil
	}
	sentences := strings.Split(strings.TrimSuffix(strings.TrimSpace(rule.Body), "."), ".")
	if len(sentences) != 3 || normalize(sentences[1]) != "son utilisation reste volontaire" ||
		normalize(sentences[2]) != "les services publics et prives restent accessibles par d autres moyens d identification existants" {
		return nil
	}
	match := walletSupply.FindStringSubmatch(normalize(sentences[0]))
	if match == nil {
		return nil
	}
	var facts []answerFact
	if fields.access {
		facts = append(facts, answerFact{
			Label: "Accès aux services publics et privés sans portefeuille", Value: "Oui",
			Condition:     "Par d’autres moyens d’identification existants.",
			SourcePassage: "Article 5 bis, paragraphe 15",
		})
	}
	if fields.minimum {
		number, unit := match[1], "portefeuille"+match[2]
		citable := "Au moins " + number + " " + unit
		if number == "un" {
			number = "1"
		}
		facts = append(facts, answerFact{
			Label: "Nombre minimal par État membre", Value: number, Unit: unit, ValeurCitable: citable,
			Basis: "Obligation de fourniture par État membre.", SourcePassage: "Article 5 bis, paragraphe 1",
		})
	}
	return facts
}

func (c *snapshot) answerWalletLaw(question, topic string) (documentaryAnswer, bool, error) {
	fields := requestedWalletFields(topic)
	if fields == (digitalWalletFields{}) || !validAnswerDates(question) || c.contract.major("droit") != dataMajor {
		return documentaryAnswer{}, false, nil
	}
	rows, err := c.answerRecords("droit")
	if err != nil {
		return documentaryAnswer{}, false, err
	}
	var hit answerItem
	for _, row := range rows {
		if row["rules"] == nil {
			continue
		}
		var rules []lawRule
		if json.Unmarshal(row["rules"], &rules) != nil {
			return documentaryAnswer{}, false, invalidCorpus
		}
		for _, rule := range rules {
			facts := summarizedWalletFacts(rule, fields)
			if len(facts) == 0 {
				continue
			}
			item := c.lawRuleEvidence(row.str("id"), row, rule, nil, false)
			if len(item.Sources) != 1 || item.URL == "" || item.Date == "" {
				continue
			}
			if hit.ID != "" {
				return documentaryAnswer{}, false, nil
			}
			base := item.Sources[0]
			item.Sources = nil
			for i := range facts {
				source := base
				source.Passage = facts[i].SourcePassage
				item.addSource(source)
				facts[i].SourceID, facts[i].URLSource = source.ID, source.URL
			}
			item.Facts = facts
			hit = item
		}
	}
	if hit.ID == "" {
		return documentaryAnswer{}, false, nil
	}
	result := newDocumentaryAnswer("juridique")
	result.Coverage.URL = hit.URL
	result.Links = []answerLink{{"Lire le dossier de droit en vigueur", hit.URL}}
	result.Results = []answerItem{hit}
	result.finish(1, "Le règlement distingue l’accès des utilisateurs et l’obligation de fourniture des États membres.")
	return result, true, nil
}
