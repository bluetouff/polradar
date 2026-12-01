package main

import (
	"regexp"
	"strings"
)

var plannedVoteQuestion = regexp.MustCompile(`\b(?:veut|prevoit|souhaite|compte|envisage|entend) (?:t )?(?:il|elle)\b`)

func plannedVoteKeyword(question, text, ballot string) string {
	if ballot != "" || len(answerDates(question)) > 0 || answerVoteDayMonth.MatchString(text) ||
		answerHas(text, "scrutin", "scrutins", "vote nominatif", "a vote", "ont vote", "a t il vote", "a t elle vote",
			"avait vote", "deja vote", "vote passe", "dernier vote", "vote enregistre", "issue du vote") ||
		!plannedVoteQuestion.MatchString(text) {
		return ""
	}
	if answerHas(text, "referendum") {
		return "referendum"
	}
	if answerHas(text, "vote") {
		return "vote"
	}
	return ""
}

func asksFundingAmount(text string) bool {
	return asksSavingsHorizon(text) || answerHas(text, "chiffrage", "chiffrages", "chiffre", "chiffree",
		"cout", "couts", "coute", "couterait", "combien", "montant", "montants", "euro", "euros",
		"million", "millions", "milliard", "milliards", "horizon", "solde", "economies", "contre budget")
}

// Those phrases identify the kind of answer requested, rather than describing
// the measure. Preserve all remaining terms for the normal lexical lookup.
var qualitativeFundingQuestion = strings.NewReplacer(
	" comment serait organise le financement ", " ",
	" comment serait assure le financement ", " ",
	" comment sera organise le financement ", " ",
	" comment sera assure le financement ", " ",
	" comment le financement serait il organise ", " ",
	" quel mecanisme de financement ", " ",
	" quel mode de financement est prevu ", " ",
	" quel mode de financement ", " ",
)

func qualitativeFundingWords(topic string) string {
	pattern := " " + topic + " "
	subject := qualitativeFundingQuestion.Replace(pattern)
	if subject == pattern {
		return ""
	}
	return programmeWords(strings.TrimSpace(subject))
}

func (c *snapshot) answerCandidateCommitment(result *documentaryAnswer, person candidate, topic, term string) error {
	query := topic + " " + term
	if topic == "" || len([]rune(query)) > maxSearchQueryLength {
		result.describe("ambigu", "sujet_a_preciser", "Indiquez le sujet précis de la proposition que vous souhaitez examiner.")
		return nil
	}
	result.Coverage.Scope = "Fiches de campagne, de parti et d’orientation du dossier " + person.Name
	return c.answerMatchedProposals(result, searchArgs{Query: query, Candidate: person.ID, Limit: answerLimit})
}
