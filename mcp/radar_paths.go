package main

import (
	"encoding/hex"
	"net/url"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"
)

type radarPath struct {
	ID      string   `json:"id"`
	Status  string   `json:"status"`
	Leaders []string `json:"leaders"`
	Second  []string `json:"second"`
	Third   []string `json:"third"`
	Gap     *float64 `json:"gap"`
	Duels   []string `json:"duels"`
	Stamp   string   `json:"stamp"`
}
type radarTransfer struct {
	ID        string   `json:"id"`
	Page      int      `json:"page"`
	Source    string   `json:"source"`
	Finalists []string `json:"finalists"`
	Groups    []struct {
		First  []string `json:"first"`
		Values []*int   `json:"values"`
		Sample *int     `json:"sample"`
	} `json:"groups"`
}
type radarFollowup struct {
	ID     string `json:"id"`
	Status string `json:"status"`
	Age    int    `json:"age"`
	Days   *int   `json:"days"`
	Steps  []struct {
		Date   string   `json:"date"`
		Status string   `json:"status"`
		Days   int      `json:"days"`
		Rows   []string `json:"rows"`
	} `json:"steps"`
}
type radarPathDocument struct {
	Coverage struct {
		Start       string `json:"start"`
		End         string `json:"end"`
		Basis       string `json:"basis"`
		Surveys     int    `json:"surveys"`
		WithRunoffs int    `json:"withRunoffs"`
		Lists       int    `json:"lists"`
		Tested      int    `json:"tested"`
		Linked      int    `json:"linked"`
		Other       int    `json:"other"`
	}
	Version                           int
	SourceCommit, AsOf, MethodVersion string
	Paths                             []radarPath
	Transfers                         []radarTransfer
	Followups                         []radarFollowup
	Withdrawals                       []struct {
		ID, Before, After string
		Without           []string
		Changes           []struct {
			ID    string   `json:"id"`
			Delta *float64 `json:"delta"`
		}
	}
	Graphics []struct{ Key, ID, Stamp string }
}

func validPathStamp(value string) bool {
	_, err := hex.DecodeString(value)
	return len(value) == 24 && err == nil && strings.ToLower(value) == value
}

func (d *explorerData) pathFilters(a *radarArgs) bool {
	if a.Date != "" || a.Depuis != "" || a.Tour != "" || len(a.Avec) != 0 || a.Repere != "" || a.Candidat == "sonde-le-pen-ou-bardella" || len(a.Ref) > 160 {
		return false
	}
	if a.Vue != "verifier" && a.Frequence != "" || a.Vue != "retrait" && len(a.Sans) > 0 || a.Vue != "integrer" && a.Empreinte != "" {
		return false
	}
	if a.Vue != "ecarts" && a.Vue != "verifier" && (a.Jours != nil || a.Base != "" || a.Institut != "") {
		return false
	}
	switch a.Vue {
	case "verifier", "ecarts":
		if a.Ref != "" || a.Vue == "verifier" && (a.Candidat == "" || !slices.Contains([]string{"toujours", "jamais", "parfois"}, a.Frequence)) || a.Vue == "ecarts" && a.Candidat != "" {
			return false
		}
		if a.Base == "" {
			a.Base = "terrain"
		}
		if a.Base != "terrain" && a.Base != "publication" {
			return false
		}
		if a.Jours == nil {
			a.Jours = new(int)
			*a.Jours = 30
		}
		if !slices.Contains([]int{0, 7, 30, 90}, *a.Jours) {
			return false
		}
		if *a.Jours > 0 {
			end, _ := time.Parse(time.DateOnly, d.AsOf)
			a.Depuis = end.AddDate(0, 0, 1-*a.Jours).Format(time.DateOnly)
		}
		return true
	case "chemins", "reports", "retrait":
		if a.Candidat != "" {
			return false
		}
		if a.Ref == "" {
			return len(a.Sans) == 0
		}
		r := d.rows[a.Ref]
		if r == nil || (r.Round == "second") != (a.Vue == "reports") {
			return false
		}
		for _, id := range a.Sans {
			if id == "sonde-le-pen-ou-bardella" || r.score(id) == nil {
				return false
			}
		}
		return true
	case "suivi":
		return a.Ref == "" || validPathStamp(a.Ref) && a.Candidat == ""
	case "integrer":
		return a.Candidat == "" && (a.Ref == "" && a.Empreinte == "" || a.Ref != "" && validPathStamp(a.Empreinte))
	}
	return false
}

