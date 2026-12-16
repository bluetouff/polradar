package main

import (
	"fmt"
	"math"
	"net/url"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/google/jsonschema-go/jsonschema"
)

const (
	radarFind          = "radar_find_scenarios"
	radarSensitivity   = "radar_candidate_sensitivity"
	radarQualification = "radar_qualification"
	radarWatch         = "radar_watch"
	radarReplay        = "radar_replay"
	radarCompare       = "radar_compare"
	radarPageLimit     = 12
)

var radarNames = []string{radarFind, radarSensitivity, radarQualification, radarWatch, radarReplay, radarCompare}
var radarDescriptions = map[string]string{
	radarFind:          "Quelles listes ou quels duels ont été testés ? Filtrer par avec et sans. Si proches=true, lire manquants et enTrop avant de citer.",
	radarSensitivity:   "Que change une candidature dans la même enquête ? Choisir type, puis lire les écarts B moins A en points. Aucun transfert déduit.",
	radarQualification: "Où le candidat figure-t-il parmi les deux premiers ? Rangs observés, duels et écarts. topTwo nul reste indéterminé. Aucune probabilité.",
	radarWatch:         "Sondages, mode=synthese. Vues par candidat : variations (deux dates et calendrier conditionnel), indicateurs, memoire, affirmation (classement ou avance), convergence (instituts). Citations datées : vue=citations puis ref seule pour comparer à la réponse actuelle. Registre : vue=registre. Fiches, candidat facultatif : tendance à périmètre constant, genealogie des scénarios, questionnaires, duree des signaux, historique des affirmations. Détail : ref seule. resume.complet porte sur les décomptes. Si exemplesExhaustifs=false, lire la chronologie ou demander une ref pour un cas précis. Citer url, source et questionnaire de aCiter. Journal : mode=signaux. Scores : mode=analyses, vue=origine. Duels et reports : mode=parcours.",
	radarReplay:        "Qu’avait-on publié à cette date ? Distinguer la reconstitution de l’archive alors disponible (edition). Aucune causalité déduite.",
	radarCompare:       "Lire les deux listes et leurs pages sources. Passer paire.id de radar_candidate_sensitivity dans paire.",
}

