package main

import (
	"encoding/json"
	"math"
	"net/url"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

const collective = "sonde-le-pen-ou-bardella"

var exactFigure = regexp.MustCompile(`^(?:([a-z-]+)=)?([0-9]{1,3}(?:\.[0-9]{1,2})?)$`)

type analysisEdge struct {
	Before string   `json:"before"`
	After  string   `json:"after"`
	People []string `json:"people"`
}
type analysisQuestion struct {
	Kind    string   `json:"kind"`
	People  []string `json:"people"`
	Rows    []string `json:"rows"`
	Surveys int      `json:"surveys"`
	Date    string   `json:"date,omitempty"`
	Source  string   `json:"source,omitempty"`
}
type analysisDocument struct {
	byID                              map[string]explorerFields
	questionnaires                    map[string]string
	Version                           int
	SourceCommit, AsOf, MethodVersion string
	Methods                           []explorerFields
	Edges                             []analysisEdge
	Questions                         map[string][]analysisQuestion
	Readings                          []json.RawMessage
	Strength                          map[string]json.RawMessage
}

func (d *explorerData) analysisFilters(a *radarArgs) bool {
	if a.Date != "" && (a.Vue != "alertes" || a.Regle != "lead" || !validExplorerDay(a.Date) || a.Date > d.AsOf || a.Depuis > a.Date) {
		return false
	}
	if a.Base != "" || a.Empreinte != "" || len(a.Avec)+len(a.Sans) > 0 || a.Candidat == collective || a.Type != "" || a.Paire != "" || a.Retrait != "" {
		return false
	}
	if a.Vue != "robustesse" && (a.Institut != "" || a.Repetee || a.Ref != "" || a.Vue != "lecture" && a.Enquete != "") {
		return false
	}
	if a.Vue != "origine" && (a.Scores != nil || a.Tour != "") || a.Vue != "solidite" && a.Mesure != "" {
		return false
	}
	if a.Vue != "alertes" && (a.Depuis != "" || a.Regle != "" || a.Seuil != 0 || a.Minimum != 0 || a.Frequence != "") {
		return false
	}
	pair := slices.Contains([]string{"face", "robustesse", "ecarts"}, a.Vue) || a.Regle == "lead" || a.Regle == "duel"
	if pair {
		a.Adversaire = d.person(a.Adversaire)
		if a.Candidat == "" || a.Adversaire == "" || a.Adversaire == a.Candidat || a.Adversaire == collective {
			return false
		}
	} else if a.Adversaire != "" || (a.Candidat != "") != (a.Regle == "claim") {
		return false
	}
	if slices.Contains([]string{"face", "robustesse", "ecarts", "instituts", "alertes", "questions"}, a.Vue) {
		if a.Jours == nil {
			days := 30
			a.Jours = &days
		}
		if !slices.Contains([]int{0, 7, 30, 90}, *a.Jours) || *a.Jours == 0 && (a.Vue == "questions" || a.Vue == "alertes") {
			return false
		}
	} else if a.Jours != nil {
		return false
	}
	if a.Enquete != "" && !slices.ContainsFunc(d.Rows, func(r explorerRow) bool { return r.Survey == a.Enquete }) {
		return false
	}
	switch a.Vue {
	case "face", "lecture", "ecarts", "instituts", "questions":
		return true
	case "robustesse":
		if a.Institut != "" && !slices.ContainsFunc(d.Rows, func(r explorerRow) bool { return r.Institute == a.Institut }) {
			return false
		}
		ref := d.rows[a.Ref]
		return a.Ref == "" || !a.Repetee && ref != nil && ref.Round == "premier" && ref.score(a.Candidat) != nil && ref.score(a.Adversaire) != nil
	case "solidite":
		if a.Mesure == "" {
			a.Mesure = "firm"
		}
		return slices.Contains([]string{"firm", "turnout", "abstention", "loyalty", "none", "preference"}, a.Mesure)
	case "origine":
		if a.Tour == "" {
			a.Tour = "premier"
		}
		if len(a.Scores) < 1 || len(a.Scores) > 8 || a.Tour != "premier" && a.Tour != "second" {
			return false
		}
		seen := map[string]bool{}
		for _, s := range a.Scores {
			m := exactFigure.FindStringSubmatch(s)
			if len(m) != 3 || m[1] != "" && (seen[m[1]] || d.names[m[1]] == "" || m[1] == collective) {
				return false
			}
			if n, err := strconv.ParseFloat(m[2], 64); err != nil || n > 100 {
				return false
			}
			seen[m[1]] = true
		}
		return true
	case "alertes":
		if a.Depuis != "" && (!validExplorerDay(a.Depuis) || a.Depuis > d.AsOf) || a.Regle != "gap" && a.Seuil != 0 || a.Regle != "lead" && a.Minimum != 0 || a.Regle != "claim" && a.Frequence != "" {
			return false
		}
		switch a.Regle {
		case "gap":
			if a.Seuil == 0 {
				a.Seuil = 1
			}
			return slices.Contains([]float64{.5, 1, 2, 3, 5}, a.Seuil)
		case "claim":
			if a.Frequence == "" {
				a.Frequence = "toujours"
			}
			return slices.Contains([]string{"toujours", "jamais", "parfois"}, a.Frequence)
		case "duel":
			return true
		case "lead":
			if a.Minimum == 0 {
				a.Minimum = 2
			}
			return a.Minimum >= 2 && a.Minimum <= 4
		}
	}
	return false
}

func matchFigures(r *explorerRow, figures []string) bool {
	used := map[string]bool{}
	// Assign named values before anonymous ones. Repeated figures require different candidates.
	for _, named := range []bool{true, false} {
		for _, f := range figures {
			match := exactFigure.FindStringSubmatch(f)
			if len(match) != 3 {
				return false
			}
			if (match[1] != "") != named {
				continue
			}
			n, _ := strconv.ParseFloat(match[2], 64)
			found := false
			for _, s := range r.Results {
				if !used[s.ID] && (!named || s.ID == match[1]) && s.Value != nil && *s.Value == n {
					used[s.ID] = true
					found = true
					break
				}
			}
			if !found {
				return false
			}
		}
	}
	return len(used) > 0
}
func rosterID(r *explorerRow) string {
	ids := make([]string, 0, len(r.Results))
	for _, s := range r.Results {
		ids = append(ids, s.ID)
	}
	slices.Sort(ids)
	return strings.Join(ids, "/")
}
func scoreGap(r *explorerRow, a radarArgs) *float64 {
	x, y := r.score(a.Candidat), r.score(a.Adversaire)
	if x == nil || y == nil || x.Value == nil || y.Value == nil {
		return nil
	}
	gap := (math.Round(*x.Value*100) - math.Round(*y.Value*100)) / 100
	return &gap
}
func gapLabel(x, y float64) string {
	switch {
	case x == y:
		return "stable"
	case y == 0:
		return "tie"
	case x == 0:
		return "separation"
	case x*y < 0:
		return "reversal"
	case math.Abs(x) > math.Abs(y):
		return "closing"
	default:
		return "widening"
	}
}
func pairCounts(rs []*explorerRow, a radarArgs) explorerFields {
	counts := func() map[string]int { return map[string]int{"a": 0, "b": 0, "tie": 0, "unknown": 0, "mixed": 0} }
	lists, polls := counts(), counts()
	states := map[string]string{}
	institutes := map[string]bool{}
	for _, r := range rs {
		gap := scoreGap(r, a)
		state := "unknown"
		if gap != nil {
			state = "tie"
			if *gap > 0 {
				state = "a"
			} else if *gap < 0 {
				state = "b"
			}
		}
		lists[state]++
		old := states[r.Survey]
		if old == "unknown" {
			state = old
		} else if state != "unknown" && old != "" && old != state {
			state = "mixed"
		}
		states[r.Survey] = state
		institutes[r.Institute] = true
	}
	for _, s := range states {
		polls[s]++
	}
	return explorerFields{"listes": lists, "enquetes": polls, "instituts": len(institutes)}
}
func windowStart(day string, days int) string {
	if days == 0 {
		return ""
	}
	t, _ := time.Parse(time.DateOnly, day)
	return t.AddDate(0, 0, 1-days).Format(time.DateOnly)
}
func rowGroups(rs []*explorerRow) ([]string, map[string][]*explorerRow) {
	var keys []string
	groups := map[string][]*explorerRow{}
	for _, r := range rs {
		k := rosterID(r)
		if groups[k] == nil {
			keys = append(keys, k)
		}
		groups[k] = append(groups[k], r)
	}
	return keys, groups
}
func studyCount(rs []*explorerRow, byPollster bool) int {
	seen := map[string]bool{}
	for _, r := range rs {
		key := r.Survey
		if byPollster {
			key = r.Institute
		}
		seen[key] = true
	}
	return len(seen)
}
func proofRows(rs []*explorerRow) []explorerFields {
	out := make([]explorerFields, 0, len(rs))
	for _, r := range rs {
		out = append(out, explorerFields{"id": r.ID, "enquete": r.Survey, "institut": r.Institute, "fin": r.End, "publication": r.Published, "source": r.Source, "stamp": r.Stamp})
	}
	return out
}

// Keep the numbers with their references so a briefing can be read offline.
func readingProof(rs []*explorerRow) []explorerFields {
	evidence := proofRows(rs)
	for i, r := range rs {
		scores := explorerFields{}
		for _, s := range r.Results {
			if s.Below != nil {
				scores[s.ID] = explorerFields{"below": *s.Below}
			} else {
				scores[s.ID] = s.Value
			}
		}
		evidence[i]["scores"] = scores
		evidence[i]["titre"] = r.Title
		evidence[i]["tour"] = r.Round
		evidence[i]["baseUtile"] = r.Sample
	}
	return evidence
}

func (d *explorerData) analysisRows(ids []string) ([]*explorerRow, bool) {
	rs := make([]*explorerRow, 0, len(ids))
	for _, id := range ids {
		r := d.rows[id]
		if r == nil {
			return nil, false
		}
		rs = append(rs, r)
	}
	return rs, true
}
func (c *snapshot) analysisData(d *explorerData) (*analysisDocument, error) {
	c.extraMu.Lock()
	defer c.extraMu.Unlock()
	if c.analysis != nil {
		return c.analysis, nil
	}
	var doc analysisDocument
	if readData(filepath.Join(c.root, "api", "radar", "analyses.json"), 4<<20, &doc) != nil || doc.Version != 1 || doc.AsOf != d.AsOf || doc.SourceCommit != d.SourceCommit || doc.MethodVersion != d.MethodVersion || doc.Edges == nil || len(doc.Methods) != len(d.Rows) || len(doc.Readings) == 0 || doc.Strength == nil || doc.Questions == nil {
		return nil, invalidCorpus
	}
	methods := map[string]explorerFields{}
	for _, m := range doc.Methods {
		id, _ := m["id"].(string)
		if d.rows[id] == nil || methods[id] != nil {
			return nil, invalidCorpus
		}
		methods[id] = m
	}
	doc.byID = methods
	doc.questionnaires = c.questionnairePages(d, methods)
	c.analysis = &doc
	return c.analysis, nil
}

func (c *snapshot) exploreAnalysis(d *explorerData, a radarArgs) (any, bool, error) {
	doc, e := c.analysisData(d)
	if e != nil {
		return nil, false, e
	}
	methods := doc.byID
	summary := explorerFields{"vue": a.Vue, "donnees": site + "/api/radar/analyses.json", "listes": site + "/api/radar/explorer.json"}
	params := url.Values{"vue": {a.Vue}}
	if a.Date != "" {
		replay := *d
		replay.AsOf = a.Date
		d = &replay
		params.Set("date", a.Date)
	}
	items := []explorerFields{}
	limit := "Résultats publiés. Plusieurs listes peuvent interroger les mêmes personnes. Aucune probabilité ni significativité déduite."
	from := ""
	if a.Jours != nil {
		from = windowStart(d.AsOf, *a.Jours)
		summary["jours"] = *a.Jours
		summary["finTerrainDepuis"] = from
		params.Set("jours", strconv.Itoa(*a.Jours))
	}
	if a.Candidat != "" {
		summary["a"] = a.Candidat
		params.Set("a", a.Candidat)
	}
	if a.Adversaire != "" {
		summary["b"] = a.Adversaire
		params.Set("b", a.Adversaire)
	}
	if a.Enquete != "" {
		params.Set("enquete", a.Enquete)
	}
	var first []*explorerRow
	for i := range d.Rows {
		r := &d.Rows[i]
		if r.Round == "premier" && r.End >= from {
			first = append(first, r)
		}
	}
	switch a.Vue {
	case "face", "robustesse":
		var all, filtered, kept []*explorerRow
		for _, r := range first {
			if r.score(a.Candidat) == nil || r.score(a.Adversaire) == nil {
				continue
			}
			all = append(all, r)
			if r.Survey == a.Enquete || r.Institute == a.Institut || a.Ref != "" && rosterID(r) != rosterID(d.rows[a.Ref]) {
				continue
			}
			filtered = append(filtered, r)
		}
		_, groups := rowGroups(filtered)
		for _, r := range filtered {
			if a.Repetee && studyCount(groups[rosterID(r)], false) < 2 {
				continue
			}
			kept = append(kept, r)
			var list any = r
			if a.Format == "court" {
				list = explorerFields{"id": r.ID, "enquete": r.Survey, "institut": r.Institute, "fin": r.End, "publication": r.Published, "source": r.Source, "url": r.URL, "results": []*explorerScore{r.score(a.Candidat), r.score(a.Adversaire)}}
			}
			items = append(items, explorerFields{"liste": list, "ecart": scoreGap(r, a)})
		}
		if a.Vue == "robustesse" {
			summary["avant"] = pairCounts(all, a)
			summary["exclusions"] = explorerFields{"institut": a.Institut, "enquete": a.Enquete, "ref": a.Ref, "repetee": a.Repetee}
			params.Set("institut", a.Institut)
			if a.Ref != "" {
				params.Set("only", a.Ref)
			}
			if a.Repetee {
				params.Set("only", "repeated")
			}
		}
		summary["bilan"] = pairCounts(kept, a)
		if a.Format != "" {
			summary["ecarts"] = gapBounds(kept, a)
		}
		if a.Format == "court" {
			limit += " Seuls les scores A et B de chaque liste sont repris. Pour voir la liste entière, préciser format=dossier."
		}
		limit += " Écart A moins B en points. mixed indique des issues différentes dans une enquête, unknown une valeur manquante."
	case "ecarts":
		for _, e := range doc.Edges {
			if !slices.Contains(e.People, a.Candidat) || !slices.Contains(e.People, a.Adversaire) {
				continue
			}
			x, y := d.rows[e.Before], d.rows[e.After]
			if x == nil || y == nil || x.Round != "premier" || y.Round != "premier" || x.Survey == y.Survey || x.Institute != y.Institute || x.End >= y.Start || x.Published > y.Published || rosterID(x) != rosterID(y) {
				return nil, false, invalidCorpus
			}
			if y.End < from {
				continue
			}
			start, end := scoreGap(x, a), scoreGap(y, a)
			if start == nil || end == nil {
				return nil, false, invalidCorpus
			}
			items = append(items, explorerFields{"avant": x, "apres": y, "de": *start, "vers": *end, "mouvement": gapLabel(*start, *end)})
		}
		slices.SortStableFunc(items, func(x, y explorerFields) int {
			left, right := x["apres"].(*explorerRow), y["apres"].(*explorerRow)
			if left.Published != right.Published {
				return strings.Compare(right.Published, left.Published)
			}
			if left.End != right.End {
				return strings.Compare(right.End, left.End)
			}
			return strings.Compare(left.ID, right.ID)
		})
		limit += " Écarts A moins B en points, période sur la vague d’arrivée, même référence documentée pour les deux scores."
	case "origine":
		params.Set("scores", strings.Join(a.Scores, ";"))
		params.Set("tour", a.Tour)
		var hits []*explorerRow
		for i := range d.Rows {
			r := &d.Rows[i]
			if r.Round != a.Tour || !matchFigures(r, a.Scores) {
				continue
			}
			hits = append(hits, r)
			others := []string{}
			for _, s := range d.Rows {
				if r.Survey == s.Survey && r.Round == s.Round && r.ID != s.ID {
					others = append(others, s.ID)
				}
			}
			items = append(items, explorerFields{"liste": r, "methode": methods[r.ID], "autresListes": others})
		}
		summary["scores"] = a.Scores
		summary["enquetes"] = studyCount(hits, false)
		limit += " Une concordance numérique seule ne prouve pas l’origine d’une citation."
	case "instituts":
		keys, groups := rowGroups(first)
		for _, k := range keys {
			rs := groups[k]
			if studyCount(rs, true) < 2 {
				continue
			}
			details := []explorerFields{}
			for _, r := range rs {
				details = append(details, explorerFields{"liste": r, "methode": methods[r.ID]})
			}
			items = append(items, explorerFields{"listes": details, "url": site + "/radar/analyses/#vue=instituts&jours=" + strconv.Itoa(*a.Jours) + "&liste=" + url.QueryEscape(rs[0].ID)})
		}
		limit += " Comparaison à candidatures identiques. Dates, bases et libellés peuvent différer."
	case "questions":
		issues := doc.Questions[strconv.Itoa(*a.Jours)]
		if issues == nil {
			return nil, false, invalidCorpus
		}
		for _, q := range issues {
			rs, ok := d.analysisRows(q.Rows)
			if !ok || len(rs) == 0 || q.Surveys != studyCount(rs, false) || q.Source != "" && !explorerSource(q.Source) {
				return nil, false, invalidCorpus
			}
			items = append(items, explorerFields{"question": q, "preuves": proofRows(rs)})
		}
		limit += " isoler : plusieurs noms changent sans variante isolée. retrait : terrain antérieur au retrait. duel : duo non testé sur la période. inversion : documentée par un seul institut."
	case "lecture":
		for _, raw := range doc.Readings {
			var rec struct {
				ID          string
				Rows        []string
				Comparisons []analysisEdge
				Unusual     []struct{ Prior []string }
			}
			if json.Unmarshal(raw, &rec) != nil || len(rec.Rows) == 0 {
				return nil, false, invalidCorpus
			}
			if a.Enquete != "" && a.Enquete != rec.ID {
				continue
			}
			rs, ok := d.analysisRows(rec.Rows)
			if !ok || slices.ContainsFunc(rs, func(r *explorerRow) bool { return r.Survey != rec.ID }) {
				return nil, false, invalidCorpus
			}
			var prev []string
			for _, e := range rec.Comparisons {
				prev = append(prev, e.Before)
			}
			for _, u := range rec.Unusual {
				prev = append(prev, u.Prior...)
			}
			slices.Sort(prev)
			prior, ok := d.analysisRows(slices.Compact(prev))
			if !ok {
				return nil, false, invalidCorpus
			}
			items = append(items, explorerFields{"lecture": raw, "preuves": readingProof(rs), "references": readingProof(prior), "url": site + "/radar/analyses/#vue=lecture&enquete=" + url.QueryEscape(rec.ID)})
		}
		limit += " Les identifiants de liste et de paire renvoient à explorer.json. Hors plage signifie hors des scores des 90 jours précédents à liste identique dans au moins deux enquêtes."
	case "solidite":
		params.Set("type", a.Mesure)
		summary["mesure"] = a.Mesure
		switch a.Mesure {
		case "none":
			for _, r := range first {
				if methods[r.ID]["noIntention"] != nil {
					items = append(items, explorerFields{"liste": r, "methode": methods[r.ID]})
				}
			}
		case "preference":
			raw := doc.Strength["preference"]
			if string(raw) != "null" {
				var v struct{ Source string }
				if json.Unmarshal(raw, &v) != nil || v.Source != "https://www.commission-des-sondages.fr/medias/fichiers/open/2398#page=152" {
					return nil, false, invalidCorpus
				}
				items = append(items, explorerFields{"preference": raw})
			}
		default:
			var values []json.RawMessage
			if json.Unmarshal(doc.Strength[a.Mesure], &values) != nil || values == nil || doc.Strength[a.Mesure+"Columns"] == nil {
				return nil, false, invalidCorpus
			}
			summary["colonnes"] = doc.Strength[a.Mesure+"Columns"]
			for _, raw := range values {
				var v struct {
					ID, Source   string
					Page, Sample int
				}
				if json.Unmarshal(raw, &v) != nil {
					return nil, false, invalidCorpus
				}
				r := d.rows[v.ID]
				if r == nil || r.Round != "premier" || v.Page < 1 || v.Sample < 1 || v.Source != strings.SplitN(r.Source, "#", 2)[0]+"#page="+strconv.Itoa(v.Page) {
					return nil, false, invalidCorpus
				}
				if a.Mesure == "abstention" || a.Mesure == "turnout" {
					if methods[r.ID]["registered"] != float64(v.Sample) {
						return nil, false, invalidCorpus
					}
				} else if r.Sample == nil || *r.Sample != v.Sample {
					return nil, false, invalidCorpus
				}
				items = append(items, explorerFields{"tableau": raw, "liste": r})
			}
		}
		limit = "Pourcentages. firm porte sur le choix exprimé. loyalty ventile le choix 2027 selon le vote 2022 déclaré. sample ne donne pas les effectifs par candidature. turnout et abstention portent sur les inscrits. none ne mesure pas l’abstention. preference concerne la meilleure présidence, hors intentions de vote."
	case "alertes":
		var err error
		items, err = c.analysisAlerts(d, a, summary, params)
		if err != nil {
			return nil, false, err
		}
		if a.Regle == "lead" {
			summary["actuel"] = currentLead(d, a, methods)
			if a.Format == "court" {
				limit += " Un exemple par état de périmètre. Même requête avec format=dossier pour tous les groupes."
			}
			limit += " etat et resultats décrivent le déclenchement historique v1. Pour la situation à la date d’arrêt, lire actuel (convergence-v2). Chaque périmètre exige des dernières vagues toutes favorables, au minimum indiqué. Écart A moins B en points. Ne jamais agréger les périmètres."
		}
		limit += " Rejeu aux dates de publication dans la fenêtre glissante de terrain, sauf duel (première apparition dans le corpus). Depuis filtre les déclenchements. Aucun abonnement serveur."
	}
	start := min(a.Offset, len(items))
	end := min(start+a.Limit, len(items))
	result := explorerFields{"arret": d.AsOf, "methode": d.MethodVersion, "personnes": d.names, "total": len(items), "offset": start, "resume": summary, "proches": false, "limites": limit, "url": site + "/radar/analyses/#vue=" + a.Vue}
	if a.Format == "court" && (a.Vue == "face" || a.Vue == "robustesse") {
		result["personnes"] = map[string]string{a.Candidat: d.names[a.Candidat], a.Adversaire: d.names[a.Adversaire]}
	}
	params.Del("vue")
	if len(params) > 0 {
		result["url"] = result["url"].(string) + "&" + params.Encode()
	}
	// Some rosters recur often. Keep each page bounded while retaining full evidence.
	for {
		result["resultats"] = items[start:end]
		result["suivant"] = nil
		if end < len(items) {
			result["suivant"] = end
		}
		size, err := json.Marshal(result)
		if err != nil {
			return nil, false, invalidCorpus
		}
		if len(size) < maxOutput-2048 || end <= start+1 {
			break
		}
		end--
	}
	return result, start == end && !(a.Regle == "lead" && a.Offset == 0 && summary["actuel"] != nil), nil
}