func (d *explorerData) validTransfer(m radarTransfer) bool {
	r := d.rows[m.ID]
	if r == nil || r.Institute != "Odoxa" || r.Round != "second" || m.Page <= 0 || len(m.Finalists) != 2 || len(m.Groups) == 0 {
		return false
	}
	source, _, _ := strings.Cut(r.Source, "#")
	if m.Source != source+"#page="+strconv.Itoa(m.Page) {
		return false
	}
	seen := map[string]bool{}
	for _, id := range m.Finalists {
		if r.score(id) == nil || seen[id] {
			return false
		}
		seen[id] = true
	}
	for _, g := range m.Groups {
		if len(g.First) == 0 || len(g.Values) != 3 || g.Sample != nil && *g.Sample < 1 {
			return false
		}
		for _, id := range g.First {
			if d.names[id] == "" || seen[id] {
				return false
			}
			seen[id] = true
		}
		sum, known := 0, true
		for _, v := range g.Values {
			if v == nil {
				known = false
				continue
			}
			if *v < 0 || *v > 100 {
				return false
			}
			sum += *v
		}
		if sum > 101 || known && sum < 99 {
			return false
		}
	}
	return true
}

func pathVerdict(claim string, counts map[string]int) string {
	if claim == "toujours" && counts["non"] > 0 || claim == "jamais" && counts["oui"] > 0 {
		return "contredit"
	}
	if claim == "parfois" && counts["oui"] > 0 {
		return "verifie"
	}
	if counts["indetermine"] > 0 || counts["oui"]+counts["non"] == 0 {
		return "indetermine"
	}
	if claim == "parfois" {
		return "contredit"
	}
	return "verifie"
}