type radarArgs struct {
	Question         string   `json:"question,omitempty" jsonschema:"Orientation seule en mode synthese. Indiquer uniquement la question en français pour identifier le calcul approprié. Pour obtenir des chiffres, utiliser directement les paramètres structurés."`
	Famille          string   `json:"famille,omitempty" jsonschema:"genealogie et questionnaires (les deux tests) : droite-centre, centre, gauche-hors-lfi ou gauche-hors-npa. Avec pivot en synthese : avec ou sans. comprendre : comparaisons par instituts, vagues, options, sansSerie. mouvements par evolution, configuration, indetermine. configurations par toutes, repetees, unique."`
	Pivot            string   `json:"pivot,omitempty" jsonschema:"synthese vue affirmation avec famille=avec ou sans, sans adversaire. Dans comprendre, vue configurations avec candidat, distingue les présences incertaines."`
	Avec             []string `json:"avec,omitempty" jsonschema:"Identifiants ou noms complets requis dans la liste."`
	Sans             []string `json:"sans,omitempty" jsonschema:"Identifiants ou noms complets à exclure."`
	Tour             string   `json:"tour,omitempty" jsonschema:"Tour de scrutin, premier par défaut."`
	Candidat         string   `json:"candidat,omitempty" jsonschema:"Identifiant ou nom complet, par exemple philippe."`
	Institut         string   `json:"institut,omitempty" jsonschema:"Nom de l’institut. En synthese, pour tendance, genealogie et questionnaires, toutes les pièces doivent provenir de cet institut."`
	Type             string   `json:"type,omitempty" jsonschema:"Type de changement de liste, retrait par défaut."`
	Retrait          string   `json:"retrait,omitempty" jsonschema:"Personne retirée pour un retrait isolé."`
	Paire            string   `json:"paire,omitempty" jsonschema:"Identifiant exact de la paire."`
	Mode             string   `json:"mode,omitempty" jsonschema:"synthese en priorité, sans format ni pagination. Détail en affirmation avec candidat et frequence. comprendre, analyses et parcours exigent vue. signaux attend depuis ou repere. scenarios, candidat, liste, variation exigent depuis."`
	Vue              string   `json:"vue,omitempty" jsonschema:"synthese : voir les vues dans la description de l’outil. comprendre : comparaisons, mouvements, configurations. parcours : chemins, ecarts (2e et 3e), verifier, suivi, reports, retrait, integrer. analyses : face, ecarts (A et B), robustesse, origine, instituts, lecture, solidite, questions, alertes."`
	Ref              string   `json:"ref,omitempty" jsonschema:"En synthese, envoyer ref seule. Préfixes cite- (citation), evo- (fiche), reg-, mvt-, cfg-, mem-, ou progression-<candidat>-<jours> (7, 21, 30, 90), deuxieme-<jours> (7, 30, 90). Sinon identifiant de comprendre, liste, duel ou signal."`
	Frequence        string   `json:"frequence,omitempty" jsonschema:"toujours, parfois (au moins une fois) ou jamais, notamment en vue historique. Pour affirmation sans quantificateur : constat. Présence parmi les deux premiers ou avance stricte sur adversaire."`
	Empreinte        string   `json:"empreinte,omitempty" jsonschema:"Vue integrer. Empreinte stamp avec ref pour vérifier la version citée."`
	Jours            *int     `json:"jours,omitempty" jsonschema:"Fenêtre de terrain. 30 par défaut. variations et historique acceptent uniquement 30. affirmation, questions et alertes exigent 7, 30 ou 90."`
	Adversaire       string   `json:"adversaire,omitempty" jsonschema:"Avec candidat pour affirmation, convergence, face, ecarts en analyses, alertes lead ou duel et robustesse."`
	Scores           []string `json:"scores,omitempty" jsonschema:"origine uniquement. Scores exacts sans unité, comme lisnard=23 ou 18.5."`
	Enquete          string   `json:"enquete,omitempty" jsonschema:"Identifiant d’enquête à lire, ou à écarter en robustesse."`
	Repetee          bool     `json:"repetee,omitempty" jsonschema:"Robustesse. Ne garder que les listes répétées dans des enquêtes distinctes après exclusions. Sinon ref restreint à sa liste exacte."`
	Regle            string   `json:"regle,omitempty" jsonschema:"alertes. lead avec date facultative, lire resume.actuel pour les dernières vagues et resume.etat pour l’historique. gap (2e moins 3e), duel (première apparition), claim (affirmation contredite)."`
	Seuil            float64  `json:"seuil,omitempty" jsonschema:"Pour gap, écart strictement inférieur en points, 1 par défaut."`
	Minimum          int      `json:"minimum,omitempty" jsonschema:"convergence ou lead. Nombre minimal d’instituts par périmètre comparable, 2 par défaut."`
	Mesure           string   `json:"mesure,omitempty" jsonschema:"Solidite. firm (choix), turnout (participation), abstention (dont blanc ou nul), none (sans choix), loyalty (vote 2022), preference (hors intention)."`
	Base             string   `json:"base,omitempty" jsonschema:"Horloge. Publication par défaut pour le classement, terrain pour les parcours."`
	Date             string   `json:"date,omitempty" jsonschema:"AAAA-MM-JJ, dernière publication incluse."`
	Depuis           string   `json:"depuis,omitempty" jsonschema:"AAAA-MM-JJ, première publication incluse."`
	Repere           string   `json:"repere,omitempty" jsonschema:"Mode signaux uniquement. Renvoyer resume.repere de la dernière page au relevé suivant avec le même candidat, sans expectedRevision."`
	Format           string   `json:"format,omitempty" jsonschema:"affirmation et comprendre (court par défaut) ou signaux, face, robustesse et alerte lead (dossier par défaut). court synthétise et cite les pièces. dossier développe les preuves."`
	Offset           int      `json:"offset,omitempty" jsonschema:"Valeur de suivant avec expectedRevision."`
	Limit            int      `json:"limit,omitempty" jsonschema:"Lignes par page, 6 par défaut."`
	ExpectedRevision string   `json:"expectedRevision,omitempty" jsonschema:"revisionDuSite complet de la première page."`
}

