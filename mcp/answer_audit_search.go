package main

import (
	"regexp"
	"slices"
	"strings"
)

func asksVerificationParaphrase(text string) bool {
	if answerHas(text, "est il exact", "est elle exacte", "est ce exact", "source confirme", "source corrobore", "source permet de verifier") {
		return true
	}
	metric := answerHas(text, "chiffre", "montant", "valeur", "taux", "solde", "twh")
	return metric && (answerHas(text, "designe", "designent", "correspond", "correspondent", "que mesure", "que recouvre") ||
		verificationNumber.MatchString(text) && answerHas(text, "quel est le sens", "que veut dire", "que signifie"))
}

var verificationNumber = regexp.MustCompile(`[-−]?[0-9]+(?:[.,][0-9]+)?`)
var verificationDecimal = strings.NewReplacer(",", ".", "−", "-")

func verificationNumbers(text string) []string {
	numbers := verificationNumber.FindAllString(text, -1)
	for i, number := range numbers {
		number = verificationDecimal.Replace(number)
		if strings.Contains(number, ".") {
			number = strings.TrimSuffix(strings.TrimRight(number, "0"), ".")
		}
		numbers[i] = number
	}
	return numbers
}

func verificationTopic(text string) map[string]bool {
	terms := answerTerms(normalize(text))
	return tokenSet(slices.DeleteFunc(terms, func(word string) bool {
		return answerHas("france francaise francais", word) || verificationNumber.MatchString(word)
	}))
}

func verificationKeywords(text string) map[string]bool {
	keys := map[string]bool{}
	for word := range verificationTopic(text) {
		switch word {
		case "exporte", "exportee", "exportes", "exportait", "exporter", "exports", "exportation", "exportations", "exportateur":
			word = "exportation"
		case "electrique", "electriques", "electricite":
			word = "electricite"
		default:
			if len(word) > 4 {
				word = strings.TrimSuffix(word, "s")
			}
		}
		keys[word] = true
	}
	return keys
}

func (c *snapshot) answerVerificationParaphrase(rows []record, question string) []record {
	people, _ := c.answerCandidates(normalize(question))
	queryTerms := verificationKeywords(question)
	queryNumbers := verificationNumbers(question)
	query := strings.Join(lexicalTokens(question), " ")
	units := map[string]bool{}
	for _, row := range rows {
		units[strings.Join(lexicalTokens(row.str("unit")), " ")] = true
	}
	hasUnit := false
	for unit := range units {
		hasUnit = hasUnit || answerHas(query, unit)
	}
	// A bare value and unit can identify a published check. Any additional
	// subject still has to match, so an unrelated claim cannot inherit it.
	valueOnly := hasUnit && len(queryNumbers) != 0
	for term := range queryTerms {
		if !units[term] && !answerHas("quoi verifier verifie verification chiffre valeur nombre correspond mesure designe represente exact exacte", term) {
			valueOnly = false
		}
	}
	best := 0
	var selected []record
	for _, row := range rows {
		if candidate := row.str("candidate"); len(people) == 1 && candidate != "" && candidate != people[0].ID {
			continue
		}
		values := verificationNumbers(row.str("claimed") + " " + row.str("observed"))
		numbers := append(verificationNumbers(row.str("title")+" "+row.str("period")), values...)
		if slices.ContainsFunc(queryNumbers, func(number string) bool { return !slices.Contains(numbers, number) }) ||
			hasUnit && !answerHas(query, strings.Join(lexicalTokens(row.str("unit")), " ")) {
			continue
		}
		matches := 0
		for keyword := range verificationKeywords(row.str("title")) {
			if queryTerms[keyword] {
				matches++
			}
		}
		hasValue := slices.ContainsFunc(values, func(value string) bool { return slices.Contains(queryNumbers, value) })
		if matches == 0 && !(valueOnly && hasValue) || matches == 1 && !hasValue {
			continue
		}
		score := 1 + matches*2
		if candidate := row.str("candidate"); len(people) == 1 && candidate == people[0].ID {
			score++
		}
		if score > best {
			best, selected = score, nil
		}
		if score == best {
			selected = append(selected, row)
		}
	}
	return selected
}

// The comparison corpus separates the right to use encryption and the
// circumstances in which authorities request decryption.
func comparisonEncryptionSubject(topic string, questions map[string]record) []record {
	if !answerHas(topic, "chiffrement", "dechiffrement", "cryptographie", "cryptologie",
		"communications chiffrees", "communication chiffree", "messages chiffres", "message chiffre") {
		return nil
	}
	use := questions[answerQuestionKey("numerique-outils-chiffres")]
	access := questions[answerQuestionKey("numerique-acces-communications")]
	if use == nil || access == nil {
		return nil
	}
	asksUse := answerHas(topic, "droit au chiffrement", "utiliser le chiffrement", "droit d utiliser", "chiffrer ses communications")
	asksAccess := answerHas(topic, "dechiffrement", "requisition", "requisitions", "renseignement",
		"acces aux communications", "acces aux messages", "acces a la communication")
	if asksUse && asksAccess {
		return []record{use, access}
	}
	if asksAccess {
		return []record{access}
	}
	return []record{use}
}
