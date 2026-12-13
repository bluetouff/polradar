package main

import (
	"fmt"
	"slices"
	"strings"
)

func (f *radarEvolution) matches(a radarArgs) bool {
	return a.Vue == f.Theme &&
		(a.Candidat == "" || slices.Contains(f.Candidats, a.Candidat)) &&
		(a.Famille == "" || a.Famille == f.family || f.Theme == "questionnaires" && slices.Contains(f.families, a.Famille)) &&
		(a.Frequence == "" || a.Frequence == f.Frequence) &&
		a.Depuis <= f.day() && (a.Date == "" || f.day() <= a.Date)
}

func (f *radarEvolution) entry(d *explorerData) explorerFields {
	e := explorerFields{"id": f.ID, "date": f.Date, "etat": f.Etat}
	switch f.Theme {
	case "historique":
		e["observation"], e["frequence"], e["cause"] = f.Observation, f.Frequence, f.cause
	case "duree":
		e["signal"], e["publicationSignal"] = f.Cle, d.rows[f.Preuves[1]].Published
		if len(f.followup.Steps) > 0 {
			next := f.followup.Steps[0]
			e["publicationSuivante"], e["delaiJours"] = next.Date, next.Days
		} else {
			e["sansSuiteDepuisJours"] = f.followup.Age
		}
	case "genealogie":
		e["famille"] = f.family
	case "questionnaires":
		e["preuves"] = f.Preuves
	case "tendance":
		e["institut"], e["preuves"] = d.rows[f.Preuves[0]].Institute, f.Preuves
		for _, v := range d.Changes {
			if v.ID == f.Candidats[0] && v.A == f.Preuves[0] && v.B == f.Preuves[1] {
				e["ecartPoints"] = v.Delta
				break
			}
		}
	}
	return e
}

// Full counts are independent of examples. Prioritize a recent witness for
// each status, then the earliest transition. All references open one record
// with its own immutable scope. A filtered family can fit in a single call.
func evolutionExamples(facts []*radarEvolution, a radarArgs) []*radarEvolution {
	if len(facts) < 2 {
		return facts
	}
	if a.Famille != "" || a.Vue == "tendance" && a.Candidat != "" {
		cost := 0
		for _, f := range facts {
			cost += len(f.Preuves)
		}
		if cost <= 24 {
			return facts
		}
	}
	seen := map[string]bool{}
	examples := []*radarEvolution{}
	for _, f := range facts {
		if !seen[f.Etat] {
			seen[f.Etat] = true
			examples = append(examples, f)
		}
	}
	if last := facts[len(facts)-1]; !slices.Contains(examples, last) {
		examples = append(examples, last)
	}
	return examples
}