func radarSchema(name string, s *jsonschema.Schema) {
	allowed := map[string][]string{
		radarFind:          {"avec", "sans", "tour", "institut", "date", "depuis"},
		radarSensitivity:   {"candidat", "type", "retrait", "institut", "date", "depuis"},
		radarQualification: {"candidat", "institut", "date", "depuis", "base"},
		radarWatch:         {"candidat", "mode", "format", "pivot", "famille", "depuis", "date", "avec", "sans", "tour", "institut", "repere", "vue", "ref", "frequence", "empreinte", "jours", "base", "adversaire", "scores", "enquete", "repetee", "regle", "seuil", "minimum", "mesure", "question"},
		radarReplay:        {"date"},
		radarCompare:       {"paire"},
	}[name]
	for k, p := range s.Properties {
		if k != "expectedRevision" && !(name != radarCompare && (k == "offset" || k == "limit")) && !slices.Contains(allowed, k) {
			delete(s.Properties, k)
			continue
		}
		switch k {
		case "question":
			p.MinLength, p.MaxLength = jsonschema.Ptr(1), jsonschema.Ptr(400)
		case "avec", "sans":
			p.Type = "array"
			p.Types = nil
			p.MaxItems = jsonschema.Ptr(12)
			p.UniqueItems = true
			p.Items.MaxLength = jsonschema.Ptr(100)
		case "base":
			p.Enum = []any{"publication", "terrain"}
		case "tour":
			p.Enum = []any{"premier", "second"}
		case "type":
			p.Enum = []any{"retrait", "ajout", "substitution", "multiple"}
		case "famille":
			p.Enum = []any{"instituts", "vagues", "options", "sansSerie", "evolution", "configuration", "indetermine", "toutes", "repetees", "unique", "avec", "sans", "droite-centre", "centre", "gauche-hors-lfi", "gauche-hors-npa"}
		case "pivot":
			p.MaxLength = jsonschema.Ptr(100)
		case "format":
			p.Enum = []any{"court", "dossier"}
		case "mode":
			p.Enum = []any{"scenarios", "candidat", "liste", "variation", "signaux", "parcours", "analyses", "affirmation", "comprendre", "synthese"}
		case "vue":
			p.Enum = []any{"chemins", "ecarts", "verifier", "suivi", "reports", "retrait", "integrer", "face", "robustesse", "origine", "instituts", "lecture", "solidite", "questions", "alertes", "comparaisons", "mouvements", "configurations", "registre", "affirmation", "convergence", "indicateurs", "memoire", "variations", "tendance", "genealogie", "questionnaires", "duree", "historique", "citations"}
		case "scores":
			p.Type = "array"
			p.Types = nil
			p.MinItems = jsonschema.Ptr(1)
			p.MaxItems = jsonschema.Ptr(8)
			p.Items.MaxLength = jsonschema.Ptr(100)
		case "regle":
			p.Enum = []any{"lead", "gap", "claim", "duel"}
		case "mesure":
			p.Enum = []any{"firm", "turnout", "abstention", "none", "loyalty", "preference"}
		case "seuil":
			p.Enum = []any{0.5, 1, 2, 3, 5}
		case "minimum":
			p.Enum = []any{2, 3, 4}
		case "frequence":
			p.Enum = []any{"toujours", "jamais", "parfois", "constat"}
		case "ref":
			p.MaxLength = jsonschema.Ptr(160)
		case "empreinte":
			p.Pattern = "^[a-f0-9]{24}$"
		case "jours":
			p.Type = "integer"
			p.Types = nil
			p.Enum = []any{0, 7, 30, 90}
		case "repere":
			p.MinLength = jsonschema.Ptr(1)
			p.MaxLength = jsonschema.Ptr(signalMarkerLimit)
		case "depuis", "date":
			p.Format = "date"
			if name == radarWatch {
				if k == "date" {
					p.Description += " En synthese pour affirmation, convergence, memoire, variations. En historique, date du constat. Pour tendance, genealogie et questionnaires, dernière publication de chaque fiche."
				} else {
					p.Description += " En synthese vue affirmation avec candidat, comparez depuis à date (par défaut aujourd’hui dans le corpus) sur 1 à 90 jours, à fenêtre identique. En synthese, variations compare au relevé initial (7 jours avant date par défaut). historique, tendance, genealogie et questionnaires utilisent le même critère que date."
				}
			} else if name == radarQualification {
				p.Description += " Avec base=terrain, utiliser la fin du terrain."
			}
		case "limit":
			p.Minimum = jsonschema.Ptr(1.0)
			p.Maximum = jsonschema.Ptr(float64(radarPageLimit))
		case "candidat", "institut", "retrait", "paire", "adversaire", "enquete":
			p.MaxLength = jsonschema.Ptr(100)
		}
	}
	s.Required = map[string][]string{radarWatch: {"mode"}, radarQualification: {"candidat"}, radarReplay: {"date"}, radarCompare: {"paire"}}[name]
}

type explorerScore struct {
	ID     string   `json:"id"`
	Value  *float64 `json:"value"`
	Below  *float64 `json:"below"`
	Rank   *int     `json:"rank"`
	Gap    *float64 `json:"gap"`
	TopTwo *bool    `json:"topTwo"`
}
type explorerRow struct {
	ID        string          `json:"id"`
	Survey    string          `json:"survey"`
	Title     string          `json:"title"`
	Round     string          `json:"round"`
	Institute string          `json:"institute"`
	Start     string          `json:"start"`
	End       string          `json:"end"`
	Published string          `json:"published"`
	Sample    *int            `json:"sample"`
	Source    string          `json:"source"`
	Notice    string          `json:"notice"`
	URL       string          `json:"url"`
	Results   []explorerScore `json:"results"`
	Stamp     string          `json:"stamp"`
}
type explorerDelta struct {
	ID    string  `json:"id"`
	Delta float64 `json:"delta"`
}
type explorerPair struct {
	ID      string          `json:"id"`
	Kind    string          `json:"kind"`
	A       string          `json:"aId"`
	B       string          `json:"bId"`
	ANumber int             `json:"aNumber"`
	BNumber int             `json:"bNumber"`
	Removed []string        `json:"removed"`
	Added   []string        `json:"added"`
	Deltas  []explorerDelta `json:"deltas"`
	URL     string          `json:"url"`
}
type explorerChange struct {
	ID    string  `json:"id"`
	A     string  `json:"aId"`
	B     string  `json:"bId"`
	Delta float64 `json:"delta"`
	URL   string  `json:"url"`
}
type explorerEvent struct {
	Title     string `json:"title"`
	Date      string `json:"date"`
	DateKind  string `json:"dateKind"`
	Category  string `json:"category"`
	Published string `json:"published"`
	Status    string `json:"status"`
	Source    string `json:"source"`
}
type explorerArchive struct {
	ID           string         `json:"id"`
	AsOf         string         `json:"asOf"`
	Available    string         `json:"available"`
	Availability string         `json:"availability"`
	URL          string         `json:"url"`
	Counts       map[string]int `json:"counts"`
}
type explorerData struct {
	Version                                       int
	SourceCommit, AsOf, MethodVersion, EventStart string
	People                                        []struct{ ID, Name string }
	Rows                                          []explorerRow
	Pairs                                         []explorerPair
	Changes                                       []explorerChange
	Events                                        []explorerEvent
	Archives                                      []explorerArchive
	rows                                          map[string]*explorerRow
	names                                         map[string]string
}

