package main

import (
	"cmp"
	"fmt"
	"net/url"
	"slices"
	"strconv"
	"strings"
)

// These two readings have their own scope. Do not silently drop a filter
// meant for another mode (notably a different clock, institute or round).
func (d *explorerData) readingFilters(a *radarArgs) bool {
	if a.Candidat == collective || a.Tour != "" || a.Institut != "" || a.Type != "" || a.Retrait != "" || a.Paire != "" || a.Avec != nil || a.Sans != nil || a.Empreinte != "" || a.Scores != nil || a.Enquete != "" || a.Repetee || a.Regle != "" || a.Seuil != 0 || a.Minimum != 0 || a.Mesure != "" || a.Base != "" || a.Date != "" || a.Depuis != "" || a.Repere != "" {
		return false
	}
	if a.Mode == "comprendre" {
		if a.Adversaire != "" || a.Jours != nil || a.Frequence != "" {
			return false
		}
		if a.Pivot != "" {
			a.Pivot = d.person(a.Pivot)
			if a.Vue != "configurations" || a.Candidat == "" || a.Pivot == "" || a.Pivot == collective || a.Pivot == a.Candidat {
				return false
			}
		}
		switch a.Vue {
		case "mouvements":
			return slices.Contains([]string{"", "evolution", "configuration", "indetermine"}, a.Famille)
		case "comparaisons":
			return slices.Contains([]string{"", "instituts", "vagues", "options", "sansSerie"}, a.Famille)
		case "configurations":
			return slices.Contains([]string{"", "toutes", "repetees", "unique"}, a.Famille)
		}
		return false
	}
	if a.Vue != "" || a.Ref != "" || a.Candidat == "" || !slices.Contains([]string{"constat", "toujours", "jamais", "parfois"}, a.Frequence) {
		return false
	}
	if a.Adversaire != "" {
		a.Adversaire = d.person(a.Adversaire)
		if a.Adversaire == "" || a.Adversaire == a.Candidat || a.Adversaire == collective {
			return false
		}
	}
	if a.Jours == nil {
		days := 30
		a.Jours = &days
	}
	return slices.Contains([]int{7, 30, 90}, *a.Jours)
}

func (d *explorerData) readingPage(a radarArgs, method, link, limit string, summary explorerFields, names map[string]string, rows []explorerFields, citations []explorerFields, witnesses explorerFields) (any, bool, error) {
	if a.Offset > 0 && a.Offset >= len(rows) {
		return nil, false, fmt.Errorf("%w Reprenez la première page ou le dernier suivant non nul.", errFilter)
	}
	end := min(len(rows), a.Offset+a.Limit)
	var next *int
	if end < len(rows) {
		next = &end
	}
	page := explorerFields{"arret": d.AsOf, "methode": method, "personnes": names, "total": len(rows), "offset": a.Offset, "suivant": next, "resume": summary, "proches": false, "limites": limit, "url": link, "resultats": rows[a.Offset:end], "aCiter": citations}
	if witnesses != nil {
		page["contradiction"] = witnesses
	}
	return page, len(rows) == 0, nil
}

func assertionVerdict(frequency string, counts map[string]int) string {
	if frequency != "constat" {
		return pathVerdict(frequency, counts)
	}
	switch {
	case counts["oui"] > 0 && counts["non"] > 0:
		return "partiel"
	case counts["indetermine"] > 0 || counts["oui"]+counts["non"] == 0:
		return "indetermine"
	case counts["oui"] > 0:
		return "verifie"
	default:
		return "contredit"
	}
}

func assertionState(r *explorerRow, a radarArgs) string {
	s := r.score(a.Candidat)
	if s == nil || s.Value == nil || s.Below != nil {
		return "indetermine"
	}
	yes := s.TopTwo
	if a.Adversaire != "" {
		other := r.score(a.Adversaire)
		if other == nil || other.Value == nil || other.Below != nil {
			return "indetermine"
		}
		if *s.Value > *other.Value {
			return "oui"
		}
		return "non"
	}
	if yes == nil {
		return "indetermine"
	}
	if *yes {
		return "oui"
	}
	return "non"
}

// Only exact pairwise gaps contribute to these bounds. Keep the two
// original citations even if the corresponding lists are on later pages.
func gapBounds(rows []*explorerRow, a radarArgs) explorerFields {
	known, ties := 0, 0
	var low, high *explorerRow
	var minGap, maxGap float64
	for _, r := range rows {
		gap := scoreGap(r, a)
		if gap == nil {
			continue
		}
		known++
		if *gap == 0 {
			ties++
		}
		if low == nil || *gap < minGap {
			low, minGap = r, *gap
		}
		if high == nil || *gap > maxGap {
			high, maxGap = r, *gap
		}
	}
	cite := func(r *explorerRow, gap float64) explorerFields {
		if r == nil {
			return nil
		}
		return explorerFields{"id": r.ID, "points": gap, "institut": r.Institute, "fin": r.End, "source": r.Source, "url": r.URL}
	}
	return explorerFields{"connus": known, "egalites": ties, "minimum": cite(low, minGap), "maximum": cite(high, maxGap)}
}

