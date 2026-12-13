package main

import (
	"encoding/json"
	"slices"
	"strconv"
	"strings"
)

func canonicalRadarInstitute(name string) string {
	switch name {
	case "Ifop-Fiducial":
		return "Ifop"
	case "Élabe":
		return "Elabe"
	}
	return name
}

// Like the Web register, count only the in-window end of a historical pair.
// Coverage describes the whole register for the candidate, not a result page.
func (doc *readingDocument) coverage(d *explorerData, candidate string) map[string]int {
	active := make([]*explorerRow, 0, len(doc.Preuves))
	for _, p := range doc.Preuves {
		if r := d.rows[p.ID]; p.DansFenetre && (candidate == "" || r.score(candidate) != nil) {
			active = append(active, r)
		}
	}
	_, lists := rowGroups(active)
	counts := map[string]int{
		"observations": len(active), "enquetes": studyCount(active, false), "listes": len(lists),
		"uniques": 0, "unInstitut": 0, "rapprochements": 0, "partielles": 0, "pairesInternes": 0, "vagues": 0, "sansSerie": 0,
	}
	for _, rs := range lists {
		if studyCount(rs, false) == 1 {
			counts["uniques"]++
		}
		if !slices.ContainsFunc(rs, func(r *explorerRow) bool {
			return canonicalRadarInstitute(r.Institute) != canonicalRadarInstitute(rs[0].Institute)
		}) {
			counts["unInstitut"]++
		}
	}
	for _, pair := range doc.Comparaisons {
		if candidate != "" && !slices.Contains(pair.Candidats, candidate) {
			continue
		}
		switch pair.Mode {
		case "instituts":
			counts["rapprochements"]++
			if pair.Etat == "partielle" {
				counts["partielles"]++
			}
		case "vagues":
			counts["pairesInternes"]++
			if pair.Etat == "etablie" {
				counts["vagues"]++
			}
		case "sansSerie":
			counts["pairesInternes"]++
			counts["sansSerie"]++
		}
	}
	return counts
}

// Both readers use the question attached to the published poll. The register
// covers 30 days, whereas affirmation can reach back 90 days. A result page
// and its question can be in different documents, or on different pages.
func (c *snapshot) questionnairePages(d *explorerData, methods map[string]explorerFields) map[string]string {
	pages := make(map[string]string, len(methods))
	for _, poll := range c.Polls {
		id := poll.str("id")
		r := d.rows[id]
		if r == nil || r.Round != "premier" {
			continue
		}
		var q struct {
			Status, SourceID, Wording, Base string
			Page                            int
		}
		m := methods[id]
		if pages[id] != "" || r.Survey == "" || poll.str("surveyId") != r.Survey ||
			json.Unmarshal(poll["question"], &q) != nil || q.Status != "verifiee" || q.Page < 1 ||
			q.SourceID == "" || q.Wording == "" || q.Wording != m["wording"] || q.Base == "" || q.Base != m["base"] {
			return nil
		}
		document, _, _ := strings.Cut(c.bySource[q.SourceID].URL, "#")
		if !explorerSource(document) ||
			!(q.SourceID == poll.str("noticeSource") && strings.HasPrefix(r.Notice, document+"#page=") ||
				q.SourceID == poll.str("resultSource") && strings.HasPrefix(r.Source, document+"#page=")) {
			return nil
		}
		pages[id] = document + "#page=" + strconv.Itoa(q.Page)
	}
	return pages
}

func readingCitation(r *explorerRow, question string) explorerFields {
	return explorerFields{
		"id": r.ID, "enquete": r.Survey, "institut": r.Institute, "fin": r.End,
		"source": r.Source, "questionnaire": question,
	}
}

// Match the qualification map. A known positive and a known negative
// establish variability even if another observation remains undecidable.
type readingGroups map[string]struct{ yes, no, unknown bool }

func (g readingGroups) add(key, state string) {
	v := g[key]
	switch state {
	case "oui":
		v.yes = true
	case "non":
		v.no = true
	default:
		v.unknown = true
	}
	g[key] = v
}

func (g readingGroups) counts() map[string]int {
	out := map[string]int{"total": len(g), "toujours": 0, "jamais": 0, "variable": 0, "indetermine": 0}
	for _, v := range g {
		switch {
		case v.yes && v.no:
			out["variable"]++
		case v.unknown:
			out["indetermine"]++
		case v.yes:
			out["toujours"]++
		default:
			out["jamais"]++
		}
	}
	return out
}

// Witnesses refer to the unquantified predicate (top two or strictly ahead).
// A negative observation is not a refutation of an existential statement.
func (d *explorerData) assertionEvidence(rows []*explorerRow, a radarArgs, doc *analysisDocument, bounds explorerFields) (explorerFields, []explorerFields) {
	surveys, lists := readingGroups{}, readingGroups{}
	witness := explorerFields{"oui": nil, "non": nil, "indetermine": nil}
	cited := make([]explorerFields, 0, 5)
	low, _ := bounds["minimum"].(explorerFields)
	high, _ := bounds["maximum"].(explorerFields)
	for _, r := range rows {
		state := assertionState(r, a)
		surveys.add(r.Survey, state)
		lists.add(rosterID(r), state)
		first := witness[state] == nil
		if first {
			witness[state] = r.ID
		}
		if !first && low["id"] != r.ID && high["id"] != r.ID {
			continue
		}
		var question string
		if doc != nil {
			question = doc.questionnaires[r.ID]
		}
		p := readingCitation(r, question)
		score := r.score(a.Candidat)
		p["etat"], p["score"] = state, score
		if a.Adversaire != "" {
			p["adversaire"], p["ecart"] = r.score(a.Adversaire), scoreGap(r, a)
		} else if state == "indetermine" && score.Value != nil && score.Rank != nil && *score.Rank <= 2 {
			// A tied rank and a confirmed seat are different statements.
			ties := map[string]string{}
			for _, other := range r.Results {
				if other.ID != score.ID && other.Value != nil && *score.Value == *other.Value {
					ties[other.ID] = d.names[other.ID]
				}
			}
			if len(ties) > 2-*score.Rank {
				p["exAequo"] = ties
				p["motif"] = "Égalité à la limite des deux premières places."
			}
		}
		cited = append(cited, p)
	}
	witness["parEnquete"], witness["parListe"] = surveys.counts(), lists.counts()
	witness["listesDistinctes"] = len(lists)
	return witness, cited
}
