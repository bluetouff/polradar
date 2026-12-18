package main

import (
	"fmt"
	"maps"
	"math"
	"path/filepath"
	"slices"
)

const indicatorMethod = "indicateurs-premier-tour-v1"

type pivotCount struct{ Paires, ChangementsRang, Bascules, Indetermine int }

func (p *pivotCount) observe(a, b *explorerScore) {
	p.Paires++
	if a.Rank == nil || b.Rank == nil || a.TopTwo == nil || b.TopTwo == nil {
		p.Indetermine++
		return
	}
	if *a.Rank != *b.Rank {
		p.ChangementsRang++
	}
	if *a.TopTwo != *b.TopTwo {
		p.Bascules++
	}
}

func (p pivotCount) fields() explorerFields {
	return explorerFields{"paires": p.Paires, "changementsRang": p.ChangementsRang, "bascules": p.Bascules, "indetermine": p.Indetermine}
}

type pivotAmplitude struct {
	Comparaison string
	Points      *float64
	Rangs       *int
}

func compareAmplitude(id string, a, b *explorerScore) pivotAmplitude {
	value := pivotAmplitude{Comparaison: id}
	if a.Value != nil && b.Value != nil && a.Below == nil && b.Below == nil {
		delta := math.Abs(math.Round(*a.Value*100)-math.Round(*b.Value*100)) / 100
		value.Points = &delta
	}
	if a.Rank != nil && b.Rank != nil && a.TopTwo != nil && b.TopTwo != nil {
		ranks := max(*a.Rank, *b.Rank) - min(*a.Rank, *b.Rank)
		value.Rangs = &ranks
	}
	return value
}

type radarIndicators struct {
	ID, Nom, URL string
	Preuves      []string
	Stabilite    struct{ Enquetes, Listes, Tests map[string]int }
	Sensibilite  struct {
		pivotCount
		Enquetes *int
		Pivots   []struct {
			pivotCount
			ID           string
			Comparaisons []string
			Enquetes     *int
			Amplitudes   []pivotAmplitude
		}
	}
	Reproductibilite struct {
		Groupes, Constants, Variables, Indetermine int
		Comparaisons                               []string
	}
	Dependance struct {
		Etat      string
		Instituts []struct {
			Nom, Sans string
			Enquetes  int
		}
	}
	Distance struct {
		Tests, Enquetes           int
		Mediane, Minimum, Maximum *float64
		Preuves                   []string
	}
}

// A gap requires three unique ranks, with all remaining scores strictly
// below the third, including scores reported as less than a threshold.
func thirdGap(r *explorerRow, id string) (float64, bool) {
	s := r.score(id)
	if s == nil || s.Rank == nil || *s.Rank != 3 || s.Value == nil {
		return 0, false
	}
	var top [3]*explorerScore
	for i := range r.Results {
		score := &r.Results[i]
		if score.Rank == nil || *score.Rank < 1 || *score.Rank > 3 {
			if score.Value != nil && *score.Value >= *s.Value || score.Value == nil && (score.Below == nil || *score.Below > *s.Value) {
				return 0, false
			}
			continue
		}
		j := *score.Rank - 1
		if top[j] != nil || score.Value == nil || score.Below != nil || score.TopTwo == nil || *score.TopTwo != (j < 2) {
			return 0, false
		}
		top[j] = score
	}
	if top[0] == nil || top[1] == nil || *top[0].Value <= *top[1].Value || *top[1].Value <= *s.Value {
		return 0, false
	}
	return math.Round((*top[1].Value-*s.Value)*100) / 100, true
}

func (p *radarIndicators) validTests(d *explorerData, doc *readingDocument) bool {
	if p.ID == collective || p.Nom == "" || p.Nom != d.names[p.ID] || p.URL != site+"/radar/bascules/#candidat="+p.ID || len(p.Preuves) == 0 {
		return false
	}
	rows := []*explorerRow{}
	surveys, lists, tests := readingGroups{}, readingGroups{}, readingGroups{}
	institutes := map[string]map[string]bool{}
	gaps := map[string]float64{}
	gapSurveys := map[string]bool{}
	for _, proof := range doc.Preuves {
		r := d.rows[proof.ID]
		if !proof.DansFenetre || r.score(p.ID) == nil {
			continue
		}
		rows = append(rows, r)
		state := assertionState(r, radarArgs{Candidat: p.ID})
		surveys.add(r.Survey, state)
		lists.add(rosterID(r), state)
		tests.add(r.ID, state)
		name := canonicalRadarInstitute(r.Institute)
		if institutes[name] == nil {
			institutes[name] = map[string]bool{}
		}
		institutes[name][r.Survey] = true
		if gap, ok := thirdGap(r, p.ID); ok {
			gaps[r.ID] = gap
			gapSurveys[r.Survey] = true
		}
	}
	if len(rows) != len(p.Preuves) || !maps.Equal(p.Stabilite.Enquetes, surveys.counts()) || !maps.Equal(p.Stabilite.Listes, lists.counts()) || !maps.Equal(p.Stabilite.Tests, tests.counts()) || p.Dependance.Etat != topTwoState(rows, p.ID) || len(institutes) != len(p.Dependance.Instituts) {
		return false
	}
	for i, r := range rows {
		if p.Preuves[i] != r.ID {
			return false
		}
	}
	for _, item := range p.Dependance.Instituts {
		if institutes[item.Nom] == nil || len(institutes[item.Nom]) != item.Enquetes {
			return false
		}
		delete(institutes, item.Nom)
		other := []*explorerRow{}
		for _, r := range rows {
			if canonicalRadarInstitute(r.Institute) != item.Nom {
				other = append(other, r)
			}
		}
		if item.Sans != topTwoState(other, p.ID) {
			return false
		}
	}
	dist := p.Distance
	n := len(gaps)
	if dist.Tests != n || len(dist.Preuves) != n || dist.Enquetes != len(gapSurveys) {
		return false
	}
	if n == 0 {
		return dist.Mediane == nil && dist.Minimum == nil && dist.Maximum == nil
	}
	values := []float64{}
	for _, id := range dist.Preuves {
		gap, ok := gaps[id]
		if !ok {
			return false
		}
		delete(gaps, id)
		values = append(values, gap)
	}
	median := (math.Round(values[(n-1)/2]*100) + math.Round(values[n/2]*100)) / 200
	return slices.IsSorted(values) && sameReadingValue(dist.Mediane, &median) && sameReadingValue(dist.Minimum, &values[0]) && sameReadingValue(dist.Maximum, &values[n-1])
}

