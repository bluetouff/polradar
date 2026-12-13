package main

import (
	"fmt"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
)

// The signed edition contains editorial conclusions, not arbitrary fields to
// forward. Rebuild the link and join citations against the validated corpus.
type verification struct {
	ID, Libelle, URL, Methode, Verdict, Conclusion string
	Limites, Preuves                               []string
	Effectifs                                      map[string]int
	person                                         string
	days                                           int
}

func radarText(s string) bool {
	return s != "" && len(s) <= 1200 && !strings.ContainsAny(s, "<>\r\n\x00") && !strings.Contains(s, "://")
}

func (q *verification) valid(d *explorerData, analysis *analysisDocument) bool {
	index := strings.LastIndexByte(q.ID, '-')
	if index <= 0 {
		return false
	}
	days := q.ID[index+1:]
	q.days, _ = strconv.Atoi(days)
	if !slices.Contains([]string{"7", "30", "90"}, days) && (days != "21" || q.Methode != "progression-v1") {
		return false
	}
	base := site + "/radar/verifier/#lecture="
	switch q.Methode {
	case "progression-v1":
		name, ok := strings.CutPrefix(q.ID[:index], "progression-")
		if !ok || name == collective || d.names[name] == "" {
			return false
		}
		q.person = name
		base += "progression&candidat=" + name
	case "deuxieme-v1":
		if q.ID[:index] != "deuxieme" {
			return false
		}
		base += "deuxieme"
	default:
		return false
	}
	if q.URL != base+"&jours="+days+"&edition="+d.SourceCommit || !radarText(q.Libelle) || !radarText(q.Conclusion) || len(q.Limites) == 0 || len(q.Limites) > 6 || q.Preuves == nil || !slices.Contains([]string{"verifie", "contredit", "partiel", "indetermine"}, q.Verdict) || q.Verdict != "indetermine" && len(q.Preuves) < 2 {
		return false
	}
	for _, note := range q.Limites {
		if !radarText(note) {
			return false
		}
	}
	seen := map[string]bool{}
	start := windowStart(d.AsOf, q.days)
	for _, id := range q.Preuves {
		r := d.rows[id]
		if r == nil || r.Round != "premier" || r.End < start || seen[id] || analysis.questionnaires[id] == "" || q.person != "" && r.score(q.person) == nil {
			return false
		}
		seen[id] = true
	}
	return q.validCounts(d, start)
}

func (q verification) validCounts(d *explorerData, start string) bool {
	// No parsing of a sentence to recover numbers. Reject extra fields and
	// check that the denominator covers all eligible published tests.
	c := q.Effectifs
	keys := []string{"mesures", "hausses", "stables", "baisses", "paires", "horsSerie"}
	if q.person == "" {
		keys = []string{"mesures", "accords", "desaccords", "incertains", "isoles", "ecartes"}
	}
	if len(c) != len(keys) {
		return false
	}
	for _, key := range keys {
		if n, ok := c[key]; !ok || n < 0 || n > len(d.Rows)+len(d.Changes) {
			return false
		}
	}
	n := 0
	for i := range d.Rows {
		r := &d.Rows[i]
		if r.Round == "premier" && r.End >= start && (q.person == "" || r.score(q.person) != nil) {
			n++
		}
	}
	if c["mesures"] != n {
		return false
	}
	if q.person == "" {
		if c["ecartes"]+c["isoles"]+2*(c["accords"]+c["desaccords"]+c["incertains"]) > len(q.Preuves) {
			return false
		}
		switch q.Verdict {
		case "verifie":
			return c["accords"] > 0 && c["desaccords"]+c["incertains"]+c["isoles"]+c["ecartes"] == 0
		case "contredit":
			return c["desaccords"] > 0
		case "indetermine":
			return c["desaccords"] == 0
		}
		return false
	}
	pairs := c["paires"]
	if pairs != c["hausses"]+c["stables"]+c["baisses"] {
		return false
	}
	if pairs == 0 {
		return q.Verdict == "indetermine" && len(q.Preuves) == n && c["horsSerie"] == n
	}
	if c["horsSerie"]+len(q.Preuves) != n || len(q.Preuves) > pairs*2 {
		return false
	}
	switch c["hausses"] {
	case 0:
		return q.Verdict == "contredit"
	case pairs:
		return q.Verdict == "verifie"
	default:
		return q.Verdict == "partiel"
	}
}

func (c *snapshot) verifiedQuestions(d *explorerData, analysis *analysisDocument) (map[string]verification, error) {
	c.extraMu.Lock()
	defer c.extraMu.Unlock()
	if c.verification != nil {
		return c.verification, nil
	}
	var doc struct {
		Version            int
		SourceCommit, AsOf string
		Questions          []verification
	}
	if readData(filepath.Join(c.root, "api", "radar", "verifier.json"), 2<<20, &doc) != nil || doc.Version != 1 || doc.SourceCommit != d.SourceCommit || doc.AsOf != d.AsOf || len(doc.Questions) == 0 {
		return nil, invalidCorpus
	}
	questions := map[string]verification{}
	for _, q := range doc.Questions {
		if _, ok := questions[q.ID]; ok || !q.valid(d, analysis) {
			return nil, invalidCorpus
		}
		questions[q.ID] = q
	}
	c.verification = questions
	return questions, nil
}

func (c *snapshot) verificationSummary(d *explorerData, ref string) (any, bool, error) {
	analysis, err := c.analysisData(d)
	if err != nil {
		return nil, false, err
	}
	questions, err := c.verifiedQuestions(d, analysis)
	if err != nil {
		return nil, false, err
	}
	q, ok := questions[ref]
	if !ok {
		return nil, false, fmt.Errorf("%w Utilisez progression-<candidat>-<jours> sur 7, 21, 30 ou 90 jours, ou deuxieme-<jours> sur 7, 30 ou 90 jours.", errFilter)
	}
	names := map[string]string{}
	if q.person != "" {
		names[q.person] = d.names[q.person]
	}
	pieces := []explorerFields{}
	// The verifier puts decisive observations first. For an undecidable
	// question the examples describe the available evidence, never a verdict.
	for _, id := range q.Preuves[:min(len(q.Preuves), 2)] {
		r := d.rows[id]
		p := readingCitation(r, analysis.questionnaires[id])
		p["debut"], p["publication"] = r.Start, r.Published
		if q.person != "" {
			p["score"] = r.score(q.person)
		} else {
			ranks := []explorerScore{}
			for _, s := range r.Results {
				if s.Rank != nil && *s.Rank <= 2 {
					ranks = append(ranks, s)
					names[s.ID] = d.names[s.ID]
				}
			}
			p["premiersRangs"] = ranks
		}
		pieces = append(pieces, p)
	}
	summary := explorerFields{"vue": "affirmation", "ref": ref, "question": q.Libelle, "jours": q.days, "debut": windowStart(d.AsOf, q.days), "verdict": q.Verdict, "conclusion": q.Conclusion, "observations": len(q.Preuves), "donnees": site + "/api/radar/verifier.json"}
	summary["effectifs"] = q.Effectifs
	if q.person != "" {
		summary["candidat"] = q.person
	}
	note := strings.Join(q.Limites, " ") + " Deux observations au plus sont citées. Retrouvez l’ensemble des pièces par référence dans resume.donnees."
	return summaryResult(d, q.Methode, q.URL, note, len(q.Preuves), names, summary, pieces), len(q.Preuves) == 0, nil
}
