package main

import (
	"encoding/json"
	"strings"
)

func (c *snapshot) budgetEvidence(row record, person, version string) (answerItem, bool) {
	if row.str("currency") != "EUR" || !documentaryNodeID.MatchString(row.str("id")) {
		return answerItem{}, false
	}
	var euros json.Number
	if json.Unmarshal(row["euros"], &euros) != nil || euros == "" {
		return answerItem{}, false
	}
	href := site + "/budget-programmes/#" + row.str("id")
	item := newAnswerItem(row.str("id"), row.str("label"), href)
	item.Author, item.Status, item.Person, item.Version = row.str("estimator"), row.str("origin"), person, version
	item.Summary = answerText(row.str("assumptions"), 720)
	item.addSource(c.answerCitation(reference{SourceID: row.str("source"), Locator: row.str("locator")}))
	if len(item.Sources) == 0 {
		return answerItem{}, false
	}
	period := row.str("period")
	if horizon := row.str("horizon"); horizon != "" {
		period += " · " + horizon
	}
	item.Facts = append(item.Facts, answerFact{Label: row.str("kind"), Value: euros.String(), Unit: "€", Period: period, Basis: row.str("grossNet"), Condition: row.str("publicScope"), SourceID: row.str("source")})

	var approximate bool
	if raw := row["approximate"]; raw != nil {
		if json.Unmarshal(raw, &approximate) != nil {
			return answerItem{}, false
		}
		if approximate {
			item.Facts[0].Label += " (estimation approximative)"
		}
	}
	return item, true
}

var budgetQuestionNoise = wordSet("annonce associe estime apres couterait couteront coute cout montant enveloppe annuel annuelle global total supplement budget programme distribue cherche plan")

// A budget entry is attached to the edition named by its target, even when the
// current fiche has changed. An annual amount cannot be inferred from a total.
func (c *snapshot) recoverBudgetEvidence(result *documentaryAnswer, question, topic string, people []candidate) error {
	if !answerHas(topic, "cout", "couterait", "coute", "quel montant", "quelle enveloppe", "quel supplement", "quel budget") ||
		c.contract.major("budgets") != dataMajor || !validAnswerDates(question) || len(answerDates(question)) != 0 || len(people) > 1 ||
		answerHas(topic, "par personne", "par enfant", "par beneficiaire", "unitaire", "par menage", "hors", "sauf", "pas", "uniquement", "si", "actuel", "mensuel", "par mois", "cumul", "par habitant", "depuis", "en vigueur") {
		return nil
	}
	var author string
	if len(people) == 1 {
		author = people[0].Name
		if people[0].WithdrawnOn != "" && !answerHas(topic, "proposait", "avait propose", "avant son retrait", "archivee", "annoncait") {
			return nil
		}
	} else {
		party, scope, subject := c.metricAuthor(people, topic)
		if scope != "parti" {
			return nil
		}
		author, topic = party.Party, subject
	}
	for _, phrase := range []string{"sans annualiser", "sans extrapoler sur un an", "sans extrapolation annuelle"} {
		topic = strings.ReplaceAll(" "+topic+" ", " "+phrase+" ", " ")
	}
	if answerHas(topic, "sans") {
		return nil
	}
	terms := answerTerms(topic)
	rows, err := c.answerRecords("budgets")
	if err != nil {
		return err
	}
	var selected answerItem
	var link answerLink
	for _, row := range rows {
		if row.str("origin") != "annonce" || row.str("status") != "reliee" || row.str("locator") == "" || row.str("period") == "" ||
			normalize(row.str("estimator")) != normalize(author) || len(people) == 1 && row.str("scope") != "campagne" || len(people) == 0 && row.str("scope") != "parti" ||
			answerHas(topic, "par an", "annuel", "annuelle", "chaque annee") && row.str("period") != "annuel" {
			continue
		}
		label := indexedTerms(row.str("label"))
		context := indexedTerms(row.str("locator") + " " + row.str("publicScope") + " " + row.str("horizon") + " " + c.bySource[row.str("source")].Title)
		hits := 0
		for _, term := range terms {
			if budgetQuestionNoise[term] {
				continue
			}
			if programmePassageTerm(label, term) {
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
		var targets []struct {
			VersionID, MeasureID, Author string
			Number                       int
		}
		if json.Unmarshal(row["targets"], &targets) != nil {
			return invalidCorpus
		}
		if len(targets) != 1 || selected.ID != "" {
			return nil
		}
		target := targets[0]
		n, ok := c.byID[target.MeasureID]
		if !ok || len(people) == 1 && c.Measures[n].Candidate != people[0].ID || target.Author != author {
			return nil
		}
		for _, v := range c.history[target.MeasureID] {
			if v.ID != target.VersionID || v.Number != target.Number || v.Author != target.Author {
				continue
			}
			selected, ok = c.budgetEvidence(row, c.Measures[n].Candidate, v.ID)
			if !ok {
				return nil
			}
			link = answerLink{"Version chiffrée de la mesure", measureURL(target.MeasureID, v.Number)}
		}
		if selected.ID == "" {
			return nil
		}
	}
	if selected.ID != "" {
		*result = newDocumentaryAnswer("financement")
		result.Results = []answerItem{selected}
		result.Links = append(result.Links, link)
		explanation := "Montant annoncé par " + author + " pour la version citée. " + selected.Facts[0].Period + "."
		if len(people) == 1 && people[0].WithdrawnOn != "" {
			explanation += " Cette candidature a été retirée."
		}
		result.finish(1, explanation)
	}
	return nil
}
