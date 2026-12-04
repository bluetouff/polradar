package main

import (
	"slices"
	"strings"
)

var currentLawQuestions = []string{
	"droit en vigueur", "regles en vigueur", "loi applicable", "texte en vigueur",
	"est il obligatoire", "est elle obligatoire", "est ce obligatoire",
	"sont ils obligatoires", "sont elles obligatoires",
	"est il autorise", "est elle autorisee", "est il interdit", "est elle interdite",
}

func currentLawSubject(question, text string) (string, bool) {
	if answerHas(text, "propose", "proposent", "proposition", "propositions", "programme", "programmes", "etait", "serait") ||
		!validAnswerDates(question) || answerYear.MatchString(question) || len(answerDates(question)) != 0 {
		return "", false
	}
	found := false
	for _, phrase := range currentLawQuestions {
		if answerHas(text, phrase) {
			text = strings.Join(strings.Fields(strings.ReplaceAll(" "+text+" ", " "+phrase+" ", " ")), " ")
			found = true
		}
	}
	return text, found && len(answerTerms(text)) > 0
}

func (c *snapshot) answerCurrentLaw(question, text string) (documentaryAnswer, bool) {
	subject, ok := currentLawSubject(question, text)
	if !ok || c.contract.major("droit") != dataMajor {
		return documentaryAnswer{}, false
	}
	result := newDocumentaryAnswer("juridique")
	if err := c.answerLaw(&result, subject); err != nil || result.State != "documente" ||
		len(result.Results) == 0 || slices.ContainsFunc(result.Results, func(item answerItem) bool {
		return len(item.Sources) == 0
	}) {
		return documentaryAnswer{}, false
	}
	return result, true
}

// Require the stated and published values to be distinguishable in their sources.
func (c *snapshot) answerOfficialVerification(result *documentaryAnswer, question, text string, people []candidate) {
	if result.Intent != "proposition" && result.Intent != "source" ||
		result.State != "sans-resultat" || len(result.Results) != 0 || result.Absence != nil ||
		len(people) != 1 || c.contract.major("verifications") != dataMajor ||
		answerHas(text, "propose", "proposent", "proposition", "propositions", "programme", "programmes") {
		return
	}
	lookup := question
	explicit := answerHas(text, "chiffre officiel", "chiffres officiels", "statistique officielle", "statistiques officielles", "valeur officielle", "montant officiel")
	if !explicit {
		// When the initial route found nothing, a measured quantity can identify
		// a published claim independently of the words used to ask for its source.
		// A year or a bare number alone does not establish that claim.
		quantities := verificationNumbers(question)
		if len(quantities) == 0 {
			return
		}
		rows, err := c.answerRecords("verifications")
		if err != nil {
			return
		}
		matched := c.answerVerificationParaphrase(rows, question)
		if len(matched) != 1 {
			return
		}
		unit := strings.Join(lexicalTokens(matched[0].str("unit")), " ")
		if unit == "" || !answerHas(strings.Join(lexicalTokens(question), " "), unit) {
			return
		}
		values := verificationNumbers(matched[0].str("claimed") + " " + matched[0].str("observed"))
		if !slices.ContainsFunc(quantities, func(n string) bool { return slices.Contains(values, n) }) {
			return
		}
		lookup = matched[0].str("id")
	}
	fallback := newDocumentaryAnswer("verification")
	if err := c.answerVerification(&fallback, lookup); err != nil || fallback.State != "documente" || len(fallback.Results) != 1 {
		return
	}
	item := fallback.Results[0]
	author, _, _ := strings.Cut(item.Author, " · ")
	matched, _ := c.answerCandidates(normalize(author))
	if len(item.Sources) == 2 && len(matched) == 1 && matched[0].ID == people[0].ID &&
		slices.ContainsFunc(item.Facts, func(fact answerFact) bool { return fact.SourceID == item.ID+"-reference" }) {
		*result = fallback
	}
}

// When the law comes first, its subject is explicit and independent of the
// programme clause. Do not reuse the programme's candidate, date or sources.
func (c *snapshot) answerIndependentLawAndProgramme(clauses []string) (documentaryAnswer, bool, error) {
	if len(clauses) != 2 || c.contract.major("droit") != dataMajor {
		return documentaryAnswer{}, false, nil
	}
	law, programme := strings.TrimSpace(clauses[0]), strings.TrimSpace(clauses[1])
	lawPeople, lawText := c.answerCandidates(normalize(law))
	lawSubject, legal := currentLawSubject(law, lawText)
	if len(lawPeople) != 0 || !legal {
		return documentaryAnswer{}, false, nil
	}
	programmeText := normalize(programme)
	people, topic := c.answerCandidates(programmeText)
	if len(people) > 1 || !answerHas(topic, "propose", "proposent", "proposition", "propositions", "programme", "programmes") {
		return documentaryAnswer{}, false, nil
	}
	measure, exact := c.requestedMeasure(programme)
	if len(people) == 0 && !exact || len(people) == 1 && exact && measure.Candidate != people[0].ID {
		return documentaryAnswer{}, false, nil
	}
	// An explicitly routed vote, poll or other family keeps its normal handler.
	if answerIntent(programmeText, people, strings.ToUpper(answerBallot.FindString(programme))) != "proposition" {
		return documentaryAnswer{}, false, nil
	}
	lawAnswer := newDocumentaryAnswer("juridique")
	if err := c.answerLaw(&lawAnswer, lawSubject); err != nil {
		return documentaryAnswer{}, false, nil
	}
	programmeAnswer := newDocumentaryAnswer("proposition")
	if err := c.answerProposals(&programmeAnswer, programme, topic, people); err != nil {
		return documentaryAnswer{}, true, err
	}
	if len(lawAnswer.Results) == 0 && len(programmeAnswer.Results) == 0 {
		return documentaryAnswer{}, false, nil
	}
	result := newDocumentaryAnswer("dossier")
	result.Coverage.Limit = answerBundleItems
	if len(lawAnswer.Results) > 0 {
		result.Coverage.URL = lawAnswer.Coverage.URL
	} else {
		result.Coverage.URL = programmeAnswer.Coverage.URL
	}
	result.appendBundlePart(bundleClause{kind: "juridique"}, lawAnswer)
	result.appendBundlePart(bundleClause{kind: "proposition", people: people}, programmeAnswer)
	result.finishBundle()
	return result, true, nil
}