func (r *explorerRow) score(id string) *explorerScore {
	for i := range r.Results {
		if r.Results[i].ID == id {
			return &r.Results[i]
		}
	}
	return nil
}

func validExplorerDay(day string) bool {
	_, err := time.Parse(time.DateOnly, day)
	return err == nil
}

func explorerSource(raw string) bool {
	u, e := url.Parse(raw)
	return e == nil && u.Scheme == "https" && u.Hostname() != "" && u.User == nil
}

// The generated document is pinned to the same immutable directory as the
// rest of this snapshot. Never consult the live site to fill missing data.
func (c *snapshot) radarExplorer() (*explorerData, error) {
	c.extraMu.Lock()
	defer c.extraMu.Unlock()
	if c.explorer != nil {
		return c.explorer, nil
	}
	d := new(explorerData)
	if readData(filepath.Join(c.root, "api", "radar", "explorer.json"), 4<<20, d) != nil || d.Version != 1 || d.SourceCommit != c.commit || !validExplorerDay(d.AsOf) || len(d.Rows) == 0 || d.MethodVersion == "" {
		return nil, invalidCorpus
	}
	d.names = map[string]string{}
	for _, p := range d.People {
		if p.ID == "" || p.Name == "" || d.names[p.ID] != "" {
			return nil, invalidCorpus
		}
		d.names[p.ID] = p.Name
	}
	d.rows = map[string]*explorerRow{}
	for i := range d.Rows {
		r := &d.Rows[i]
		if r.ID == "" || d.rows[r.ID] != nil || !validExplorerDay(r.Published) || r.Published > d.AsOf || !validExplorerDay(r.Start) || !validExplorerDay(r.End) || r.Start > r.End || r.End > r.Published || !explorerSource(r.Source) || !explorerSource(r.Notice) || r.URL != "/sondages/#enquete="+r.ID || len(r.Results) < 2 || r.Round != "premier" && r.Round != "second" {
			return nil, invalidCorpus
		}
		for j, s := range r.Results {
			if d.names[s.ID] == "" || r.score(s.ID) != &r.Results[j] || s.Value != nil && (*s.Value < 0 || *s.Value > 100 || s.Below != nil) {
				return nil, invalidCorpus
			}
		}
		r.URL = site + r.URL
		d.rows[r.ID] = r
	}
	for i := range d.Pairs {
		p := &d.Pairs[i]
		a, b := d.rows[p.A], d.rows[p.B]
		if a == nil || b == nil || a.Survey != b.Survey || a.Round != "premier" || b.Round != "premier" || p.URL != "/radar/enquetes/"+a.Survey+"/#"+p.ID {
			return nil, invalidCorpus
		}
		for _, v := range p.Deltas {
			x, y := a.score(v.ID), b.score(v.ID)
			if x == nil || y == nil || x.Value == nil || y.Value == nil || math.Abs(*y.Value-*x.Value-v.Delta) > 1e-8 {
				return nil, invalidCorpus
			}
		}
		p.URL = site + p.URL
	}
	for i := range d.Changes {
		v := &d.Changes[i]
		a, b := d.rows[v.A], d.rows[v.B]
		if a == nil || b == nil || a.Institute != b.Institute || a.End >= b.Start || a.Round != b.Round || !strings.HasPrefix(v.URL, "/radar/suivre/") {
			return nil, invalidCorpus
		}
		x, y := a.score(v.ID), b.score(v.ID)
		if x == nil || y == nil || x.Value == nil || y.Value == nil || math.Abs(*y.Value-*x.Value-v.Delta) > 1e-8 {
			return nil, invalidCorpus
		}
		v.URL = site + v.URL
	}
	for i := range d.Archives {
		a := &d.Archives[i]
		if !validExplorerDay(a.AsOf) || !validExplorerDay(a.Available) || a.URL != "/radar/editions/"+a.ID+"/" {
			return nil, invalidCorpus
		}
		a.URL = site + a.URL
	}
	for _, e := range d.Events {
		if !explorerSource(e.Source) || !validExplorerDay(e.Published) || !validExplorerDay(e.Date) {
			return nil, invalidCorpus
		}
	}
	c.explorer = d
	return d, nil
}

