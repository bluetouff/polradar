package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math"
	"net/url"
	"path/filepath"
	"slices"
	"strings"
)

const readingMethod = "lecture-premier-tour-v1"

// Match stableId in the public register. All inputs are ordered identifiers.
func readingID(prefix string, ids ...any) string {
	body, err := json.Marshal(ids)
	if err != nil {
		return ""
	}
	sum := sha256.Sum256(body)
	return prefix + "-" + hex.EncodeToString(sum[:12])
}

type readingSource struct {
	ID, Institut, Enquete, Debut, Fin, Publication, Source, Notice, URL, Empreinte          string
	Perimetre, Critere, Population, Recueil, Scenario, Question, Base, Revue, Questionnaire string
	DansFenetre                                                                             bool
	Liste                                                                                   []string
	Resultats                                                                               []struct {
		ID          string
		Score, Sous *float64
		Rang        *int
		Qualifie    *bool
	}
}

func sameReadingValue[T comparable](a, b *T) bool {
	return a == b || a != nil && b != nil && *a == *b
}

func (p *readingSource) matchesScores(r *explorerRow) bool {
	if len(p.Resultats) != len(r.Results) || !slices.Equal(p.Liste, strings.Split(rosterID(r), "/")) {
		return false
	}
	for i, score := range p.Resultats {
		s := r.Results[i]
		if s.ID != score.ID || !sameReadingValue(s.Value, score.Score) || !sameReadingValue(s.Below, score.Sous) || !sameReadingValue(s.Rank, score.Rang) || !sameReadingValue(s.TopTwo, score.Qualifie) {
			return false
		}
	}
	return true
}

type readingRow struct {
	ID, URL, Candidat, A, B, Etat, Mode, Comparaison                            string
	Preuves, Candidats, Raisons, Avec, Differences, Manquants, Retires, Ajoutes []string
	Identique, MemePerimetre                                                    bool
	Avant, Apres, Ecart                                                         *float64
	Enquetes, Oui, Non, Indetermines                                            int
}
type readingDocument struct {
	Version, Jours, BasculeVersion                         int
	SourceCommit, AsOf, MethodVersion, RadarVersion, Debut string
	Comparaisons, Mouvements, Configurations               []readingRow
	Preuves                                                []readingSource
	sources                                                map[string]readingSource
}

func (doc *readingDocument) rows(view string) []readingRow {
	switch view {
	case "comparaisons":
		return doc.Comparaisons
	case "mouvements":
		return doc.Mouvements
	default:
		return doc.Configurations
	}
}

func readingLink(view, person, ref string) string {
	s := "/radar/comprendre/#vue=" + view
	if person != "" {
		s += "&candidat=" + url.QueryEscape(person)
	}
	if ref != "" {
		s += "&ref=" + url.QueryEscape(ref)
	}
	return s
}

// The signed register supplies editorial decisions. Reject mismatched evidence,
// including numeric changes unsupported by a reviewed series or a shared poll.
func (doc *readingDocument) valid(d *explorerData) bool {
	if doc.Version != 1 || doc.SourceCommit != d.SourceCommit || doc.AsOf != d.AsOf || doc.MethodVersion != readingMethod || doc.RadarVersion != d.MethodVersion || doc.Jours != 30 || doc.Debut != windowStart(d.AsOf, doc.Jours) || doc.Comparaisons == nil || doc.Mouvements == nil || doc.Configurations == nil || doc.Preuves == nil {
		return false
	}
	doc.sources = map[string]readingSource{}
	for _, p := range doc.Preuves {
		r := d.rows[p.ID]
		if r == nil || doc.sources[p.ID].ID != "" || r.Round != "premier" || p.Enquete != r.Survey || p.Institut != r.Institute || p.Debut != r.Start || p.Fin != r.End || p.Publication != r.Published || p.DansFenetre != (r.End >= doc.Debut) || p.Empreinte != r.Stamp || p.Source != r.Source || p.Notice != r.Notice || site+p.URL != r.URL || !explorerSource(p.Questionnaire) || !validExplorerDay(p.Revue) {
			return false
		}
		if !p.matchesScores(r) {
			return false
		}
		doc.sources[p.ID] = p
	}
	comparisons := map[string]readingRow{}
	seen := map[string]bool{}
	for _, view := range []string{"comparaisons", "mouvements", "configurations"} {
		for _, v := range doc.rows(view) {
			if v.ID == "" || seen[v.ID] || v.URL != readingLink(view, v.Candidat, v.ID) || len(v.Raisons) == 0 || len(v.Preuves) == 0 {
				return false
			}
			seen[v.ID] = true
			for _, id := range v.Preuves {
				if doc.sources[id].ID == "" {
					return false
				}
			}
			if view != "comparaisons" && (d.names[v.Candidat] == "" || v.Candidat == collective || !slices.Equal(v.Candidats, []string{v.Candidat})) {
				return false
			}
			if view == "configurations" {
				if !validConfiguration(d, v, doc.Debut) {
					return false
				}
				continue
			}
			if !slices.Equal(v.Preuves, []string{v.A, v.B}) || v.A == v.B || !doc.sources[v.B].DansFenetre {
				return false
			}
			x, y := d.rows[v.A], d.rows[v.B]
			if view == "comparaisons" {
				if !v.validComparison(x, y, doc.sources) {
					return false
				}
				comparisons[v.ID] = v
			} else if !v.validMovement(x, y, comparisons[v.Comparaison], d) {
				return false
			}
		}
	}
	return true
}