func (p *radarIndicators) validPairs(d *explorerData, doc *readingDocument) bool {
	var total pivotCount
	pivots := map[string][]string{}
	counts := map[string]pivotCount{}
	amplitudes := map[string][]pivotAmplitude{}
	surveys := map[string]bool{}
	byPivot := map[string]map[string]bool{}
	established := map[string]bool{}
	// Connected components, never pool unrelated series on roster alone.
	group := map[string]string{}
	for _, pair := range doc.Comparaisons {
		if !slices.Contains(pair.Candidats, p.ID) {
			continue
		}
		a, b := doc.sources[pair.A], doc.sources[pair.B]
		if !b.DansFenetre {
			continue
		}
		if (pair.Mode == "vagues" || pair.Mode == "instituts" && a.DansFenetre) && pair.Etat == "etablie" && pair.MemePerimetre && a.Enquete != b.Enquete {
			established[pair.ID] = true
			x, y := group[pair.A], group[pair.B]
			if x == "" {
				x = pair.A
			}
			if y != "" && y != x {
				for key, val := range group {
					if val == y {
						group[key] = x
					}
				}
			}
			group[pair.A], group[pair.B] = x, x
		}
		if pair.Mode != "options" || !a.DansFenetre || pair.Etat != "partielle" || len(pair.Manquants) != 0 || len(pair.Retires)+len(pair.Ajoutes) != 1 ||
			slices.ContainsFunc(pair.Differences, func(k string) bool { return k != "scenario" }) || a.Enquete != b.Enquete || a.Institut != b.Institut || a.Debut != b.Debut || a.Fin != b.Fin {
			continue
		}
		pivot := slices.Concat(pair.Retires, pair.Ajoutes)[0]
		if pivot == collective {
			continue
		}
		pivots[pivot] = append(pivots[pivot], pair.ID)
		left, right := d.rows[pair.A].score(p.ID), d.rows[pair.B].score(p.ID)
		total.observe(left, right)
		amplitudes[pivot] = append(amplitudes[pivot], compareAmplitude(pair.ID, left, right))
		surveys[a.Enquete] = true
		if byPivot[pivot] == nil {
			byPivot[pivot] = map[string]bool{}
		}
		byPivot[pivot][a.Enquete] = true
		count := counts[pivot]
		count.observe(left, right)
		counts[pivot] = count
	}
	if p.Sensibilite.pivotCount != total || len(p.Sensibilite.Pivots) != len(pivots) ||
		p.Sensibilite.Enquetes != nil && *p.Sensibilite.Enquetes != len(surveys) {
		return false
	}
	for _, pivot := range p.Sensibilite.Pivots {
		if len(pivot.Comparaisons) == 0 || !slices.Equal(pivot.Comparaisons, pivots[pivot.ID]) || pivot.pivotCount != counts[pivot.ID] {
			return false
		}
		// Older snapshots have only the pair counts. Verify the extra detail
		// against the same proofs whenever the export includes it.
		if pivot.Enquetes != nil || pivot.Amplitudes != nil {
			expected := amplitudes[pivot.ID]
			if pivot.Enquetes == nil || *pivot.Enquetes != len(byPivot[pivot.ID]) ||
				!slices.EqualFunc(pivot.Amplitudes, expected, func(x, y pivotAmplitude) bool {
					return x.Comparaison == y.Comparaison &&
						sameReadingValue(x.Points, y.Points) && sameReadingValue(x.Rangs, y.Rangs)
				}) {
				return false
			}
		}
		delete(pivots, pivot.ID)
	}
	repeat := p.Reproductibilite
	for _, ref := range repeat.Comparaisons {
		if !established[ref] {
			return false
		}
		delete(established, ref)
	}
	groups := readingGroups{}
	for id, key := range group {
		groups.add(key, assertionState(d.rows[id], radarArgs{Candidat: p.ID}))
	}
	c := groups.counts()
	return len(established) == 0 && repeat.Groupes == c["total"] && repeat.Constants == c["toujours"]+c["jamais"] && repeat.Variables == c["variable"] && repeat.Indetermine == c["indetermine"]
}