func (d *explorerData) assertionRows(a radarArgs) ([]*explorerRow, int) {
	start := windowStart(d.AsOf, *a.Jours)
	rows := []*explorerRow{}
	uncertain := 0
	for i := range d.Rows {
		r := &d.Rows[i]
		if r.Round == "premier" && r.End >= start && r.End <= d.AsOf && r.Published <= d.AsOf && r.score(a.Candidat) != nil && (a.Adversaire == "" || r.score(a.Adversaire) != nil) {
			if a.Pivot != "" {
				if (a.Pivot == "lepen" || a.Pivot == "bardella") && r.score(collective) != nil && r.score(a.Pivot) == nil {
					uncertain++
					continue
				}
				if (r.score(a.Pivot) != nil) != (a.Famille == "avec") {
					continue
				}
			}
			rows = append(rows, r)
		}
	}
	slices.SortFunc(rows, func(x, y *explorerRow) int {
		return cmp.Or(strings.Compare(y.End, x.End), strings.Compare(y.Published, x.Published), strings.Compare(x.ID, y.ID))
	})
	return rows, uncertain
}
func (d *explorerData) affirmation(a radarArgs, doc *analysisDocument) (any, bool, error) {
	start := windowStart(d.AsOf, *a.Jours)
	rows, uncertain := d.assertionRows(a)
	counts := map[string]int{}
	names := map[string]string{a.Candidat: d.names[a.Candidat]}
	link := site + "/radar/verifier/#candidat=" + url.QueryEscape(a.Candidat)
	limits := "Présence parmi les deux premiers. À la limite du classement, une égalité indécidable reste indéterminée."
	if a.Adversaire != "" {
		names[a.Adversaire] = d.names[a.Adversaire]
		link += "&adversaire=" + url.QueryEscape(a.Adversaire)
		limits = "Avance stricte du candidat sur son adversaire. Le champ score décrit le candidat, adversaire la personne comparée. Une égalité ne suffit pas. Les écarts sont exprimés en points."
	}
	limits += " Chaque liste publiée compte une fois, même si plusieurs listes interrogent les mêmes personnes. Aucune probabilité ni tendance déduite. Dans contradiction, oui et non portent sur le fait observé avant application de la fréquence. Une enquête ou une liste est variable si elle réunit les deux. Citez les résultats et questionnaires de aCiter, témoins et bornes de toute la sélection."
	link += "&frequence=" + a.Frequence + "&jours=" + strconv.Itoa(*a.Jours)
	if a.Pivot != "" {
		names[a.Pivot] = d.names[a.Pivot]
		limits += " Une présence groupée incertaine est exclue des deux sélections. Aucun effet causal déduit."
		link += "&pivot=" + url.QueryEscape(a.Pivot) + "&presence=" + a.Famille
	}
	link += "&edition=" + d.SourceCommit
	items := make([]explorerFields, len(rows))
	for i, r := range rows {
		if doc != nil && doc.questionnaires[r.ID] == "" {
			return nil, false, invalidCorpus
		}
		state := assertionState(r, a)
		counts[state]++
		if i < a.Offset || i >= a.Offset+a.Limit {
			continue
		}
		item := explorerFields{"id": r.ID, "enquete": r.Survey, "institut": r.Institute, "fin": r.End, "publication": r.Published, "source": r.Source, "notice": r.Notice, "url": r.URL, "etat": state, "score": r.score(a.Candidat)}
		if doc != nil {
			item["questionnaire"] = doc.questionnaires[r.ID]
		}
		if a.Adversaire != "" {
			item["adversaire"] = r.score(a.Adversaire)
			item["ecart"] = scoreGap(r, a)
		}
		if a.Format == "dossier" {
			if doc == nil || doc.byID[r.ID] == nil {
				return nil, false, invalidCorpus
			}
			m := doc.byID[r.ID]
			item["population"], item["question"], item["base"], item["recueil"] = m["population"], m["wording"], m["base"], m["method"]
			list := make([]string, len(r.Results))
			for j, s := range r.Results {
				list[j] = s.ID
			}
			item["liste"] = list
			item["debut"] = r.Start
			item["baseUtile"] = r.Sample
			item["stamp"] = r.Stamp
		}
		items[i] = item
	}
	verdict := assertionVerdict(a.Frequence, counts)
	summary := explorerFields{"candidat": a.Candidat, "adversaire": a.Adversaire, "frequence": a.Frequence, "jours": *a.Jours, "debut": start, "verdict": verdict, "oui": counts["oui"], "non": counts["non"], "indetermines": counts["indetermine"], "enquetes": studyCount(rows, false)}
	if a.Pivot != "" {
		summary["pivot"], summary["presence"], summary["presenceIncertaineExclue"] = a.Pivot, a.Famille, uncertain
	}
	var bounds explorerFields
	if a.Adversaire != "" {
		bounds = gapBounds(rows, a)
		summary["ecarts"] = bounds
	}
	if len(rows) == 0 {
		summary["motif"] = "Aucune liste publiée ne réunit les candidatures demandées dans cette période."
	} else if verdict == "indetermine" {
		summary["motif"] = "Une ou plusieurs listes ne permettent pas de trancher le classement demandé."
	}
	witnesses, citations := d.assertionEvidence(rows, a, doc, bounds)
	return d.readingPage(a, "affirmation-v1", link, limits, summary, names, items, citations, witnesses)
}
