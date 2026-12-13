package main

import (
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"
)

func variationFixture() (*snapshot, *explorerData) {
	yes, no := true, false
	d := &explorerData{AsOf: "2026-03-08", names: map[string]string{"a": "Alice", "b": "Béatrice", collective: "Groupe"}, rows: map[string]*explorerRow{}}
	doc := &analysisDocument{questionnaires: map[string]string{}}
	for _, v := range []struct {
		id, end, published string
		top                *bool
	}{
		{"ancien", "2026-01-01", "2026-01-03", &yes},
		{"transitoire", "2026-01-04", "2026-01-04", &no},
		{"tardif", "2026-01-06", "2026-02-05", &yes},
		{"incertain", "2026-02-01", "2026-02-01", nil},
		{"second", "2026-02-01", "2026-02-02", &yes},
		{"suivant", "2026-02-01", "2026-02-02", &no},
		{"futur", "2026-02-02", "2026-03-03", &yes},
	} {
		r := explorerRow{ID: v.id, Survey: v.id, Round: "premier", Start: v.end, End: v.end, Published: v.published, Results: []explorerScore{{ID: "a", TopTwo: v.top}}}
		if v.id == "second" {
			r.Round = "second"
		}
		d.Rows = append(d.Rows, r)
		d.rows[v.id] = &r
		doc.questionnaires[v.id] = "https://example.org/#page=1"
	}
	return &snapshot{analysis: doc, explorer: d}, d
}

func TestRadarVariationWindows(t *testing.T) {
	c, d := variationFixture()
	query := func(from, to string) explorerFields {
		t.Helper()
		value, _, err := c.explore(radarWatch, radarArgs{Mode: "synthese", Vue: "variations", Candidat: "Alice", Depuis: from, Date: to})
		if err != nil {
			t.Fatal(err)
		}
		page := value.(explorerFields)
		if page["arret"] != to || page["suivant"] != nil {
			t.Fatal("Borne historique ou pagination incorrecte")
		}
		for _, p := range page["aCiter"].([]explorerFields) {
			if p["publication"].(string) > to || p["debut"].(string) > p["fin"].(string) || d.rows[p["id"].(string)].Round != "premier" {
				t.Fatal("Témoin non disponible à cette date")
			}
		}
		return page["resume"].(explorerFields)
	}
	first := query("", "2026-01-03")
	if first["depuis"] != "2026-01-03" || first["cause"] != "inchange" || first["conserves"].(variationCount).Yes != 1 {
		t.Fatal("Borne initiale")
	}
	expiry := query("2026-01-30", "2026-01-31")
	if expiry["cause"] != "sorties" || expiry["avant"].(variationCount).State != "variable" || expiry["apres"].(variationCount).State != "jamais" || expiry["sortis"].(variationCount).Yes != 1 || expiry["entrants"].(variationCount).Total != 0 {
		t.Fatal("Sortie à J+30 attribuée à une enquête")
	}
	long := query("2026-01-03", "2026-02-05")
	if long["cause"] != "mixte" || long["passagers"].(variationCount).No != 1 || long["horsFenetre"].(variationCount).Yes != 1 || long["entrants"].(variationCount).Unknown != 1 || long["apres"].(variationCount).State != "indetermine" {
		t.Fatal("Distinction des entrées, sorties et publications tardives")
	}
	events := long["calendrier"].([]explorerFields)
	if len(events) != 1 || events[0]["date"] != "2026-03-03" || events[0]["sortis"].(variationCount).Total != 2 || events[0]["apres"].(variationCount).State != "absent" || events[0]["changementEtat"] != true {
		t.Fatal("Une publication future a été utilisée pour le calendrier")
	}
	delete(c.analysis.questionnaires, "ancien")
	if _, _, err := c.explore(radarWatch, radarArgs{Mode: "synthese", Vue: "variations", Candidat: "a", Date: "2026-01-03"}); !errors.Is(err, invalidCorpus) {
		t.Fatal("Questionnaire manquant ignoré")
	}
}

