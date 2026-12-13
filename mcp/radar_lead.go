package main

import (
	"maps"
	"slices"
	"strconv"
	"strings"
)

// The signed catalogue supplies reviewed strata, never user parameters.
// Hold on to co-dated observations until discrepancies can be checked.
func currentLead(d *explorerData, a radarArgs, methods map[string]explorerFields) explorerFields {
	type stratum struct {
		roster, scope, basis string
		waves                map[string][]*explorerRow
	}
	groups := map[string]*stratum{}
	missing := []string{}
	start := windowStart(d.AsOf, *a.Jours)
	for i := range d.Rows {
		r := &d.Rows[i]
		if r.Round != "premier" || r.Published > d.AsOf || r.End < start || r.End > d.AsOf || r.score(a.Candidat) == nil || r.score(a.Adversaire) == nil {
			continue
		}
		m := methods[r.ID]
		scope, _ := m["leadScope"].(string)
		basis, _ := m["leadBasis"].(string)
		if scope == "" || basis == "" {
			missing = append(missing, r.ID)
			continue
		}
		roster := rosterID(r)
		key := roster + ":" + scope + ":" + basis
		if groups[key] == nil {
			groups[key] = &stratum{roster, scope, basis, map[string][]*explorerRow{}}
		}
		waves := groups[key].waves
		id := r.Institute
		switch id {
		case "Ifop-Fiducial":
			id = "Ifop"
		case "Élabe":
			id = "Elabe"
		}
		prev := waves[id]
		if len(prev) == 0 || r.End > prev[0].End {
			waves[id] = []*explorerRow{r}
		} else if r.End == prev[0].End {
			waves[id] = append(prev, r)
		}
	}
	slices.Sort(missing)
	out := []explorerFields{}
	for _, key := range slices.Sorted(maps.Keys(groups)) {
		g := groups[key]
		counts := map[string]int{"favorables": 0, "contraires": 0, "egalites": 0, "indetermines": 0}
		institutes := []explorerFields{}
		for _, id := range slices.Sorted(maps.Keys(g.waves)) {
			latest := g.waves[id]
			slices.SortFunc(latest, func(x, y *explorerRow) int { return strings.Compare(x.ID, y.ID) })
			scores := map[string]bool{}
			proofs := []explorerFields{}
			var n *float64
			for _, r := range latest {
				x, y := r.score(a.Candidat), r.score(a.Adversaire)
				n = scoreGap(r, a)
				if n == nil || x.Below != nil || y.Below != nil {
					n = nil
					scores["?"] = true
				} else {
					scores[strconv.FormatFloat(*x.Value, 'f', -1, 64)+"/"+strconv.FormatFloat(*y.Value, 'f', -1, 64)] = true
				}
				proofs = append(proofs, explorerFields{"id": r.ID, "fin": r.End, "publication": r.Published, "source": r.Source, "ecart": n})
			}
			conflict := len(scores) > 1
			sense := "indetermines"
			if !conflict && n != nil {
				switch {
				case *n > 0:
					sense = "favorables"
				case *n < 0:
					sense = "contraires"
				default:
					sense = "egalites"
				}
			}
			counts[sense]++
			institutes = append(institutes, explorerFields{"institut": id, "sens": sense, "conflit": conflict, "preuves": proofs})
		}
		total := len(institutes)
		state := "mixte"
		switch {
		case total < a.Minimum:
			state = "insuffisant"
		case counts["favorables"] == total:
			state = "convergence"
		case counts["contraires"] == total:
			state = "contraire"
		case counts["egalites"] == total:
			state = "egalite"
		case counts["indetermines"] == total:
			state = "indetermine"
		}
		group := explorerFields{"liste": g.roster, "perimetre": g.scope, "critere": g.basis, "etat": state, "total": total, "instituts": institutes}
		for label, value := range counts {
			group[label] = value
		}
		out = append(out, group)
	}
	state := "insuffisant"
	if len(out) == 1 {
		state = out[0]["etat"].(string)
	} else if len(out) > 1 {
		state = "separes"
	}
	result := explorerFields{"methode": "convergence-v2", "arret": d.AsOf, "debut": start, "minimum": a.Minimum, "a": a.Candidat, "b": a.Adversaire, "etat": state, "groupes": out, "horsPerimetre": missing}
	if a.Format == "court" {
		// Count scopes, never institutes or votes across scopes. Keep one
		// complete example per state with its own latest waves and sources.
		counts := map[string]int{}
		samples := []explorerFields{}
		for _, group := range out {
			label := group["etat"].(string)
			if counts[label] == 0 {
				samples = append(samples, group)
			}
			counts[label]++
		}
		delete(result, "groupes")
		result["perimetresParEtat"] = counts
		result["exemples"] = samples
		result["totalPerimetres"] = len(out)
	}
	return result
}