func (v readingRow) validComparison(x, y *explorerRow, sources map[string]readingSource) bool {
	a, b := sources[v.A], sources[v.B]
	same := rosterID(x) == rosterID(y)
	scope := same && a.Perimetre != "" && a.Perimetre == b.Perimetre && a.Critere != "" && a.Critere == b.Critere
	if v.ID != readingID("reg", v.Mode, v.A, v.B) || v.Candidat != "" || v.Identique != same || v.MemePerimetre != scope || !slices.Contains([]string{"etablie", "partielle", "impossible"}, v.Etat) {
		return false
	}
	var common, removed, added []string
	for _, score := range x.Results {
		if y.score(score.ID) == nil {
			removed = append(removed, score.ID)
		} else if score.ID != collective {
			common = append(common, score.ID)
		}
	}
	for _, score := range y.Results {
		if x.score(score.ID) == nil {
			added = append(added, score.ID)
		}
	}
	slices.Sort(common)
	slices.Sort(removed)
	slices.Sort(added)
	if !slices.Equal(common, v.Candidats) || !slices.Equal(removed, v.Retires) || !slices.Equal(added, v.Ajoutes) {
		return false
	}
	if v.Etat == "etablie" && (!scope || len(v.Manquants) > 0) {
		return false
	}
	switch v.Mode {
	case "options":
		return x.Survey == y.Survey && x.Institute == y.Institute && x.Start == y.Start && x.End == y.End && !same && v.Etat != "etablie"
	case "vagues":
		return same && x.Institute == y.Institute && x.End < y.Start && v.Etat != "partielle"
	case "instituts":
		return same && x.Institute != y.Institute
	case "sansSerie":
		return same && x.Institute == y.Institute && v.Etat == "impossible"
	}
	return false
}

func (v readingRow) validMovement(x, y *explorerRow, pair readingRow, d *explorerData) bool {
	if v.ID != readingID("mvt", v.Comparaison, v.Candidat) || pair.A != v.A || pair.B != v.B || !slices.Contains(pair.Candidats, v.Candidat) {
		return false
	}
	a, b := x.score(v.Candidat), y.score(v.Candidat)
	matches := func(s *explorerScore, n *float64) bool {
		if s.Value == nil || s.Below != nil {
			return n == nil
		}
		return n != nil && *n == *s.Value
	}
	if !matches(a, v.Avant) || !matches(b, v.Apres) {
		return false
	}
	if v.Etat == "indetermine" {
		return v.Ecart == nil
	}
	if v.Avant == nil || v.Apres == nil || v.Ecart == nil || math.Abs(*v.Apres-*v.Avant-*v.Ecart) > 1e-8 {
		return false
	}
	if v.Etat == "configuration" {
		return pair.Mode == "options" && pair.Etat == "partielle"
	}
	return v.Etat == "evolution" && pair.Mode == "vagues" && pair.Etat == "etablie" && slices.ContainsFunc(d.Changes, func(change explorerChange) bool { return change.A == v.A && change.B == v.B && change.ID == v.Candidat })
}

func validConfiguration(d *explorerData, v readingRow, start string) bool {
	ids := append(slices.Clone(v.Avec), v.Candidat)
	slices.Sort(ids)
	if v.ID != readingID("cfg", v.Candidat, ids) {
		return false
	}
	roster := strings.Join(ids, "/")
	yes, no, unknown := 0, 0, 0
	surveys := map[string]bool{}
	seen := map[string]bool{}
	for _, id := range v.Preuves {
		r := d.rows[id]
		if seen[id] || r.End < start || rosterID(r) != roster {
			return false
		}
		seen[id] = true
		surveys[r.Survey] = true
		s := r.score(v.Candidat)
		if s == nil {
			return false
		}
		switch {
		case s.TopTwo == nil:
			unknown++
		case *s.TopTwo:
			yes++
		default:
			no++
		}
	}
	state := "jamais"
	switch {
	case unknown > 0:
		state = "indetermine"
	case yes > 0 && no > 0:
		state = "variable"
	case yes > 0:
		state = "toujours"
	}
	return v.Oui == yes && v.Non == no && v.Indetermines == unknown && v.Etat == state && v.Enquetes == len(surveys)
}

