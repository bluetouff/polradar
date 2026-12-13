package main

import (
	"fmt"
	"net/url"
	"slices"
	"time"
)

// TopTwo, including null at the boundary, is the published classification.
// A shared test is the same observation on both dates, never a repeated wave.
type variationCount struct {
	Total   int    `json:"total"`
	Surveys int    `json:"enquetes"`
	Yes     int    `json:"oui"`
	No      int    `json:"non"`
	Unknown int    `json:"indetermine"`
	State   string `json:"etat"`
}

func (v variationCount) describe() string {
	if v.Total == 0 {
		return "aucun test"
	}
	unit := "tests"
	if v.Yes < 2 {
		unit = "test"
	}
	text := fmt.Sprintf("%d %s sur %d", v.Yes, unit, v.Total)
	if v.Unknown > 0 {
		text += fmt.Sprintf(" (%d sans classement certain)", v.Unknown)
	}
	return text
}

func variationCounts(rows []*explorerRow, id string) variationCount {
	c := variationCount{Total: len(rows), Surveys: studyCount(rows, false), State: topTwoState(rows, id)}
	for _, r := range rows {
		switch t := r.score(id).TopTwo; {
		case t == nil:
			c.Unknown++
		case *t:
			c.Yes++
		default:
			c.No++
		}
	}
	return c
}

// All dates are civil days. Do not mix in any survey published after the
// selected cut-off, even when that later survey is present in this edition.
func variationCalendar(rows []*explorerRow, id string) []explorerFields {
	dates, exits := []string{}, map[string][]*explorerRow{}
	for _, r := range rows {
		day, _ := time.Parse(time.DateOnly, r.End)
		expiry := day.AddDate(0, 0, 30).Format(time.DateOnly)
		if exits[expiry] == nil {
			dates = append(dates, expiry)
		}
		exits[expiry] = append(exits[expiry], r)
	}
	slices.Sort(dates)
	events := []explorerFields{}
	previous := topTwoState(rows, id)
	for i, date := range dates {
		remaining := []*explorerRow{}
		for _, later := range dates[i+1:] {
			remaining = append(remaining, exits[later]...)
		}
		after := variationCounts(remaining, id)
		events = append(events, explorerFields{"date": date, "sortis": variationCounts(exits[date], id), "apres": after, "changementEtat": after.State != previous})
		previous = after.State
	}
	return events
}

func (c *snapshot) variationSummary(d *explorerData, a radarArgs) (any, bool, error) {
	analysis, err := c.analysisData(d)
	if err != nil {
		return nil, false, err
	}
	if a.Date == "" {
		a.Date = d.AsOf
	}
	if a.Depuis == "" {
		first := a.Date
		for _, r := range d.Rows {
			if r.Round == "premier" {
				first = min(first, r.Published)
			}
		}
		a.Depuis = max(first, windowStart(a.Date, 8))
	}
	from, to := windowStart(a.Depuis, 30), windowStart(a.Date, 30)
	var before, after []*explorerRow
	groups := map[string][]*explorerRow{}
	for i := range d.Rows {
		r := &d.Rows[i]
		if r.Round != "premier" || r.Published > a.Date || r.score(a.Candidat) == nil {
			continue
		}
		left := r.Published <= a.Depuis && r.End >= from
		right := r.End >= to
		if left {
			before = append(before, r)
		}
		if right {
			after = append(after, r)
		}
		var key string
		switch {
		case left && right:
			key = "conserves"
		case left:
			key = "sortis"
		case right:
			key = "entrants"
		case r.Published <= a.Depuis:
			continue
		case r.End < windowStart(r.Published, 30):
			key = "horsFenetre"
		default:
			key = "passagers"
		}
		if analysis.questionnaires[r.ID] == "" {
			return nil, false, invalidCorpus
		}
		groups[key] = append(groups[key], r)
	}
	cause, why := "inchange", "Les mêmes tests sont retenus aux deux dates."
	switch {
	case len(groups["entrants"]) > 0 && len(groups["sortis"]) > 0:
		cause, why = "mixte", "De nouveaux tests entrent dans la période et d’autres en sortent."
	case len(groups["entrants"]) > 0:
		cause, why = "publications", "Seuls de nouveaux tests s’ajoutent aux tests retenus."
	case len(groups["sortis"]) > 0:
		cause, why = "sorties", "Seules les sorties de la période expliquent la différence entre les deux relevés."
	case len(after) == 0:
		why = "Aucun test retenu aux deux dates."
	}
	if len(groups["passagers"]) > 0 {
		why += " Entre ces deux dates, certains tests sont entrés puis sortis de la période."
	}
	left, right := variationCounts(before, a.Candidat), variationCounts(after, a.Candidat)
	if (right.Yes-left.Yes)*(right.Yes*left.Total-left.Yes*right.Total) < 0 {
		why += " Le nombre de tests qui placent cette candidature parmi les deux premiers et leur part dans le total évoluent en sens opposés."
	}
	conclusion := fmt.Sprintf("Pour %s, une place parmi les deux premiers dans %s au %s, puis %s au %s. %s", d.names[a.Candidat], left.describe(), a.Depuis, right.describe(), a.Date, why)
	if left.Total == 0 || right.Total == 0 {
		conclusion = fmt.Sprintf("Tests plaçant %s parmi les deux premiers. Au %s, %s. Au %s, %s. %s", d.names[a.Candidat], a.Depuis, left.describe(), a.Date, right.describe(), why)
	}
	summary := explorerFields{"vue": "variations", "candidat": a.Candidat, "depuis": a.Depuis, "date": a.Date, "jours": 30,
		"editionCourante": d.AsOf, "reconstitution": true, "avant": left, "apres": right, "changementEtat": left.State != right.State, "cause": cause,
		"conclusion": conclusion,
		"calendrier": variationCalendar(after, a.Candidat), "donnees": site + "/api/radar/memoire.json"}
	pieces := []explorerFields{}
	total := 0
	for _, key := range []string{"sortis", "conserves", "entrants", "passagers", "horsFenetre"} {
		rows := groups[key]
		summary[key] = variationCounts(rows, a.Candidat)
		total += len(rows)
		seen := map[string]bool{}
		for _, r := range rows {
			score := r.score(a.Candidat)
			state := "indetermine"
			if score.TopTwo != nil {
				state = "non"
				if *score.TopTwo {
					state = "oui"
				}
			}
			if seen[state] {
				continue
			}
			seen[state] = true
			p := readingCitation(r, analysis.questionnaires[r.ID])
			p["debut"], p["publication"], p["groupe"], p["score"] = r.Start, r.Published, key, score
			pieces = append(pieces, p)
		}
	}
	link := site + "/radar/evolutions/#vue=variations&candidat=" + url.QueryEscape(a.Candidat) + "&depuis=" + a.Depuis + "&date=" + a.Date + "&edition=" + d.SourceCommit
	note := "Premier tour reconstitué sur 30 jours par fin de terrain, parmi les enquêtes déjà publiées. La cause compare les deux relevés. Le total inclut les tests passagers (entrés puis sortis) et horsFenetre (publiés trop tard). Un témoin par groupe et classement. Le calendrier indique les sorties s’il n’y a aucune nouvelle publication après la seconde date. Les scénarios ne mesurent ni une évolution de l’opinion ni une probabilité."
	page := summaryResult(d, evolutionMethod, link, note, total, map[string]string{a.Candidat: d.names[a.Candidat]}, summary, pieces)
	page["arret"] = a.Date
	return page, total == 0, nil
}