func (c *snapshot) evolutionSummary(d *explorerData, a radarArgs) (any, bool, error) {
	analysis, err := c.analysisData(d)
	if err != nil {
		return nil, false, err
	}
	doc, err := c.evolutionData(d, analysis)
	if err != nil {
		return nil, false, err
	}
	facts := []*radarEvolution{}
	if a.Ref != "" {
		f := doc.byID[a.Ref]
		if f == nil {
			return nil, false, fmt.Errorf("%w Reprenez un identifiant evo- de cette édition, sans autre filtre.", errFilter)
		}
		a.Vue = f.Theme
		facts = append(facts, f)
	} else {
		for i := range doc.Fiches {
			f := &doc.Fiches[i]
			if f.matches(a) && (a.Institut == "" || !slices.ContainsFunc(f.Preuves, func(key string) bool { return d.rows[key].Institute != a.Institut })) {
				facts = append(facts, f)
			}
		}
	}
	notes := map[string]string{
		"duree":          "La première vague comparable suivante détermine l’état. Le délai sépare deux publications. Sans suite, le signal reste isolé.",
		"historique":     "Changements de verdict reconstitués sur 30 jours de terrain. Le champ observation donne la date du changement. Une expiration ne constitue pas un nouveau sondage.",
		"tendance":       "Chaque écart en points compare deux vagues documentées à liste et méthode constantes. Ne pas additionner ces écarts.",
		"genealogie":     "Une fiche par enquête et hypothèse explicitement nommée. Les listes et les protocoles peuvent différer. Aucun transfert de voix déduit.",
		"questionnaires": "Les paires incluent des variantes d’une enquête et des enquêtes distinctes. Seules les séries comparables autorisent la lecture d’une évolution.",
	}
	counts := map[string]int{}
	for _, f := range facts {
		counts[f.Etat]++
	}
	summary := explorerFields{"vue": a.Vue, "effectifs": counts, "donnees": site + "/api/radar/evolutions.json", "editionCourante": d.AsOf}
	for key, value := range map[string]string{"candidat": a.Candidat, "institut": a.Institut, "famille": a.Famille, "frequence": a.Frequence, "depuis": a.Depuis, "date": a.Date, "ref": a.Ref} {
		if value != "" {
			summary[key] = value
		}
	}
	if a.Vue == "historique" {
		summary["reconstitution"] = true
	}
	examples := evolutionExamples(facts, a)
	if len(facts) > len(examples) && len(facts) <= 100 && (a.Candidat != "" || a.Famille != "" || a.Institut != "") {
		timeline := make([]explorerFields, 0, len(facts))
		for _, f := range slices.Backward(facts) {
			timeline = append(timeline, f.entry(d))
		}
		summary["chronologie"] = timeline
	}
	names := map[string]string{}
	if a.Candidat != "" {
		names[a.Candidat] = d.names[a.Candidat]
	}
	results := []explorerFields{}
	link := site + "/radar/evolutions/#vue=" + evolutionSection(a.Vue) + "&edition=" + d.SourceCommit
	for _, f := range examples {
		item := f.entry(d)
		item["titre"], item["constat"], item["limite"] = f.Titre, f.Constat, f.Limite
		item["url"], item["candidats"], item["preuves"] = f.link(d), f.Candidats, f.Preuves
		if f.Theme == "historique" {
			item["fenetre"] = f.counts
			expired := []string{}
			for _, id := range f.Preuves {
				if d.rows[id].End < windowStart(f.Observation, 30) {
					expired = append(expired, id)
				}
			}
			item["preuvesSorties"] = expired
		}
		if f.Theme == "duree" && a.Ref != "" {
			item["suivi"] = f.followup.Steps
		}
		results = append(results, item)
		for _, id := range f.Candidats {
			names[id] = d.names[id]
		}
	}
	pieces := c.evolutionCitations(d, analysis, examples, a)
	if len(facts) == 1 {
		link = facts[0].link(d)
	}
	summary["exemples"] = len(examples)
	summary["exemplesExhaustifs"] = len(examples) == len(facts)
	note := "Premier tour. " + notes[a.Vue] + " Le champ date indique la publication la plus récente des pièces de la fiche."
	if len(examples) < len(facts) {
		note += " Effectifs complets, exemples sélectionnés. Citez resume.donnees pour les décomptes. Pour le détail, passez un id dans ref."
	}
	page := summaryResult(d, evolutionMethod, link, note, len(facts), names, summary, pieces)
	page["resultats"] = results
	if a.Date != "" {
		page["arret"] = a.Date
	}
	return page, len(facts) == 0, nil
}

// Several signals can cite the same test for different candidates. Return
// the source once and include all (and only) the scores used by the examples.
func (c *snapshot) evolutionCitations(d *explorerData, analysis *analysisDocument, examples []*radarEvolution, a radarArgs) []explorerFields {
	var ids []string
	scores := map[string][]*explorerScore{}
	for _, f := range examples {
		for _, key := range f.Preuves {
			if _, seen := scores[key]; !seen {
				ids = append(ids, key)
				scores[key] = []*explorerScore{}
			}
			if a.Vue != "questionnaires" {
				for _, id := range f.Candidats {
					if s := d.rows[key].score(id); s != nil && !slices.Contains(scores[key], s) {
						scores[key] = append(scores[key], s)
					}
				}
			}
		}
	}
	pieces := []explorerFields{}
	for _, key := range ids {
		r := d.rows[key]
		p := readingCitation(r, analysis.questionnaires[key])
		p["debut"], p["publication"] = r.Start, r.Published
		if len(scores[key]) == 1 && a.Vue != "genealogie" {
			p["score"] = scores[key][0]
		} else if len(scores[key]) > 0 {
			p["scores"] = scores[key]
		}
		if a.Vue == "genealogie" || a.Vue == "tendance" {
			p["scenario"] = r.Title
		}
		if a.Vue == "questionnaires" && a.Ref != "" {
			m := analysis.byID[key]
			p["population"], p["question"], p["base"], p["recueil"] = m["population"], m["wording"], m["base"], m["method"]
			p["liste"] = strings.Split(rosterID(r), "/")
			for _, poll := range c.Polls {
				if poll.str("id") == key {
					p["scenario"] = poll.str("scenario")
					break
				}
			}
		}
		pieces = append(pieces, p)
	}
	return pieces
}