func (d *explorerData) person(raw string) string {
	if d.names[raw] != "" {
		return raw
	}
	for id, name := range d.names {
		if normalize(raw) == normalize(name) {
			return id
		}
	}
	return ""
}
func (d *explorerData) filters(tool string, a *radarArgs) bool {
	if tool == radarWatch && a.Mode == "synthese" {
		return d.summaryFilters(a)
	}
	if a.Question != "" {
		return false
	}
	if (a.Pivot != "" || a.Famille != "") && (tool != radarWatch || a.Mode != "comprendre") {
		return false
	}
	analysisFormat := a.Mode == "analyses" && (a.Vue == "face" || a.Vue == "robustesse" || a.Vue == "alertes" && a.Regle == "lead")
	if a.Format != "" && (tool != radarWatch || !analysisFormat && !slices.Contains([]string{"comprendre", "affirmation", "signaux"}, a.Mode) || a.Format != "court" && a.Format != "dossier") {
		return false
	}
	if a.Repere != "" && (tool != radarWatch || a.Mode != "signaux") {
		return false
	}
	if a.Offset < 0 || a.Offset > maxPageOffset || a.Offset > 0 && a.ExpectedRevision == "" || a.Limit < 0 || a.Limit > radarPageLimit || len(a.Avec) > 12 || len(a.Sans) > 12 {
		return false
	}
	if a.Limit == 0 {
		a.Limit = 6
	}
	for _, key := range []*string{&a.Candidat, &a.Retrait} {
		if *key != "" {
			*key = d.person(*key)
			if *key == "" {
				return false
			}
		}
	}
	seen := map[string]bool{}
	for _, list := range [][]string{a.Avec, a.Sans} {
		for i, s := range list {
			id := d.person(s)
			if id == "" || seen[id] {
				return false
			}
			seen[id] = true
			list[i] = id
		}
	}
	if tool == radarWatch && (a.Mode == "affirmation" || a.Mode == "comprendre") {
		return d.readingFilters(a)
	}
	if tool == radarWatch && a.Mode == "analyses" {
		return d.analysisFilters(a)
	}
	if a.Adversaire != "" || a.Enquete != "" || a.Regle != "" || a.Scores != nil || a.Seuil != 0 || a.Minimum != 0 || a.Repetee || a.Mesure != "" {
		return false
	}
	if tool == radarWatch && a.Mode == "parcours" {
		return d.pathFilters(a)
	}
	if a.Vue != "" || a.Ref != "" || a.Frequence != "" || a.Empreinte != "" || a.Jours != nil {
		return false
	}
	earliest := d.Rows[len(d.Rows)-1].Published
	if a.Base != "" && (tool != radarQualification || a.Base != "terrain" && a.Base != "publication") {
		return false
	}
	if a.Base == "terrain" {
		for i := range d.Rows {
			earliest = min(earliest, d.Rows[i].End)
		}
	}
	for _, day := range []string{a.Date, a.Depuis} {
		if day != "" && (!validExplorerDay(day) || day > d.AsOf || day < earliest) {
			return false
		}
	}
	if a.Date != "" && a.Depuis > a.Date {
		return false
	}
	if a.Institut != "" {
		i := slices.IndexFunc(d.Rows, func(r explorerRow) bool { return normalize(r.Institute) == normalize(a.Institut) })
		if i < 0 {
			return false
		}
		a.Institut = d.Rows[i].Institute
	}
	if a.Tour != "" && a.Tour != "premier" && a.Tour != "second" {
		return false
	}
	switch tool {
	case radarWatch:
		if a.Mode == "signaux" {
			return (a.Depuis != "" || a.Repere != "") && a.Date == "" && a.Tour == "" && a.Institut == "" && len(seen) == 0
		}
		if a.Depuis == "" {
			return false
		}
		if a.Mode == "scenarios" {
			return a.Candidat == ""
		}
		return slices.Contains([]string{"liste", "variation", "candidat"}, a.Mode) && a.Candidat != "" && len(seen) == 0 && a.Tour == "" && a.Institut == ""
	case radarCompare:
		return a.Paire != "" && slices.ContainsFunc(d.Pairs, func(p explorerPair) bool { return p.ID == a.Paire })
	case radarReplay:
		return a.Date != ""
	case radarQualification:
		return a.Candidat != ""
	case radarSensitivity:
		if a.Type == "" {
			a.Type = "retrait"
		}
		return slices.Contains([]string{"retrait", "ajout", "substitution", "multiple"}, a.Type) && (a.Retrait == "" || a.Type == "retrait")
	case radarFind:
		return true
	}
	return false
}

func (a radarArgs) matches(r *explorerRow) bool {
	day := r.Published
	if a.Base == "terrain" {
		day = r.End
	}
	return (a.Date == "" || day <= a.Date) && day >= a.Depuis && (a.Institut == "" || r.Institute == a.Institut)
}

type explorerFields map[string]any

func (d *explorerData) find(a radarArgs, summary explorerFields, near bool) []explorerFields {
	results := []explorerFields{}
	if a.Tour == "" {
		a.Tour = "premier"
	}
	closest := len(a.Avec) + len(a.Sans) + 1
	for i := range d.Rows {
		r := &d.Rows[i]
		if r.Round != a.Tour || !a.matches(r) {
			continue
		}
		if r.score("sonde-le-pen-ou-bardella") != nil && (slices.Contains(a.Avec, "lepen") || slices.Contains(a.Sans, "lepen") || slices.Contains(a.Avec, "bardella") || slices.Contains(a.Sans, "bardella")) {
			continue
		}
		missing, extra := []string{}, []string{}
		for _, id := range a.Avec {
			if r.score(id) == nil {
				missing = append(missing, id)
			}
		}
		for _, id := range a.Sans {
			if r.score(id) != nil {
				extra = append(extra, id)
			}
		}
		distance := len(missing) + len(extra)
		if distance > closest || !near && distance > 0 {
			continue
		}
		if distance < closest {
			results = results[:0]
			closest = distance
		}
		results = append(results, explorerFields{"scenario": r, "manquants": missing, "enTrop": extra})
	}
	surveys := map[string]map[string]bool{}
	for _, v := range results {
		r := v["scenario"].(*explorerRow)
		if surveys[r.Institute] == nil {
			surveys[r.Institute] = map[string]bool{}
		}
		surveys[r.Institute][r.Survey] = true
	}
	counts := map[string]int{}
	for inst, ids := range surveys {
		counts[inst] = len(ids)
	}
	summary["enquetesParInstitut"] = counts
	summary["proches"] = len(results) > 0 && closest != 0
	return results
}

