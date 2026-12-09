package main

import "strings"

func candidateStatusScope(topic string) (status, edition string, pinned bool) {
	if match := answerEditionPrefix.FindStringSubmatch(topic); match != nil {
		return strings.TrimSpace(topic[len(match[0]):]), documentaryDayValue(match[1]), true
	}
	return topic, "", false
}

func (c *snapshot) answerScopedCandidateStatus(person candidate, status, edition string, pinned bool) documentaryAnswer {
	result := newDocumentaryAnswer("candidature")
	if !c.matchesStatusDate(person, status) {
		result.finish(0, "")
		result.describe("sans-resultat", "statut_date_non_documente", "La source du statut ne correspond pas à l’annonce datée demandée.")
		return result
	}
	if !pinned || edition != "" && edition == c.Meta.Edition {
		c.answerCandidateProfile(&result, person, status)
		return result
	}

	// A dated withdrawal can establish the status at an earlier date. The
	// live register alone cannot establish that a candidacy was active then.
	proof := c.answerCitation(reference{SourceID: person.StatusSource})
	proofDay := proof.Publication
	if !dayOK(proofDay) {
		proofDay = proof.Consultation
	}
	if !dayOK(edition) || !dayOK(c.Meta.Edition) || edition > c.Meta.Edition ||
		!dayOK(person.WithdrawnOn) || normalize(person.Status) != "candidature retiree" ||
		!dayOK(proofDay) || proofDay < person.WithdrawnOn || proofDay > edition ||
		proof.ID == "" || proof.URL == "" || proof.Document == "" {
		result.finish(0, "")
		result.describe("sans-resultat", "statut_date_non_documente", "Aucune transition de candidature sourcée n’établit le statut à la date demandée.")
		return result
	}
	result.Title = person.Name
	result.Coverage.URL = site + "/candidats/" + person.ID + "/"
	result.Coverage.Scope = "Statut établi au " + edition
	item := newAnswerItem(person.ID, person.Name, result.Coverage.URL)
	item.Person, item.Status = person.ID, person.Status
	item.Date, item.Kind = person.WithdrawnOn, "evenement"
	item.addSource(proof)
	item.Facts = append(item.Facts,
		answerFact{Label: "Retrait de candidature", Value: person.WithdrawnOn, SourceID: proof.ID},
		answerFact{Label: "Statut de la candidature", Value: person.Status, Period: edition, SourceID: proof.ID},
	)
	result.Results = append(result.Results, item)
	result.finish(1, "Le registre date le retrait et cite une source disponible à la date demandée.")
	return result
}
