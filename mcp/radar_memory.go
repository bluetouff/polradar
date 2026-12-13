package main

import (
	"fmt"
	"path/filepath"
	"slices"
)

const memoryMethod = "memoire-premier-tour-v1"

type radarMilestone struct {
	ID, Candidat, Date, Type, Motif, URL string
	Preuves                              []string
}
type radarMemory struct {
	Version, Jours                           int
	AsOf, SourceCommit, MethodVersion, Debut string
	Journal                                  []radarMilestone
	byID                                     map[string]radarMilestone
}

func (item radarMilestone) valid(d *explorerData, analysis *analysisDocument) bool {
	if item.Candidat == collective || d.names[item.Candidat] == "" || !radarText(item.Motif) || len(item.Preuves) < 1 || len(item.Preuves) > 2 ||
		item.URL != "/radar/memoire/#candidat="+item.Candidat+"&date="+item.Date+"&ref="+item.ID {
		return false
	}
	date := ""
	states := []*bool{}
	for _, id := range item.Preuves {
		row := d.rows[id]
		if row == nil || row.Round != "premier" || row.score(item.Candidat) == nil || analysis.questionnaires[id] == "" {
			return false
		}
		date = max(date, row.Published)
		states = append(states, row.score(item.Candidat).TopTwo)
	}
	if date != item.Date || item.ID != readingID("mem", memoryMethod, item.Candidat, item.Type, date, item.Preuves, states) {
		return false
	}
	if item.Type == "incertitude" {
		return len(states) == 1 && states[0] == nil
	}
	if len(states) != 2 || states[0] == nil || states[1] == nil {
		return false
	}
	a, b := d.rows[item.Preuves[0]], d.rows[item.Preuves[1]]
	same := *states[0] == *states[1]
	if item.Type == "bascule" {
		return !same && a.Survey == b.Survey && a.Institute == b.Institute && a.Start == b.Start && a.End == b.End && rosterID(a) != rosterID(b) &&
			slices.ContainsFunc(d.Pairs, func(p explorerPair) bool { return p.A == a.ID && p.B == b.ID })
	}
	ma, mb := analysis.byID[a.ID], analysis.byID[b.ID]
	scope, _ := ma["leadScope"].(string)
	basis, _ := ma["leadBasis"].(string)
	return (same && item.Type == "confirmation" || !same && item.Type == "contradiction") && a.Survey != b.Survey && a.Institute == b.Institute && a.End < b.Start && a.Published <= b.Published && rosterID(a) == rosterID(b) &&
		scope != "" && scope == mb["leadScope"] && basis != "" && basis == mb["leadBasis"] &&
		slices.ContainsFunc(d.Changes, func(v explorerChange) bool { return v.ID == item.Candidat && v.A == a.ID && v.B == b.ID })
}

func (c *snapshot) radarMemory(d *explorerData, analysis *analysisDocument) (*radarMemory, error) {
	c.extraMu.Lock()
	defer c.extraMu.Unlock()
	if c.memory != nil {
		return c.memory, nil
	}
	doc := new(radarMemory)
	start := d.AsOf
	for _, r := range d.Rows {
		if r.Round == "premier" {
			start = min(start, r.Published)
		}
	}
	if readData(filepath.Join(c.root, "api", "radar", "memoire.json"), 2<<20, doc) != nil || doc.Version != 1 || doc.Jours != 30 || doc.MethodVersion != memoryMethod || doc.SourceCommit != d.SourceCommit || doc.AsOf != d.AsOf || doc.Debut != start || doc.Journal == nil {
		return nil, invalidCorpus
	}
	doc.byID = map[string]radarMilestone{}
	for i, item := range doc.Journal {
		if _, ok := doc.byID[item.ID]; ok || !item.valid(d, analysis) || i > 0 && item.Date > doc.Journal[i-1].Date {
			return nil, invalidCorpus
		}
		doc.byID[item.ID] = item
	}
	c.memory = doc
	return doc, nil
}

// Use the same observed top-two predicate for each level. A candidate absent
// from the roster contributes neither a positive nor a negative observation.
func topTwoState(rows []*explorerRow, id string) string {
	group := readingGroups{}
	for _, r := range rows {
		if s := r.score(id); s != nil {
			state := "indetermine"
			if s.TopTwo != nil {
				state = "non"
				if *s.TopTwo {
					state = "oui"
				}
			}
			group.add(id, state)
		}
	}
	for state, n := range group.counts() {
		if state != "total" && n == 1 {
			return state
		}
	}
	return "absent"
}

