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
		"cout", "couts", "coute", "couterait", "combien", "montant", "montants", "bareme", "baremes", "euro", "euros",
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

func qualitativeFundingSubject(topic string) string {
	pattern := " " + topic + " "
	subject := qualitativeFundingQuestion.Replace(pattern)
	if subject == pattern {
		return ""
	}
	return strings.TrimSpace(subject)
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

// Keep both parts of the question. A reform followed by a funding clause in
// the same sourced title can document a mechanism without a chiffrage.
func (c *snapshot) answerFundingAfterReform(result *documentaryAnswer, person candidate, topic string) {
	recipient, reform, ok := strings.Cut(" "+topic, " apres ")
	reform = strings.Join(lexicalTerms(reform), " ")
	if !ok || reform == "" {
		return
	}
	recipient = strings.Join(lexicalTerms(recipient), " ")
	var selected answerItem
	var hasAmount bool
	for _, index := range c.searchIndex.candidates[person.ID] {
		m := c.Measures[index]
		if !programmeAuthorMatches(m, person, "personnel") {
			continue
		}
		title := normalize(m.Title)
		action, recipientTitle, found := strings.Cut(title, " et financer ")
		if !found || strings.Join(lexicalTerms(action), " ") != reform {
			continue
		}
		funded := strings.Join(lexicalTerms(recipientTitle), " ")
		if m.Theme == "education" && answerHas(action, "carte scolaire", "sectorisation scolaire") &&
			answerHas(funded, "etablissement", "etablissements") {
			// Here the reform already identifies school-sector assignment.
			switch recipient {
			case "ecole", "ecoles", "etablissement scolaire", "etablissements scolaires":
				funded = recipient
			}
		}
		if recipient != "" && recipient != funded {
			continue
		}
		item := c.measureAnswer(m)
		documented := false
		for _, source := range item.Sources {
			if source.Passage != "" {
				documented = true
				break
			}
		}
		if !documented {
			continue
		}
		if selected.ID != "" {
			// More than one documented measure still requires clarification.
			return
		}
		selected = item
		hasAmount = len(m.Amounts) != 0 || m.Financing != nil
	}
	if selected.ID != "" {
		result.Results = append(result.Results, selected)
		explanation := "La fiche cite le passage qui relie le financement à la réforme."
		if !hasAmount {
			explanation += " Le barème et le montant restent à documenter dans la fiche."
		}
		result.finish(1, explanation)
	}
}