func (c *snapshot) indicatorSummary(d *explorerData, a radarArgs) (any, bool, error) {
	doc, err := c.readings(d)
	if err != nil {
		return nil, false, err
	}
	var export struct {
		Version                                  int
		AsOf, Debut, SourceCommit, MethodVersion string
		Candidats                                []radarIndicators
	}
	if readData(filepath.Join(c.root, "api", "radar", "indicateurs.json"), 2<<20, &export) != nil || export.Version != 1 || export.MethodVersion != indicatorMethod || export.SourceCommit != d.SourceCommit || export.AsOf != d.AsOf || export.Debut != doc.Debut || export.Candidats == nil {
		return nil, false, invalidCorpus
	}
	var p *radarIndicators
	for i := range export.Candidats {
		item := &export.Candidats[i]
		if item.ID == a.Candidat {
			if p != nil || !item.validTests(d, doc) || !item.validPairs(d, doc) {
				return nil, false, invalidCorpus
			}
			p = item
		}
	}
	if p == nil {
		for _, r := range doc.Preuves {
			if r.DansFenetre && slices.Contains(r.Liste, a.Candidat) {
				return nil, false, invalidCorpus
			}
		}
		return nil, false, fmt.Errorf("%w Cette candidature n’est pas testée sur les 30 jours. Consultez la vue memoire pour les tests antérieurs.", errFilter)
	}
	names := map[string]string{p.ID: p.Nom}
	sensitivity := p.Sensibilite.fields()
	if p.Sensibilite.Enquetes != nil {
		sensitivity["enquetes"] = *p.Sensibilite.Enquetes
	}
	pivots := []explorerFields{}
	for _, v := range p.Sensibilite.Pivots {
		entry := v.fields()
		entry["id"], entry["exemple"] = v.ID, v.Comparaisons[0]
		if v.Enquetes != nil {
			entry["enquetes"] = *v.Enquetes
			amplitude := v.Amplitudes[0]
			entry["amplitudeExemple"] = explorerFields{
				"comparaison": amplitude.Comparaison,
				"points":      amplitude.Points,
				"rangs":       amplitude.Rangs,
			}
		}
		names[v.ID] = d.names[v.ID]
		pivots = append(pivots, entry)
	}
	sensitivity["pivots"] = pivots
	dep := []explorerFields{}
	for _, v := range p.Dependance.Instituts {
		dep = append(dep, explorerFields{"nom": v.Nom, "sans": v.Sans, "enquetes": v.Enquetes})
	}
	rep := p.Reproductibilite
	repetition := explorerFields{"groupes": rep.Groupes, "constants": rep.Constants, "variables": rep.Variables, "indetermine": rep.Indetermine}
	if len(rep.Comparaisons) > 0 {
		repetition["exemple"] = rep.Comparaisons[0]
	}
	dist := p.Distance
	distance := explorerFields{"tests": dist.Tests, "enquetes": dist.Enquetes, "mediane": dist.Mediane, "minimum": dist.Minimum, "maximum": dist.Maximum, "unite": "points"}
	summary := explorerFields{"vue": "indicateurs", "candidat": p.ID, "debut": doc.Debut, "jours": doc.Jours, "donnees": site + "/api/radar/indicateurs.json",
		"stabilite":   explorerFields{"enquetes": p.Stabilite.Enquetes, "listes": p.Stabilite.Listes, "tests": p.Stabilite.Tests},
		"sensibilite": sensitivity, "reproductibilite": repetition, "dependance": explorerFields{"etat": p.Dependance.Etat, "instituts": dep}, "distance": distance}
	pieces := []explorerFields{}
	seen := map[string]bool{}
	for _, id := range p.Preuves {
		r := d.rows[id]
		state := assertionState(r, a)
		bound := dist.Tests > 0 && (dist.Preuves[0] == id || dist.Preuves[dist.Tests-1] == id)
		if seen[state] && !bound {
			continue
		}
		seen[state] = true
		proof := readingCitation(r, doc.sources[id].Questionnaire)
		proof["score"], proof["etat"] = r.score(p.ID), state
		if bound {
			proof["distance"], _ = thirdGap(r, p.ID)
		}
		pieces = append(pieces, proof)
	}
	note := "Premier tour sur 30 jours par fin de terrain. Stabilité dans les deux premiers par enquête, liste et test. Sensibilité à un seul changement de nom dans une enquête, sans causalité. Reproductibilité sur séries comparables, référence antérieure possible. Dépendance après retrait d’un institut à la fois. Distance au deuxième en points pour les troisièmes stricts. Les exemples reg- se lisent avec vue=registre."
	return summaryResult(d, indicatorMethod, p.URL, note, len(p.Preuves), names, summary, pieces), false, nil
}
