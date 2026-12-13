package main

import (
	"net/url"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
)

// Replay publications in batches. A late release cannot be evidence for
// an earlier day. An expiring list alone cannot trigger a new event.
func (c *snapshot) analysisAlerts(d *explorerData, a radarArgs, summary explorerFields, params url.Values) ([]explorerFields, error) {
	params.Set("regle", a.Regle)
	if a.Depuis != "" {
		params.Set("depuis", a.Depuis)
	}
	summary["regle"] = a.Regle
	summary["depuis"] = a.Depuis
	gaps := map[string]*float64{}
	switch a.Regle {
	case "gap":
		var p radarPathDocument
		if readData(filepath.Join(c.root, "api", "radar", "parcours.json"), 4<<20, &p) != nil || p.Version != 1 || p.AsOf != d.AsOf || p.MethodVersion != d.MethodVersion || p.SourceCommit != d.SourceCommit || p.Paths == nil {
			return nil, invalidCorpus
		}
		for _, v := range p.Paths {
			r := d.rows[v.ID]
			_, seen := gaps[v.ID]
			if r == nil || r.Round != "premier" || seen || v.Gap != nil && (*v.Gap < 0 || *v.Gap > 100) {
				return nil, invalidCorpus
			}
			gaps[v.ID] = v.Gap
		}
		params.Set("threshold", strconv.FormatFloat(a.Seuil, 'f', -1, 64))
		summary["seuil"] = a.Seuil
	case "lead":
		params.Set("minimum", strconv.Itoa(a.Minimum))
		summary["minimum"] = a.Minimum
	case "claim":
		params.Set("frequency", a.Frequence)
		summary["frequence"] = a.Frequence
	}
	var rows []*explorerRow
	for i := range d.Rows {
		r := &d.Rows[i]
		if r.Published > d.AsOf {
			continue
		}
		ok := false
		switch a.Regle {
		case "lead":
			v := scoreGap(r, a)
			ok = r.Round == "premier" && v != nil && *v > 0
		case "duel":
			ok = r.Round == "second" && len(r.Results) == 2 && r.score(a.Candidat) != nil && r.score(a.Adversaire) != nil
		case "claim":
			ok = r.Round == "premier" && r.score(a.Candidat) != nil
		case "gap":
			gap, exists := gaps[r.ID]
			if r.Round == "premier" && !exists {
				return nil, invalidCorpus
			}
			ok = gap != nil && *gap < a.Seuil && r.End >= windowStart(r.Published, *a.Jours)
		}
		if ok {
			rows = append(rows, r)
		}
	}
	slices.SortFunc(rows, func(x, y *explorerRow) int {
		if x.Published == y.Published {
			return strings.Compare(x.ID, y.ID)
		}
		return strings.Compare(x.Published, y.Published)
	})
	result := []explorerFields{}
	add := func(day string, rs []*explorerRow) {
		if day < a.Depuis {
			return
		}
		evidence := proofRows(rs)
		for i, r := range rs {
			switch a.Regle {
			case "gap":
				evidence[i]["ecart"] = gaps[r.ID]
			case "lead":
				evidence[i]["ecart"] = scoreGap(r, a)
			case "claim":
				evidence[i]["dansLesDeux"] = r.score(a.Candidat).TopTwo
			}
		}
		result = append(result, explorerFields{"date": day, "preuves": evidence, "motif": a.Regle})
	}
	window := func(day string, source []*explorerRow) []*explorerRow {
		start := windowStart(day, *a.Jours)
		var rs []*explorerRow
		for _, r := range source {
			if r.End >= start && r.End <= day && r.Published <= day {
				rs = append(rs, r)
			}
		}
		return rs
	}
	verdict := func(rs []*explorerRow) string {
		counts := map[string]int{}
		for _, r := range rs {
			v := r.score(a.Candidat).TopTwo
			if v == nil {
				counts["indetermine"]++
			} else if *v {
				counts["oui"]++
			} else {
				counts["non"]++
			}
		}
		return map[string]string{"verifie": "verified", "contredit": "refuted", "indetermine": "unknown"}[pathVerdict(a.Frequence, counts)]
	}
	for i := 0; i < len(rows); {
		day := rows[i].Published
		j := i + 1
		for j < len(rows) && rows[j].Published == day {
			j++
		}
		switch a.Regle {
		case "gap":
			add(day, rows[i:j])
		case "duel":
			if i == 0 {
				add(day, rows[i:j])
			}
		case "claim":
			next := window(day, rows[:j])
			if verdict(window(day, rows[:i])) == "verified" && verdict(next) == "refuted" {
				add(day, next)
			}
		case "lead":
			_, prev := rowGroups(window(day, rows[:i]))
			keys, current := rowGroups(window(day, rows[:j]))
			for _, k := range keys {
				if studyCount(prev[k], true) < a.Minimum && studyCount(current[k], true) >= a.Minimum {
					add(day, current[k])
				}
			}
		}
		i = j
	}
	slices.Reverse(result)
	latest := window(d.AsOf, rows)
	status := "waiting"
	switch a.Regle {
	case "gap":
		if len(latest) > 0 {
			status = "active"
		}
	case "duel":
		if len(rows) > 0 {
			status = "recorded"
		}
	case "claim":
		status = verdict(latest)
	case "lead":
		_, current := rowGroups(latest)
		for _, rs := range current {
			if studyCount(rs, true) >= a.Minimum {
				status = "active"
				break
			}
		}
	}
	summary["etat"] = status
	return result, nil
}