func (d *explorerData) qualify(a radarArgs, summary explorerFields) []explorerFields {
	results := []explorerFields{}
	best, worst, top, known := 0, 0, 0, 0
	surveys := map[string]bool{}
	opponents := map[string]int{}
	crossings := []string{}
	for i := range d.Rows {
		r := &d.Rows[i]
		s := r.score(a.Candidat)
		if s == nil || !a.matches(r) {
			continue
		}
		if r.Round == "second" {
			for _, o := range r.Results {
				if o.ID != a.Candidat {
					opponents[o.ID]++
				}
			}
			continue
		}
		surveys[r.Survey] = surveys[r.Survey] || s.TopTwo != nil && *s.TopTwo
		if s.Rank != nil {
			if best == 0 || *s.Rank < best {
				best = *s.Rank
			}
			worst = max(worst, *s.Rank)
		}
		if s.TopTwo != nil {
			known++
			if *s.TopTwo {
				top++
			}
		}
		results = append(results, explorerFields{"score": s, "scenario": r})
	}
	for _, p := range d.Pairs {
		x, y := d.rows[p.A], d.rows[p.B]
		l, r := x.score(a.Candidat), y.score(a.Candidat)
		if a.matches(x) && a.matches(y) && l != nil && r != nil && l.TopTwo != nil && r.TopTwo != nil && *l.TopTwo != *r.TopTwo {
			crossings = append(crossings, p.ID)
		}
	}
	if best > 0 {
		summary["meilleurRang"] = best
		summary["pireRang"] = worst
	}
	qualified := 0
	for _, yes := range surveys {
		if yes {
			qualified++
		}
	}
	summary["enquetesTestees"] = len(surveys)
	summary["enquetesDeuxPremiers"] = qualified
	summary["base"] = "publication"
	if a.Base == "terrain" {
		summary["base"] = a.Base
	}
	summary["deuxPremiers"] = top
	summary["tranches"] = known
	summary["indecis"] = len(results) - known
	summary["franchissements"] = crossings
	summary["duelsParAdversaire"] = opponents
	return results
}

func (d *explorerData) compare(tool string, a radarArgs, summary explorerFields) []explorerFields {
	results := []explorerFields{}
	maxima := map[string]float64{}
	counts := map[string]int{}
	for _, p := range d.Pairs {
		x, y := d.rows[p.A], d.rows[p.B]
		if !a.matches(x) || !a.matches(y) {
			continue
		}
		if tool == radarCompare && p.ID != a.Paire {
			continue
		}
		if tool == radarWatch && !slices.Contains(p.Removed, a.Candidat) && !slices.Contains(p.Added, a.Candidat) {
			continue
		}
		if tool == radarSensitivity && (p.Kind != a.Type || a.Retrait != "" && !slices.Contains(p.Removed, a.Retrait)) {
			continue
		}
		match := explorerFields{"paire": p, "a": x, "b": y}
		for _, delta := range p.Deltas {
			if tool == radarSensitivity && a.Candidat != "" && delta.ID != a.Candidat {
				continue
			}
			counts[delta.ID]++
			maxima[delta.ID] = max(maxima[delta.ID], math.Abs(delta.Delta))
			if delta.ID == a.Candidat {
				match["ecartPoints"] = delta.Delta
			}
		}
		if tool == radarSensitivity && a.Candidat != "" && match["ecartPoints"] == nil {
			continue
		}
		results = append(results, match)
	}
	summary["comparaisonsParCandidat"] = counts
	summary["maximumAbsoluPoints"] = maxima
	return results
}

func (d *explorerData) replay(a radarArgs, summary explorerFields) []explorerFields {
	results := []explorerFields{}
	for i := range d.Rows {
		r := &d.Rows[i]
		if a.matches(r) {
			results = append(results, explorerFields{"scenario": r})
		}
	}
	summary["edition"] = nil
	for _, archive := range d.Archives {
		if archive.Available <= a.Date && archive.AsOf <= a.Date {
			summary["edition"] = archive
			break
		}
	}
	date, _ := time.Parse(time.DateOnly, a.Date)
	start := date.AddDate(0, 0, -6).Format(time.DateOnly)
	events := []explorerEvent{}
	for _, e := range d.Events {
		if e.Date >= start && e.Date <= a.Date && e.Published <= a.Date {
			events = append(events, e)
		}
	}
	summary["debutCouvertureEvenements"] = d.EventStart
	summary["evenements"] = events
	return results
}