func (c *snapshot) readings(d *explorerData) (*readingDocument, error) {
	methods, e := c.analysisData(d)
	if e != nil {
		return nil, e
	}
	c.extraMu.Lock()
	defer c.extraMu.Unlock()
	if c.reading != nil {
		return c.reading, nil
	}
	doc := new(readingDocument)
	if readData(filepath.Join(c.root, "api", "radar", "comprendre.json"), 4<<20, doc) != nil || !doc.valid(d) {
		return nil, invalidCorpus
	}
	// The question and reviewed equivalence criteria must agree with the
	// analysis tool, including missing values. A mismatch fails closed.
	for _, p := range doc.Preuves {
		m := methods.byID[p.ID]
		if p.Questionnaire != methods.questionnaires[p.ID] {
			return nil, invalidCorpus
		}
		for field, want := range map[string]string{"leadScope": p.Perimetre, "leadBasis": p.Critere, "population": p.Population, "method": p.Recueil, "wording": p.Question, "base": p.Base} {
			if m[field] != want && !(want == "" && m[field] == nil) {
				return nil, invalidCorpus
			}
		}
	}
	c.reading = doc
	return doc, nil
}

func (v readingRow) family(view string) string {
	switch view {
	case "comparaisons":
		return v.Mode
	case "mouvements":
		return v.Etat
	default:
		if v.Enquetes > 1 {
			return "repetees"
		}
		return "unique"
	}
}

func (v readingRow) pivot(p string) string {
	if slices.Contains(v.Avec, p) {
		return "avec"
	}
	if (p == "lepen" || p == "bardella") && slices.Contains(v.Avec, collective) {
		return "incertain"
	}
	return "sans"
}

type readingCount struct {
	Yes     int `json:"oui"`
	No      int `json:"non"`
	Unknown int `json:"incertain"`
	Total   int `json:"total"`
}