func TestRadarEvolutionFilters(t *testing.T) {
	_, d := variationFixture()
	for _, a := range []radarArgs{
		{Vue: "variations"}, {Vue: "variations", Candidat: "b"}, {Vue: "variations", Candidat: "a", Depuis: "2026-03-09"}, {Vue: "variations", Candidat: "a", Depuis: "2026-01-02"},
		{Vue: "variations", Candidat: "a", Date: "2026-02-30"}, {Vue: "variations", Candidat: "a", Depuis: "2026-02-04", Date: "2026-02-01"},
		{Vue: "variations", Candidat: "a", Frequence: "toujours"}, {Vue: "variations", Candidat: "a", Famille: "centre"}, {Vue: "variations", Candidat: "a", Ref: "mem-a"},
		{Vue: "historique", Frequence: "constat"}, {Vue: "genealogie", Famille: "avec"}, {Vue: "duree", Depuis: "2026-01-10"},
		{Vue: "tendance", Ref: "evo-inconnue"}, {Ref: "evo-inconnue", Candidat: "a"}, {Vue: "memoire", Candidat: "a", Depuis: "2026-01-18"},
		{Question: "Quels tests sortent ?", Depuis: "2026-01-03"},
	} {
		a.Mode = "synthese"
		if d.filters(radarWatch, &a) {
			t.Fatalf("Filtres acceptés à tort %+v", a)
		}
	}
	for question, view := range map[string]string{
		"Pourquoi le Radar change entre deux dates ?": "variations",
		"Quelle tendance à périmètre constant ?":      "tendance",
		"Généalogie des scénarios":                    "genealogie",
		"Comparer les questionnaires":                 "questionnaires",
		"Durée de vie des signaux":                    "duree",
		"Historique des affirmations":                 "historique",
	} {
		got := d.summaryRoute(question)["resultats"].([]explorerFields)
		if len(got) != 1 || got[0]["vue"] != view {
			t.Errorf("%s %v", question, got)
		}
	}
}

func TestRadarHistoricalEntry(t *testing.T) {
	c, d := variationFixture()
	f := radarEvolution{Theme: "historique", Cle: "a:parfois:2026-01-31", Observation: "2026-01-31", Frequence: "parfois", Date: "2026-01-04", Candidats: []string{"a"}, Preuves: []string{"ancien", "transitoire"}, Etat: "contredit", Titre: "Affirmation", Constat: "Constat", Limite: "Limite"}
	f.ID = readingID("evo", f.Theme, f.Cle)
	if !f.valid(d, c.analysis) || f.cause != "expiration" || f.counts.Total != 1 || !f.matches(radarArgs{Vue: "historique", Depuis: f.Observation}) || f.matches(radarArgs{Vue: "historique", Date: f.Date}) {
		t.Fatal("Dates de publication et de constat confondues")
	}
	for _, edit := range []func(*radarEvolution){
		func(x *radarEvolution) { x.ID = "evo-abc" },
		func(x *radarEvolution) { x.Date = x.Observation },
		func(x *radarEvolution) { x.Etat = "verifie" },
		func(x *radarEvolution) { x.Preuves = []string{"ancien", "ancien"} },
		func(x *radarEvolution) { x.Preuves = []string{"second"} },
		func(x *radarEvolution) { x.Limite = "https://example.org" },
		func(x *radarEvolution) { x.Constat = "<div>" },
		func(x *radarEvolution) {
			x.Observation = "2026-01-30"
			x.Cle = "a:parfois:" + x.Observation
			x.ID = readingID("evo", x.Theme, x.Cle)
		},
	} {
		changed := f
		edit(&changed)
		if changed.valid(d, c.analysis) {
			t.Error("Fiche altérée acceptée")
		}
	}
}

func TestRadarSharedDiscovery(t *testing.T) {
	h := protocol(&store{root: fixture(t)}, openUsage(t.TempDir(), time.Now()))
	listed := rpc(h, "tools/list", map[string]any{})
	var reply struct {
		Result struct {
			Tools []struct {
				Name        string
				InputSchema struct {
					Properties map[string]struct{ Enum []any }
				}
			}
		}
	}
	if listed.Code != 200 || listed.Body.Len() >= 90<<10 || json.Unmarshal(listed.Body.Bytes(), &reply) != nil || len(reply.Result.Tools) != len(toolNames) {
		t.Fatalf("Découverte en %d octets", listed.Body.Len())
	}
	for _, tool := range reply.Result.Tools {
		if tool.Name != radarWatch {
			continue
		}
		for _, view := range []string{"variations", "tendance", "genealogie", "questionnaires", "duree", "historique"} {
			if !slices.Contains(tool.InputSchema.Properties["vue"].Enum, any(view)) {
				t.Fatal("Vue absente", view)
			}
		}
		return
	}
	t.Fatal("Outil de veille absent")
}

