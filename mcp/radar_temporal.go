package main

import "time"

// Use the same selection and strict score rules as a single affirmation.
// A publication can enter and expire between two identical endpoint verdicts.
func (d explorerData) compareAssertions(a radarArgs, doc *analysisDocument) (explorerFields, error) {
	end := d.AsOf
	start, err := time.Parse(time.DateOnly, a.Depuis)
	if err != nil || a.Depuis >= end || a.Depuis < windowStart(end, 91) || a.Jours == nil {
		return nil, errFilter
	}
	out := explorerFields{"reconstitution": true, "premierChangement": nil}
	var first, prev map[string]*explorerRow
	prevVerdict := ""
	for day := start; day.Format(time.DateOnly) <= end; day = day.AddDate(0, 0, 1) {
		d.AsOf = day.Format(time.DateOnly)
		rows, uncertain := d.assertionRows(a)
		current := make(map[string]*explorerRow, len(rows))
		counts := map[string]int{}
		ties := 0
		for _, p := range rows {
			if doc == nil || doc.questionnaires[p.ID] == "" {
				return nil, invalidCorpus
			}
			current[p.ID] = p
			counts[assertionState(p, a)]++
			if a.Adversaire != "" {
				if gap := scoreGap(p, a); gap != nil && *gap == 0 {
					ties++
				}
			}
		}
		verdict := assertionVerdict(a.Frequence, counts)
		if first == nil || d.AsOf == end {
			values := explorerFields{"arret": d.AsOf, "debut": windowStart(d.AsOf, *a.Jours), "verdict": verdict, "listes": len(rows), "enquetes": studyCount(rows, false), "oui": counts["oui"], "non": counts["non"], "indetermines": counts["indetermine"]}
			if a.Adversaire != "" {
				values["egalites"], values["inverses"] = ties, counts["non"]-ties
			}
			if a.Pivot != "" {
				values["presenceIncertaineExclue"] = uncertain
			}
			if first == nil {
				out["initial"] = values
				first = current
			} else {
				out["final"] = values
				entered, expired := 0, 0
				for id := range first {
					if current[id] == nil {
						expired++
					}
				}
				for id := range current {
					if first[id] == nil {
						entered++
					}
				}
				out["publications"], out["sortiesDePeriode"] = entered, expired
			}
		}
		if prev != nil && verdict != prevVerdict && out["premierChangement"] == nil {
			added, removed := []*explorerRow{}, []*explorerRow{}
			for _, p := range rows {
				if prev[p.ID] == nil {
					added = append(added, p)
				}
			}
			// Traverse the same sorted slice for deterministic examples on tied days.
			for _, p := range d.Rows {
				if prev[p.ID] != nil && current[p.ID] == nil {
					removed = append(removed, prev[p.ID])
				}
			}
			change := explorerFields{"date": d.AsOf, "avant": prevVerdict, "apres": verdict, "publications": len(added), "sortiesDePeriode": len(removed)}
			for key, items := range map[string][]*explorerRow{"publication": added, "sortie": removed} {
				if len(items) == 0 {
					continue
				}
				pick := items[0]
				for _, p := range items {
					state := assertionState(p, a)
					if a.Frequence == "toujours" && state == "non" || (a.Frequence == "parfois" || a.Frequence == "jamais") && state == "oui" {
						pick = p
						break
					}
				}
				piece := readingCitation(pick, doc.questionnaires[pick.ID])
				piece["publication"], piece["etat"] = pick.Published, assertionState(pick, a)
				piece["score"] = pick.score(a.Candidat)
				if a.Adversaire != "" {
					piece["adversaire"] = pick.score(a.Adversaire)
					piece["ecart"] = scoreGap(pick, a)
				}
				change[key] = piece
			}
			out["premierChangement"] = change
		}
		prev, prevVerdict = current, verdict
	}
	return out, nil
}
