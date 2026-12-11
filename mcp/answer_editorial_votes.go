package main

import (
	"encoding/json"
	"fmt"
	"maps"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"
)

func assemblyBallotIdentity(id string) []string {
	if canonical := ballotPattern.FindStringSubmatch(id); canonical != nil {
		return canonical
	}
	return editorialBallotID.FindStringSubmatch(id)
}

func isCensureMotion(act *actRow) bool {
	return act.Institution == "assemblee" && answerHas(normalize(act.Titre), "motion de censure")
}

var censureRequestNoise = wordSet("deux obtenues obtenus requis requises seuil")

func asksDatedCensureResult(text string) bool {
	return answerHas(text, "motion de censure", "motions de censure") &&
		answerHas(text, "voix", "suffrages", "seuil", "majorite", "resultat", "resultats") &&
		(answerLongDate.MatchString(text) || answerISOWords.MatchString(text) || answerVoteDayMonth.MatchString(text))
}

func asksRollCallTally(text string) bool {
	return answerHas(text, "assemblee", "deputes", "senat", "senateurs", "vote senatorial", "scrutin", "du vote", "au vote", "mis aux voix") &&
		answerHas(text, "decompte", "decomptes", "abstentions", "se sont abstenus", "se sont abstenues",
			"combien de voix", "nombre de voix", "voix pour", "voix contre", "voix favorables", "voix defavorables",
			"suffrages favorables", "suffrages defavorables", "suffrages exprimes", "votes pour", "votes contre")
}

func normalizeRollCallSubjects(subjects [][]string) bool {
	if len(subjects) < 2 || len(subjects) > 4 {
		return false
	}
	for _, alternatives := range subjects {
		if len(alternatives) == 0 || len(alternatives) > 8 {
			return false
		}
		for i, phrase := range alternatives {
			normalized := normalize(phrase)
			if len(normalized) < 2 || utf8.RuneCountInString(phrase) > 80 {
				return false
			}
			alternatives[i] = normalized
		}
	}
	return true
}

var rollCallMonth = regexp.MustCompile(`\b(` + strings.Join(answerMonths, "|") + `) ([12][0-9]{3})\b`)

func matchingEditorialBallots(index *actIndex, scope dataArgs, text, dayMonth string) []*actRow {
	if scope.Institution == "" {
		switch {
		case answerHas(text, "senat", "senateurs", "vote senatorial"):
			scope.Institution = "senat"
		case answerHas(text, "assemblee", "deputes"):
			scope.Institution = "assemblee"
		}
	}
	month := ""
	if scope.Debut == "" {
		if match := rollCallMonth.FindStringSubmatch(text); match != nil {
			month = fmt.Sprintf("%s-%02d", match[2], slices.Index(answerMonths, match[1])+1)
		}
	}
	var selected []*actRow
	for i := range index.Actes {
		row := &index.Actes[i]
		if len(row.AnswerSubjects) == 0 || !matchAct(row, scope, nil) ||
			!strings.HasPrefix(row.Date, month) || !strings.HasSuffix(row.Date, dayMonth) {
			continue
		}
		// Different readings can concern the same text.
		if answerHas(text, "premiere lecture") && answerHas(row.text, "deuxieme lecture", "seconde lecture") ||
			answerHas(text, "deuxieme lecture", "seconde lecture") && answerHas(row.text, "premiere lecture") {
			continue
		}
		if slices.ContainsFunc(row.AnswerSubjects, func(alternatives []string) bool {
			return !answerHas(text, alternatives...)
		}) {
			continue
		}
		selected = append(selected, row)
	}
	return selected
}

// Editorial and historical roll calls share the parliamentary search index.
// Recent editorial votes carry their official totals in the dossier export.
func (c *snapshot) editorialRollSummary(act *actRow) (answerVoteSummary, error) {
	out := answerVoteSummary{sourceID: act.ID}
	d, err := c.dossiers()
	if err != nil {
		return out, err
	}
	for _, vote := range d.Votes {
		if vote.str("ballotId") != act.ID {
			continue
		}
		var source struct{ URL string }
		var tally map[string]*int
		if vote.str("date") != act.Date || vote.str("chamber") != act.Institution ||
			json.Unmarshal(vote["source"], &source) != nil || source.URL != act.Source ||
			json.Unmarshal(vote["tally"], &tally) != nil || tally == nil {
			return out, invalidCorpus
		}
		var decision string
		switch vote.str("decision") {
		case "adopte":
			decision = "adopté"
		case "rejete":
			decision = "rejeté"
		default:
			return out, invalidCorpus
		}
		counts := map[string]*int{
			"votants": tally["voters"], "exprimes": tally["expressed"], "majorite": tally["majority"],
			"pour": tally["for"], "contre": tally["against"], "abstention": tally["abstained"],
		}
		if out.counts != nil && (out.decision != decision || !maps.EqualFunc(out.counts, counts, equalVoteCount)) {
			return out, invalidCorpus
		}
		out.counts, out.decision = counts, decision
	}
	return out, nil
}

func equalVoteCount(a, b *int) bool {
	return a == nil && b == nil || a != nil && b != nil && *a == *b
}