func (d *explorerData) watch(a radarArgs, summary explorerFields) []explorerFields {
	switch a.Mode {
	case "scenarios":
		return d.find(a, summary, false)
	case "liste":
		return d.compare(radarWatch, a, summary)
	case "variation":
		results := []explorerFields{}
		for _, v := range d.Changes {
			x, y := d.rows[v.A], d.rows[v.B]
			if v.ID == a.Candidat && math.Abs(v.Delta) > 2 && a.matches(y) && x.Published <= y.Published {
				results = append(results, explorerFields{"variation": v, "a": x, "b": y})
			}
		}
		slices.SortStableFunc(results, func(x, y explorerFields) int {
			return strings.Compare(y["b"].(*explorerRow).Published, x["b"].(*explorerRow).Published)
		})
		return results
	default:
		results := []explorerFields{}
		for i := range d.Rows {
			r := &d.Rows[i]
			if a.matches(r) && r.score(a.Candidat) != nil {
				results = append(results, explorerFields{"scenario": r})
			}
		}
		return results
	}
}

// These hints are only used after the authoritative filters reject a call.
// Never interpolate user input or a private tracking marker in the reply.
func radarCorrection(tool string, a radarArgs) string {
	switch {
	case a.Offset > 0 && a.ExpectedRevision == "":
		return "À la suite de la première page, passez suivant dans offset et revisionDuSite dans expectedRevision. Sinon, omettez offset."
	case tool == radarCompare:
		return "Récupérez paire.id dans radar_candidate_sensitivity et renvoyez-le dans paire avec la même révision."
	case tool == radarFind:
		return "Vérifiez les dates de publication et les identifiants dans personnes. Chaque nom ne peut apparaître qu’une fois entre avec et sans."
	case tool == radarSensitivity:
		return "Choisissez un type de changement. Seul type=retrait accepte retrait. candidat désigne la personne présente dans les deux listes."
	case tool == radarQualification:
		return "Donnez un candidat de personnes et une période couverte, par publication ou fin de terrain."
	case tool == radarReplay:
		return "Choisissez une date de publication comprise entre le début du corpus et la date d’arrêt, au format AAAA-MM-JJ."
	}
	switch a.Mode {
	case "synthese":
		if a.Vue == "variations" {
			return "Indiquez candidat et éventuellement depuis et date (AAAA-MM-JJ), dans l’ordre et dans la période publiée. La fenêtre de chaque relevé est fixée à 30 jours. Omettez les autres filtres."
		}
		if evolutionSection(a.Vue) != "" || strings.HasPrefix(a.Ref, "evo-") {
			return "Donnez une vue et éventuellement candidat. historique accepte frequence, genealogie et questionnaires acceptent famille. institut filtre tendance, genealogie et questionnaires. Omettez les dates pour duree. Pour une fiche précise, envoyez uniquement mode=synthese et ref."
		}
		return "Choisissez registre ou une ref, affirmation avec candidat, convergence avec candidat et adversaire, indicateurs ou memoire avec candidat. Omettez format, limit et offset. Pour une orientation, passez uniquement mode=synthese et question."
	case "affirmation":
		return "Donnez candidat, frequence (constat, toujours, parfois ou jamais) et éventuellement un adversaire distinct pour l’avance stricte. Fenêtre de 7, 30 ou 90 jours, sans vue ni date."
	case "comprendre":
		return "Donnez vue (comparaisons, mouvements ou configurations), éventuellement candidat et ref du résultat. La période couvre les 30 derniers jours de terrain."
	case "signaux":
		return "Pour le journal, donnez depuis et éventuellement candidat. À la reprise, renvoyez repere avec le même candidat, sans date de fin."
	case "scenarios":
		return "Indiquez depuis. Pour les noms, utilisez avec et sans. Pour toutes les dates, utilisez radar_find_scenarios."
	case "candidat", "liste", "variation":
		return "Indiquez depuis et candidat. Seule la borne date peut compléter ces filtres dans ce mode."
	case "parcours":
		switch a.Vue {
		case "ecarts":
			return "Pour les 2e et 3e scores, utilisez jours, base ou institut. Pour deux noms, passez en mode=analyses avec candidat et adversaire."
		case "verifier":
			return "Indiquez candidat et frequence (constat, toujours, parfois ou jamais). La fenêtre se règle avec jours et base."
		case "integrer":
			return "Renvoyez ensemble ref et empreinte du graphique ou omettez les deux pour découvrir les références."
		case "reports":
			return "Donnez dans ref l’identifiant d’un duel de second tour ou omettez ref pour découvrir les duels."
		case "retrait":
			return "Pour retirer des noms avec sans, indiquez dans ref une liste de premier tour qui les contient."
		}
		return "Choisissez une vue de parcours. Omettez les dates, les scores et les arguments d’analyse."
	case "analyses":
		if a.Date != "" && (a.Vue != "alertes" || a.Regle != "lead") {
			return "Seule la règle lead accepte date dans les analyses. Pour compter les périmètres à date, utilisez mode=synthese et vue=convergence. Pour les publications à date, utilisez radar_replay."
		}
		switch a.Vue {
		case "origine":
			return "Donnez seulement scores et, si nécessaire, tour. Exemple sans unité avec scores=[\"lisnard=23\",\"18.5\"]."
		case "face", "robustesse", "ecarts":
			return "Fournissez candidat et adversaire distincts, avec jours. Pour les 2e et 3e scores, utilisez mode=parcours et vue=ecarts."
		case "lecture":
			return "Reprenez scenario.survey de radar_find_scenarios dans enquete ou omettez enquete pour lire les dernières publications."
		case "alertes":
			switch a.Regle {
			case "gap":
				return "Pour gap, indiquez un seuil strict en points et omettez les candidats. Réglez la fenêtre avec jours (7, 30 ou 90)."
			case "lead":
				return "Donnez candidat et adversaire distincts, minimum de 2 à 4 et jours parmi 7, 30 ou 90. depuis filtre l’historique jusqu’à date, au plus tard à l’arrêt du Radar."
			case "claim":
				return "Pour claim, donnez candidat et frequence (constat, toujours, parfois ou jamais), sans adversaire."
			case "duel":
				return "Pour le premier duel publié, indiquez candidat et adversaire distincts et omettez les seuils."
			}
			return "Précisez regle parmi lead, gap, duel ou claim."
		case "solidite":
			return "Indiquez mesure pour choisir le tableau, sans candidat ni fenêtre temporelle."
		case "questions", "instituts":
			return "Choisissez seulement la fenêtre jours (7, 30 ou 90)."
		}
	}
	return "Vérifiez les couples mode et vue dans tools/list pour radar_watch."
}