func (c *snapshot) explorePaths(d *explorerData, a radarArgs) (any, bool, error) {
	var doc radarPathDocument
	if readData(filepath.Join(c.root, "api", "radar", "parcours.json"), 4<<20, &doc) != nil || doc.Version != 1 || doc.AsOf != d.AsOf || doc.SourceCommit != d.SourceCommit || doc.MethodVersion != d.MethodVersion || doc.Paths == nil || doc.Transfers == nil || doc.Followups == nil || doc.Withdrawals == nil || doc.Graphics == nil {
		return nil, false, invalidCorpus
	}
	paths := map[string]radarPath{}
	for _, p := range doc.Paths {
		r := d.rows[p.ID]
		if r == nil || r.Round != "premier" || paths[p.ID].ID != "" || !validPathStamp(p.Stamp) {
			return nil, false, invalidCorpus
		}
		for _, id := range p.Duels {
			duel := d.rows[id]
			if duel == nil || duel.Round != "second" || duel.Survey != r.Survey || len(p.Leaders) != 2 || duel.score(p.Leaders[0]) == nil || duel.score(p.Leaders[1]) == nil {
				return nil, false, invalidCorpus
			}
		}
		paths[p.ID] = p
	}
	base := site + "/radar/parcours/#vue=" + a.Vue
	summary := explorerFields{"vue": a.Vue, "donnees": site + "/api/radar/parcours.json"}
	if a.Vue == "chemins" {
		summary["couverture30Jours"] = doc.Coverage
	}
	limit := "Chaque liste est une question. Les rangs observés ne mesurent pas une probabilité de qualification. Un duel doit être testé dans la même enquête."
	items := []explorerFields{}
	if a.Jours != nil {
		summary["depuis"], summary["base"], summary["institut"] = a.Depuis, a.Base, a.Institut
		base += "&jours=" + strconv.Itoa(*a.Jours) + "&date=" + map[string]string{"terrain": "end", "publication": "published"}[a.Base] + "&institut=" + url.QueryEscape(a.Institut)
	}
	switch a.Vue {
	case "chemins", "ecarts", "verifier":
		counts := map[string]int{"oui": 0, "non": 0, "indetermine": 0, "absent": 0}
		gaps := map[string]int{"egalite": 0, "jusquaUnPoint": 0, "plusUnPoint": 0, "indetermine": 0}
		for _, p := range doc.Paths {
			r := d.rows[p.ID]
			if a.Ref != "" && p.ID != a.Ref || !a.matches(r) {
				continue
			}
			link := site + "/radar/parcours/#vue=chemins&ref=" + url.QueryEscape(p.ID)
			if a.Vue == "verifier" {
				s := r.score(a.Candidat)
				status := "absent"
				if s != nil {
					if s.TopTwo == nil {
						status = "indetermine"
					} else if *s.TopTwo {
						status = "oui"
					} else {
						status = "non"
					}
				}
				counts[status]++
				if s != nil {
					items = append(items, explorerFields{"liste": r, "deuxPremiers": status, "url": link})
				}
				continue
			}
			if a.Vue == "ecarts" {
				switch {
				case p.Gap == nil:
					gaps["indetermine"]++
				case *p.Gap == 0:
					gaps["egalite"]++
				case *p.Gap <= 1:
					gaps["jusquaUnPoint"]++
				default:
					gaps["plusUnPoint"]++
				}
				link = base + "&ref=" + url.QueryEscape(r.ID)
			}
			duels := make([]*explorerRow, 0, len(p.Duels))
			for _, id := range p.Duels {
				duels = append(duels, d.rows[id])
			}
			items = append(items, explorerFields{"parcours": p, "liste": r, "duels": duels, "url": link})
		}
		if a.Vue == "ecarts" {
			summary["ecarts"] = gaps
			limit = "gap du parcours est la différence en points entre les deuxième et troisième scores. Les égalités sont distinctes des écarts strictement positifs jusqu’à un point. Aucun test de significativité."
		}
		if a.Vue == "verifier" {
			summary["effectifs"], summary["candidat"], summary["frequence"], summary["verdict"] = counts, a.Candidat, a.Frequence, pathVerdict(a.Frequence, counts)
			base += "&candidat=" + url.QueryEscape(a.Candidat) + "&frequence=" + a.Frequence
			limit = "Les listes sans cette candidature individuelle sont comptées à part. Parfois signifie au moins une fois. Les égalités au seuil peuvent empêcher de conclure."
		}
	case "reports":
		limit = "Pourcentages dans l’ordre des deux finalistes puis blanc, nul, abstention ou sans réponse regroupés. Les groupes restent indivisibles. sample nul indique un effectif de groupe inconnu. Ne pas utiliser la base du duel comme effectif du groupe."
		for _, m := range doc.Transfers {
			if !d.validTransfer(m) {
				return nil, false, invalidCorpus
			}
			if a.Ref == "" || m.ID == a.Ref {
				items = append(items, explorerFields{"reports": m, "duel": d.rows[m.ID], "url": base + "&ref=" + url.QueryEscape(m.ID)})
			}
		}
	case "retrait":
		limit = "Seules les listes exactes de la même enquête sont comparées. Les écarts après moins avant en points ne mesurent ni transfert ni causalité. Aucun calcul de redistribution."
		for _, w := range doc.Withdrawals {
			if a.Ref != "" && a.Ref != w.Before || len(a.Sans) > 0 && (len(a.Sans) != len(w.Without) || slices.ContainsFunc(a.Sans, func(id string) bool { return !slices.Contains(w.Without, id) })) {
				continue
			}
			x, y := d.rows[w.Before], d.rows[w.After]
			if x == nil || y == nil || x.Round != "premier" || y.Round != "premier" || x.Survey != y.Survey || len(w.Without) == 0 || len(x.Results) != len(y.Results)+len(w.Without) {
				return nil, false, invalidCorpus
			}
			for _, s := range x.Results {
				if (y.score(s.ID) == nil) != slices.Contains(w.Without, s.ID) {
					return nil, false, invalidCorpus
				}
			}
			items = append(items, explorerFields{"paire": w.ID, "avant": x, "apres": y, "sans": w.Without, "ecarts": w.Changes, "url": base + "&ref=" + url.QueryEscape(w.Before) + "&sans=" + url.QueryEscape(strings.Join(w.Without, ","))})
		}
		summary["listeTestee"] = len(items) > 0
	case "suivi":
		limit = "Le dernier constat compare le rang ou le score à la vague précédant le signal. Pour une entrée ou sortie, seul le seuil des deux premiers compte. Pour un premier duel, confirmé signifie seulement retesté. Jours entre publications."
		var log signalDocument
		if readData(filepath.Join(c.root, "api", "radar", "signaux.json"), 4<<20, &log) != nil || !d.validSignals(&log) || len(doc.Followups) != len(log.Signals) {
			return nil, false, invalidCorpus
		}
		for i, f := range doc.Followups {
			s := log.Signals[i]
			if s.ID != f.ID {
				return nil, false, invalidCorpus
			}
			if a.Ref != "" && f.ID != a.Ref || a.Candidat != "" && !slices.Contains(s.People, a.Candidat) {
				continue
			}
			s.Link = site + s.Link
			proof := []explorerFields{}
			ids := slices.Clone(s.Rows)
			if n := len(f.Steps); n > 0 {
				ids = append(ids, f.Steps[n-1].Rows...)
			}
			for _, id := range ids {
				r := d.rows[id]
				if r == nil {
					return nil, false, invalidCorpus
				}
				scores := []*explorerScore{}
				for _, person := range s.People {
					scores = append(scores, r.score(person))
				}
				proof = append(proof, explorerFields{"id": id, "publication": r.Published, "source": r.Source, "url": r.URL, "scores": scores})
			}
			items = append(items, explorerFields{"signal": s, "suivi": f, "preuves": proof, "url": base + "&signal=" + f.ID})
		}
	case "integrer":
		limit = "L’empreinte porte sur la liste initiale et ses duels associés. Une modification appelle une relecture. Le SVG en ligne suit les nouvelles éditions."
		if a.Ref != "" {
			p, ok := paths[a.Ref]
			status := "retire"
			if ok {
				status = "modifie"
				if p.Stamp == a.Empreinte {
					status = "identique"
				}
			}
			summary["controle"] = status
			base += "&ref=" + url.QueryEscape(a.Ref) + "&empreinte=" + a.Empreinte
			items = append(items, explorerFields{"controle": status, "stamp": p.Stamp, "liste": d.rows[a.Ref], "url": base})
		} else {
			for _, g := range doc.Graphics {
				if (g.Key != "chemins" && g.Key != "ecarts") || paths[g.ID].Stamp != g.Stamp || !validPathStamp(g.Stamp) {
					return nil, false, invalidCorpus
				}
				items = append(items, explorerFields{"id": g.ID, "stamp": g.Stamp, "svg": site + "/radar/parcours/" + g.Key + ".svg", "url": base + "&ref=" + url.QueryEscape(g.ID) + "&empreinte=" + g.Stamp})
			}
		}
	}
	total := len(items)
	start := min(a.Offset, total)
	end := min(start+a.Limit, total)
	var next *int
	if end < total {
		next = &end
	}
	return explorerFields{"arret": d.AsOf, "methode": d.MethodVersion, "personnes": d.names, "total": total, "offset": start, "suivant": next, "resultats": items[start:end], "resume": summary, "proches": false, "limites": limit, "url": base}, start == end, nil
}