func TestPublishedRadarEvolutions(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		if v, _, err := c.explore(radarWatch, radarArgs{Mode: "synthese", Vue: "duree"}); v != nil || !errors.Is(err, invalidCorpus) {
			t.Fatal("Aucune fiche avant le Radar")
		}
		return
	}
	d, err := c.radarExplorer()
	if err != nil {
		t.Fatal(err)
	}
	analysis, err := c.analysisData(d)
	if err != nil {
		t.Fatal(err)
	}
	doc, err := c.evolutionData(d, analysis)
	if err != nil || len(doc.Fiches) == 0 {
		t.Fatal("Export des évolutions", err)
	}
	totals := map[string]int{}
	largest := 0
	for _, f := range doc.Fiches {
		totals[f.Theme]++
		v, empty, err := c.explore(radarWatch, radarArgs{Mode: "synthese", Ref: f.ID, ExpectedRevision: d.SourceCommit})
		if err != nil || empty {
			t.Fatalf("Fiche %s inaccessible %v", f.ID, err)
		}
		page := v.(explorerFields)
		if page["total"] != 1 || page["url"] != f.link(d) || page["resume"].(explorerFields)["vue"] != f.Theme || len(page["aCiter"].([]explorerFields)) != len(f.Preuves) {
			t.Fatal("Fiche ou pièces incomplètes", f.ID)
		}
		for i, p := range page["aCiter"].([]explorerFields) {
			id := f.Preuves[i]
			r := d.rows[id]
			if p["id"] != id || p["source"] != r.Source || p["questionnaire"] != analysis.questionnaires[id] || p["publication"] != r.Published || p["debut"] != r.Start || p["fin"] != r.End {
				t.Fatal("Citation divergente", f.ID)
			}
		}
		raw, err := json.Marshal(c.envelope(page, empty))
		if err != nil || len(raw) > maxOutput {
			t.Fatal("Fiche trop grande", f.ID)
		}
		largest = max(largest, len(raw))
	}
	h := protocol(data, openUsage(t.TempDir(), time.Now()))
	for _, view := range []string{"tendance", "genealogie", "questionnaires", "duree", "historique"} {
		response := runTool(h, radarWatch, map[string]any{"mode": "synthese", "vue": view})
		var rpc struct {
			Result struct {
				StructuredContent struct {
					Donnees struct {
						Total  int
						Resume struct {
							Complet bool
							Vue     string
						}
					}
				}
			}
		}
		if response.Code != 200 || json.Unmarshal(response.Body.Bytes(), &rpc) != nil || !rpc.Result.StructuredContent.Donnees.Resume.Complet || rpc.Result.StructuredContent.Donnees.Resume.Vue != view || rpc.Result.StructuredContent.Donnees.Total != totals[view] {
			t.Fatal("Effectifs de la sélection", view)
		}
	}
	if _, _, err := c.explore(radarWatch, radarArgs{Mode: "synthese", Ref: "evo-" + strings.Repeat("0", 24)}); !errors.Is(err, errFilter) {
		t.Fatal("Référence absente non refusée")
	}
	t.Logf("%d références, maximum %d octets", len(doc.Fiches), largest)
}

func TestRadarEvolutionSelection(t *testing.T) {
	_, d := variationFixture()
	d.Rows[0].Institute = "Ifop"
	thirty, seven := 30, 7
	for _, a := range []radarArgs{
		{Vue: "variations", Candidat: "a", Jours: &thirty},
		{Vue: "historique", Jours: &thirty},
		{Vue: "tendance", Candidat: "a", Institut: "ifop"},
		{Vue: "genealogie", Famille: "centre", Institut: "IFOP"},
		{Vue: "questionnaires", Famille: "centre", Institut: "ifop"},
	} {
		a.Mode = "synthese"
		if !d.filters(radarWatch, &a) || a.Institut != "" && a.Institut != "Ifop" {
			t.Fatalf("Filtres valides refusés %+v", a)
		}
	}
	for _, a := range []radarArgs{
		{Vue: "variations", Candidat: "a", Jours: &seven},
		{Vue: "variations", Candidat: "a", Institut: "Ifop"},
		{Vue: "tendance", Jours: &thirty},
		{Vue: "tendance", Candidat: "a", Institut: "inconnu"},
		{Vue: "tendance", Candidat: "a", Famille: "centre"},
		{Vue: "questionnaires", Famille: "inconnue"},
		{Ref: "evo-inconnue", Institut: "Ifop"},
	} {
		a.Mode = "synthese"
		if d.filters(radarWatch, &a) {
			t.Fatalf("Filtre ignoré %+v", a)
		}
	}
	doc := radarEvolutions{Fiches: []radarEvolution{
		{Theme: "questionnaires", Preuves: []string{"a", "b"}},
		{Theme: "questionnaires", Preuves: []string{"a", "c"}},
		{Theme: "genealogie", family: "centre", Preuves: []string{"a"}},
		{Theme: "genealogie", family: "centre", Preuves: []string{"b"}},
		{Theme: "genealogie", family: "droite-centre", Preuves: []string{"a", "c"}},
	}}
	doc.indexQuestionnaireFamilies()
	arg := radarArgs{Vue: "questionnaires", Famille: "centre"}
	if !doc.Fiches[0].matches(arg) || doc.Fiches[1].matches(arg) {
		t.Fatal("Les deux hypothèses doivent être explicitement rattachées à la même famille")
	}
	var series []*radarEvolution
	for i := 0; i < 4; i++ {
		series = append(series, &radarEvolution{Theme: "tendance", Etat: "comparable", Preuves: []string{"a", "b"}})
	}
	if len(evolutionExamples(series, radarArgs{Vue: "tendance", Candidat: "a"})) != 4 {
		t.Fatal("Une liste comparable de la même vague est absente")
	}
}
