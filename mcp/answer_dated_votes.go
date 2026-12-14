package main

import "strings"

var voteRequestNoise = wordSet("aussi abstenus abstenues abstention abstentions combien donnez deputes est elle etait eu ete " +
	"exprimes face favorable favorables defavorable defavorables issue lors nombre obtenu obtenue passe passee portees rapporte resultat " +
	"se sont suffrages texte total voix votants etaient soutenu relatif relative")

var nominalRequestNoise = wordSet("an assemblee abstenu abstenue contre delegation donne donnez eu " +
	"favorable defavorable ils elle elles lors nominatif nominatifs nominal personnel position pour releve scrutin seance vote")

var voteTopicForms = strings.NewReplacer(
	" compromis ", " commission mixte paritaire ", " relatif ", " ", " relative ", " ",
	" vote sur l ensemble ", " ensemble ",
	" vote dans son ensemble ", " ensemble ",
	" protection des mineurs ", " proteger les mineurs ",
	" actualisation ", " actualisant ",
	" creer ", " creant ",
	" caledonien ", " caledonie ",
	" ehpad ", " etablissements d hebergement pour personnes agees dependantes ",
	" programmation des moyens ", " programmation ",
	" mode jetable ", " industrie textile ",
	" combien d oppositions ", " combien de voix contre ",
)

func asksDatedVoteTotals(topic string) bool {
	if !answerLongDate.MatchString(topic) && !answerISOWords.MatchString(topic) && !answerVoteDayMonth.MatchString(topic) {
		return false
	}
	return answerHas(topic, "voix pour", "voix contre", "votes pour", "votes contre", "voix favorables", "voix defavorables", "nombre de voix", "voix se sont portees", "suffrages exprimes", "se sont abstenus", "se sont abstenues", "votants", "abstentions", "ont vote pour", "ont vote contre") &&
		answerHas(topic, "vote", "votes", "scrutin", "assemblee nationale", "assemblee", "senat", "parlement europeen")
}

func datedVoteSubject(topic string) (terms []string, wholeBill bool) {
	text := voteTopicForms.Replace(numberedVoteTopic.Replace(" " + topic + " "))
	wholeBill = answerHas(text, "ensemble", "projet de loi", "proposition de loi", "sur le texte", "sur la ratification", "commission mixte paritaire") &&
		!answerHas(text, "motion", "amendement", "amendements", "article")
	for _, term := range answerTerms(text) {
		if !voteRequestNoise[term] && !answerHas("assemblee adopte adoptee rejete rejetee votants voix contre ete", term) {
			terms = append(terms, term)
		}
	}
	return terms, wholeBill
}

// A subamendment cites its parent, often with both numbers and authors.
// Only the first amendment in the ballot title is actually being voted on.
func amendmentSubjectMatches(topic, title string) bool {
	if !answerHas(topic, "amendement") {
		return true
	}
	sub := answerHas(topic, "sous amendement")
	if sub != answerHas(title, "sous amendement") {
		return false
	}
	requested := answerEuropeanAmendment.FindStringSubmatch(topic)
	if requested == nil {
		return true
	}
	actual := answerEuropeanAmendment.FindStringSubmatch(title)
	return actual != nil && actual[1] == requested[1]
}

func matchesDatedVote(row *actRow, terms []string, wholeBill bool) bool {
	if wholeBill && !strings.HasPrefix(row.text, "l ensemble ") {
		return false
	}
	words := indexedTerms(row.text)
	for _, term := range terms {
		if !programmePassageTerm(words, term) {
			return false
		}
	}
	return len(terms) >= 2
}

func datedNominalSubject(topic string) ([]string, bool) {
	terms, _ := datedVoteSubject(topic)
	filtered := terms[:0]
	for _, term := range terms {
		if !nominalRequestNoise[term] {
			filtered = append(filtered, term)
		}
	}
	return filtered, answerHas(topic, "ensemble", "texte entier")
}