func (c *snapshot) understand(d *explorerData, a radarArgs) (any, bool, error) {
	doc, err := c.readings(d)
	if err != nil {
		return nil, false, err
	}
	names := map[string]string{}
	if a.Candidat != "" {
		names[a.Candidat] = d.names[a.Candidat]
	}
	counts := map[string]int{}
	groups := map[string]*readingCount{"avec": {}, "sans": {}, "incertain": {}}
	if a.Pivot != "" {
		if !slices.ContainsFunc(doc.Configurations, func(r readingRow) bool { return r.Candidat == a.Pivot }) {
			return nil, false, fmt.Errorf("%w Le pivot doit avoir été testé dans cette fenêtre. Omettez pivot pour lire les configurations.", errFilter)
		}
		names[a.Pivot] = d.names[a.Pivot]
	}
	items := []explorerFields{}
	sources := map[string]explorerFields{}
	citations := []explorerFields{}
	include := func(ids []string) {
		for _, id := range ids {
			if sources[id] != nil {
				continue
			}
			r, p := d.rows[id], doc.sources[id]
			citations = append(citations, readingCitation(r, p.Questionnaire))
			proof := explorerFields{"id": id, "institut": r.Institute, "enquete": r.Survey, "fin": r.End, "publication": r.Published, "source": r.Source, "questionnaire": p.Questionnaire, "url": r.URL, "dansFenetre": p.DansFenetre}
			if a.Format == "dossier" || a.Vue == "comparaisons" {
				for _, s := range r.Results {
					names[s.ID] = d.names[s.ID]
				}
			}
			if a.Format == "dossier" {
				proof["debut"], proof["notice"], proof["empreinte"], proof["resultats"] = r.Start, r.Notice, r.Stamp, r.Results
				proof["population"], proof["recueil"], proof["scenario"] = p.Population, p.Recueil, p.Scenario
				proof["question"], proof["base"] = p.Question, p.Base
				proof["revue"], proof["critere"], proof["perimetre"] = p.Revue, p.Critere, p.Perimetre
			}
			sources[id] = proof
		}
	}
	var minimal *readingSwitch
	var minimalProofs []string
	surveys, lists, tests := readingGroups{}, readingGroups{}, readingGroups{}
	for _, v := range doc.rows(a.Vue) {
		if a.Ref != "" && v.ID != a.Ref || a.Candidat != "" && !slices.Contains(v.Candidats, a.Candidat) || a.Famille != "" && a.Famille != "toutes" && a.Famille != v.family(a.Vue) {
			continue
		}
		counts[v.Etat]++
		var ranks *readingSwitch
		if a.Vue == "comparaisons" && doc.BasculeVersion == 1 {
			ranks = doc.rankSwitch(d, v)
			if ranks.precedes(minimal) {
				minimal, minimalProofs = ranks, v.Preuves
			}
		}
		if a.Vue == "configurations" && a.Candidat != "" {
			for _, id := range v.Preuves {
				r := d.rows[id]
				state := assertionState(r, a)
				surveys.add(r.Survey, state)
				lists.add(rosterID(r), state)
				tests.add(r.ID, state)
			}
		}
		if a.Pivot != "" {
			g := groups[v.pivot(a.Pivot)]
			g.Yes += v.Oui
			g.No += v.Non
			g.Unknown += v.Indetermines
			g.Total += v.Oui + v.Non + v.Indetermines
		}
		index := len(items)
		items = append(items, nil)
		if index < a.Offset || index >= a.Offset+a.Limit {
			continue
		}
		item := explorerFields{"id": v.ID, "url": site + v.URL + "&edition=" + d.SourceCommit, "etat": v.Etat, "raisons": v.Raisons, "preuves": v.Preuves}
		switch a.Vue {
		case "comparaisons":
			item["mode"], item["identique"], item["memePerimetre"] = v.Mode, v.Identique, v.MemePerimetre
			item["differences"], item["manquants"], item["retires"], item["ajoutes"] = v.Differences, v.Manquants, v.Retires, v.Ajoutes
			if ranks != nil {
				item["bascule"] = ranks
			}
		case "mouvements":
			item["comparaison"], item["candidat"], item["avant"], item["apres"], item["ecart"] = v.Comparaison, v.Candidat, v.Avant, v.Apres, v.Ecart
			if v.Avant == nil || v.Apres == nil {
				item["sousAvant"], item["sousApres"] = d.rows[v.A].score(v.Candidat).Below, d.rows[v.B].score(v.Candidat).Below
			}
		case "configurations":
			item["candidat"], item["avec"], item["enquetes"] = v.Candidat, v.Avec, v.Enquetes
			item["oui"], item["non"], item["indetermines"] = v.Oui, v.Non, v.Indetermines
			if a.Pivot != "" {
				item["presence"] = v.pivot(a.Pivot)
			}
		}
		for _, id := range v.Candidats {
			names[id] = d.names[id]
		}
		include(v.Preuves)
		items[index] = item
	}
	if a.Ref != "" && len(items) == 0 {
		return nil, false, fmt.Errorf("%w Omettez ref pour découvrir les références de cette vue et de cette candidature.", errFilter)
	}
	summary := explorerFields{"vue": a.Vue, "candidat": a.Candidat, "debut": doc.Debut, "jours": doc.Jours, "effectifs": counts, "preuves": sources, "donnees": site + "/api/radar/comprendre.json"}
	if len(items) == 0 {
		summary["motif"] = "Aucune observation pour cette sélection. Une configuration absente ne vaut pas échec."
	}
	limit := "Premier tour. Fenêtre de 30 jours par fin de terrain. Une vague antérieure peut servir de référence. Aucun transfert, effet causal ni probabilité déduits. Citez les résultats et questionnaires de aCiter. Couverture du registre pour la candidature avant les autres filtres. Les liens par ligne ouvrent le cas exact."
	summary["couverture"] = doc.coverage(d, a.Candidat)
	if a.Vue == "comparaisons" && doc.BasculeVersion == 1 {
		summary["basculeMinimale"] = minimal
		include(minimalProofs)
		limit += " Bascule minimale parmi les inversions observées de la sélection, à trio et premier identiques. Chaque retrait ou ajout compte une différence. Vérifiez aussi les bases et libellés dans champsDifferents. Écart du deuxième au troisième en points. Une valeur nulle pour la bascule minimale indique qu’aucune telle inversion n’est documentée."
	}
	if a.Vue == "configurations" && a.Candidat != "" {
		summary["stabilite"] = explorerFields{"enquetes": surveys.counts(), "listes": lists.counts(), "tests": tests.counts()}
		limit += " Stabilité parmi les deux premiers sur la sélection. Une enquête ou une liste est variable dès qu’elle comporte un oui et un non, même si d’autres tests restent indéterminés."
	}
	link := site + readingLink(a.Vue, a.Candidat, a.Ref)
	if a.Famille != "" {
		summary["famille"] = a.Famille
		link += "&famille=" + a.Famille
	}
	if a.Pivot != "" {
		summary["pivot"] = a.Pivot
		summary["observations"] = groups
		link += "&pivot=" + url.QueryEscape(a.Pivot)
	}
	if len(items) == 0 {
		link = site + "/radar/comprendre/#vue=" + a.Vue
	}
	link += "&edition=" + d.SourceCommit
	return d.readingPage(a, doc.MethodVersion, link, limit, summary, names, items, citations, nil)
}