func (c *snapshot) explore(tool string, a radarArgs) (any, bool, error) {
	if err := c.checkRevision(a.ExpectedRevision); err != nil {
		return nil, false, err
	}
	d, err := c.radarExplorer()
	if err != nil {
		return nil, false, err
	}
	if !d.filters(tool, &a) {
		return nil, false, fmt.Errorf("%w %s", errFilter, radarCorrection(tool, a))
	}
	if tool == radarWatch && a.Mode == "synthese" {
		return c.radarSummary(d, a)
	}
	if tool == radarWatch && a.Mode == "affirmation" {
		doc, e := c.analysisData(d)
		if e != nil {
			return nil, false, e
		}
		return d.affirmation(a, doc)
	}
	if tool == radarWatch && a.Mode == "comprendre" {
		return c.understand(d, a)
	}
	if tool == radarWatch && a.Mode == "analyses" {
		return c.exploreAnalysis(d, a)
	}
	if tool == radarWatch && a.Mode == "parcours" {
		return c.explorePaths(d, a)
	}
	if tool == radarWatch && a.Mode == "signaux" {
		return c.exploreSignals(d, a)
	}
	summary := explorerFields{}
	var items []explorerFields
	view, limit := "scenarios", "Les listes proches ne sont pas des réponses exactes. Seuls les scores publiés sont présentés."
	switch tool {
	case radarFind:
		items = d.find(a, summary, true)
	case radarQualification:
		view = "classement"
		items = d.qualify(a, summary)
		limit = "gap mesure l’écart en points au deuxième score. topTwo nul indique une égalité à la limite ou un classement incertain. Ces décomptes ne sont pas des probabilités."
	case radarSensitivity, radarCompare:
		view = "sensibilite"
		items = d.compare(tool, a, summary)
		limit = "Écarts B moins A en points pour les scores exacts communs. Aucun transfert de voix ni effet causal ne peut être déduit."
	case radarWatch:
		view = "veille"
		items = d.watch(a, summary)
		if a.Mode == "scenarios" {
			view = "scenarios"
		}
		limit = "Veille sans état depuis la date incluse. Variation absolue supérieure à deux points entre vagues comparables. Les changements de liste sont observés au sein d’une enquête."
	case radarReplay:
		view = "date"
		items = d.replay(a, summary)
		limit = "Reconstitution à partir des publications du corpus actuel, corrections comprises. Seule edition désigne une archive alors disponible. Les dates ne prouvent aucun lien causal."
	}
	params := url.Values{"vue": {view}}
	for k, v := range map[string]string{"candidat": a.Candidat, "type": a.Type, "retrait": a.Retrait, "institut": a.Institut, "tour": a.Tour, "date": a.Date, "depuis": a.Depuis, "avec": strings.Join(a.Avec, ","), "sans": strings.Join(a.Sans, ",")} {
		if v != "" {
			params.Set(k, v)
		}
	}
	if view == "veille" {
		params.Set("mode", a.Mode)
	}
	link := site + "/radar/explorer/#" + params.Encode()
	if a.Base == "terrain" {
		link = site + "/radar/signaux/#vue=carte&candidat=" + url.QueryEscape(a.Candidat)
	}
	if tool == radarCompare {
		link = items[0]["paire"].(explorerPair).URL
	}
	total := len(items)
	start := min(a.Offset, total)
	end := min(total, start+a.Limit)
	var next *int
	if end < total {
		next = &end
	}
	return explorerFields{"arret": d.AsOf, "methode": d.MethodVersion, "personnes": d.names, "total": total, "offset": start, "suivant": next, "resultats": items[start:end], "resume": summary, "proches": summary["proches"] == true, "limites": limit, "url": link}, start == end, nil
}
