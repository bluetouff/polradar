package main

import (
	"encoding/json"
	"maps"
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