func (c *snapshot) memorySummary(d *explorerData, a radarArgs) (any, bool, error) {
	analysis, err := c.analysisData(d)
	if err != nil {
		return nil, false, err
	}
	doc, err := c.radarMemory(d, analysis)
	if err != nil {
		return nil, false, err
	}
	if a.Ref != "" {
		item, ok := doc.byID[a.Ref]
		if !ok || a.Date != "" && a.Date != item.Date || a.Candidat != "" && a.Candidat != item.Candidat {
			return nil, false, fmt.Errorf("%w Utilisez uniquement une référence du journal de la mémoire, ou une candidature et une date.", errFilter)
		}
		a.Candidat, a.Date = item.Candidat, item.Date
	}
	if a.Date == "" {
		a.Date = d.AsOf
	}
	if a.Date < doc.Debut {
		return nil, false, fmt.Errorf("%w La date précède la première enquête publiée du premier tour.", errFilter)
	}
	start := windowStart(a.Date, doc.Jours)
	rows := []*explorerRow{}
	seen := map[string]bool{}
	pieces := []explorerFields{}
	add := func(id string) {
		if seen[id] {
			return
		}
		seen[id] = true
		r := d.rows[id]
		p := readingCitation(r, analysis.questionnaires[id])
		p["score"], p["publication"] = r.score(a.Candidat), r.Published
		pieces = append(pieces, p)
	}
	witnesses := map[string]string{}
	for i := range d.Rows {
		r := &d.Rows[i]
		if r.Round == "premier" && r.End >= start && r.Published <= a.Date && r.score(a.Candidat) != nil {
			if analysis.questionnaires[r.ID] == "" {
				return nil, false, invalidCorpus
			}
			rows = append(rows, r)
			state := assertionState(r, a)
			if witnesses[state] == "" {
				witnesses[state] = r.ID
				add(r.ID)
			}
		}
	}
	link := site + "/radar/memoire/#candidat=" + a.Candidat + "&date=" + a.Date + "&depuis=" + doc.Debut
	if a.Ref != "" {
		link = site + doc.byID[a.Ref].URL
	}
	edition := "&edition=" + d.SourceCommit
	link += edition
	counts := map[string]int{"bascule": 0, "confirmation": 0, "contradiction": 0, "incertitude": 0}
	first, last := map[string]string{}, map[string]string{}
	total := 0
	for _, item := range doc.Journal {
		if item.Candidat != a.Candidat || item.Date > a.Date || a.Ref != "" && item.ID != a.Ref {
			continue
		}
		total++
		counts[item.Type]++
		first[item.Type] = item.ID
		if last[item.Type] == "" {
			last[item.Type] = item.ID
		}
	}
	examples := []explorerFields{}
	for _, item := range doc.Journal {
		if item.ID != first[item.Type] && item.ID != last[item.Type] {
			continue
		}
		examples = append(examples, explorerFields{"id": item.ID, "type": item.Type, "date": item.Date, "motif": item.Motif, "preuves": item.Preuves, "url": site + item.URL + edition})
		for _, id := range item.Preuves {
			add(id)
		}
	}
	summary := explorerFields{"vue": "memoire", "candidat": a.Candidat, "date": a.Date, "depuis": doc.Debut, "reconstitution": true, "jalons": counts, "premier": first, "dernier": last, "donnees": site + "/api/radar/memoire.json",
		"fenetre": explorerFields{"jours": doc.Jours, "debut": start, "tests": len(rows), "enquetes": studyCount(rows, false), "etat": topTwoState(rows, a.Candidat), "temoins": witnesses}}
	if a.Ref != "" {
		summary["ref"] = a.Ref
	}
	summary["editionCourante"] = d.AsOf
	note := "Reconstitution à partir de l’édition courante, avec les seules enquêtes déjà publiées à la date choisie. Les corrections ultérieures peuvent différer de l’archive. La fenêtre porte sur 30 jours par fin de terrain. Le journal couvre la campagne jusqu’à cette date, ou le seul jalon demandé. Premier et dernier exemple par type. Une bascule compare deux listes d’une même enquête."
	page := summaryResult(d, memoryMethod, link, note, total, map[string]string{a.Candidat: d.names[a.Candidat]}, summary, pieces)
	page["arret"] = a.Date
	page["resultats"] = examples
	return page, total == 0 && len(rows) == 0, nil
}
