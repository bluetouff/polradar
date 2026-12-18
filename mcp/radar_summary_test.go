package main

import (
	"encoding/json"
	"errors"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestRadarSummaryFiltersAndOrientation(t *testing.T) {
	d := &explorerData{AsOf: "2026-03-08", names: map[string]string{"a": "Alice", "b": "Bob", collective: "Groupe"}, Rows: []explorerRow{{Round: "premier", Published: "2026-03-02"}}}
	invalidDays := 21
	for _, bad := range []radarArgs{
		{Vue: "affirmation", Candidat: "a", Adversaire: "Alice"},
		{Vue: "affirmation", Candidat: "a", Pivot: "b"},
		{Vue: "affirmation", Candidat: "a", Famille: "sans"},
		{Vue: "affirmation", Candidat: "a", Pivot: collective, Famille: "avec"},
		{Vue: "affirmation", Candidat: "a", Adversaire: "b", Pivot: "b", Famille: "sans"},
		{Vue: "convergence", Candidat: "a", Minimum: 2},
		{Vue: "convergence", Candidat: "a", Adversaire: "b", Minimum: 1},
		{Vue: "convergence", Candidat: "a", Adversaire: "b", Jours: &invalidDays},
		{Vue: "registre", Date: "2026-03-03"},
		{Vue: "registre", Limit: 1},
		{Vue: "indicateurs", Candidat: "a", Offset: 4},
		{Vue: "indicateurs", Candidat: "a", Institut: "A"},
		{Vue: "memoire", Candidat: "a", Date: "2026-03-09"},
		{Vue: "memoire", Candidat: "a", Date: "2026-03-01"},
		{Vue: "memoire", Candidat: "a", Date: "2026-02-31"},
		{Ref: "deuxieme-90", Candidat: "a"},
		{Ref: "progression-a-21", Frequence: "jamais"},
		{Ref: "mem-a", Question: "Qui ?"},
		{Question: strings.Repeat("à", 401)},
		{Question: " "},
	} {
		bad.Mode = "synthese"
		if d.filters(radarWatch, &bad) {
			t.Errorf("Filtre ignoré %+v", bad)
		}
	}
	for text, view := range map[string]string{
		"Quelles listes ont été testées ?": "", "Comparabilité du registre ?": "registre",
		"Première ou deuxième position au moins une fois ?":       "affirmation",
		"Les instituts sont-ils unanimes sur la deuxième place ?": "affirmation",
		"Combien de périmètres convergent ?":                      "convergence",
		"Dépendance à un institut ?":                              "indicateurs",
		"Depuis quand ?":                                          "memoire",
	} {
		a := radarArgs{Mode: "synthese", Question: text + " texteNonRepris"}
		if !d.filters(radarWatch, &a) {
			t.Fatal(text)
		}
		answer := d.summaryRoute(a.Question)
		choices := answer["resultats"].([]explorerFields)
		raw, _ := json.Marshal(answer)
		if len(choices) != 1 || view != "" && choices[0]["vue"] != view || answer["resume"].(explorerFields)["complet"] != false || strings.Contains(string(raw), "texteNonRepris") {
			t.Fatalf("Orientation erronée pour %q", text)
		}
	}
	if d.summaryRoute("Qui gagnera ?")["total"] != 0 {
		t.Fatal("Prévision inventée")
	}
}

func TestRadarSummaryPivotAndHistoricalCutoff(t *testing.T) {
	yes, no := true, false
	value := 12.5
	day := "2026-03-08"
	row := func(id, name string, qualified *bool) explorerRow {
		return explorerRow{ID: id, Survey: id, Round: "premier", Published: day, End: day, Results: []explorerScore{{ID: "a", Value: &value, TopTwo: qualified}, {ID: name}}}
	}
	d := &explorerData{AsOf: "2026-03-09", names: map[string]string{"a": "Alice", "lepen": "A", "b": "Bob"}, Rows: []explorerRow{
		row("positive", "b", &yes), row("negative", "lepen", &no), row("ambigue", collective, &no), row("tardive", "b", &no),
	}}
	d.Rows[3].Published = d.AsOf
	c := &snapshot{analysis: &analysisDocument{questionnaires: map[string]string{"positive": "a", "negative": "b", "ambigue": "c", "tardive": "d"}}}
	for family, verdict := range map[string]string{"avec": "contredit", "sans": "verifie"} {
		a := radarArgs{Mode: "synthese", Candidat: "a", Frequence: "toujours", Pivot: "lepen", Famille: family, Date: day}
		if !d.filters(radarWatch, &a) {
			t.Fatal(family)
		}
		v, empty, err := c.radarSummary(d, a)
		if err != nil || empty {
			t.Fatal(err)
		}
		page := v.(explorerFields)
		s := page["resume"].(explorerFields)
		if page["total"] != 1 || s["verdict"] != verdict || s["reconstitution"] != true || s["presenceIncertaineExclue"] != 1 || d.AsOf == day || page["suivant"] != nil {
			t.Fatalf("Filtre %s, %+v", family, s)
		}
	}
}

func TestRadarStrictThird(t *testing.T) {
	yes, no := true, false
	first, second, third := 1, 2, 3
	a, b, c := 21.0, 12.0, 10.5
	r := explorerRow{Results: []explorerScore{
		{ID: "a", Value: &a, Rank: &first, TopTwo: &yes}, {ID: "b", Value: &b, Rank: &second, TopTwo: &yes}, {ID: "c", Value: &c, Rank: &third, TopTwo: &no}, {ID: "d", Below: &c},
	}}
	if gap, ok := thirdGap(&r, "c"); !ok || gap != 1.5 {
		t.Fatal("Troisième strict non reconnu")
	}
	for _, other := range []explorerScore{{ID: "d", Value: &c, Rank: &third}, {ID: "d", Below: &b}, {ID: "d"}} {
		r.Results[3] = other
		if _, ok := thirdGap(&r, "c"); ok {
			t.Fatal("Distance calculée avec un rang ambigu")
		}
	}
}

func TestSensitivityAmplitudeKeepsPercentagePointsAndMissingRanks(t *testing.T) {
	left, right, threshold := 26.4, 25.13, 1.0
	first, third, top, outside := 1, 3, true, false
	a := &explorerScore{Value: &left, Rank: &first, TopTwo: &top}
	b := &explorerScore{Value: &right, Rank: &third, TopTwo: &outside}
	got := compareAmplitude("paire", a, b)
	if got.Comparaison != "paire" || got.Points == nil || *got.Points != 1.27 || got.Rangs == nil || *got.Rangs != 2 {
		t.Fatalf("Amplitude inattendue: %+v", got)
	}
	b.Value, b.Below, b.Rank, b.TopTwo = nil, &threshold, nil, nil
	got = compareAmplitude("paire", a, b)
	if got.Points != nil || got.Rangs != nil {
		t.Fatalf("Mesure sous seuil ou rang indéterminé: %+v", got)
	}
}

func TestPublishedRadarSynthesis(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		if v, _, err := c.explore(radarWatch, radarArgs{Mode: "synthese", Vue: "registre"}); v != nil || !errors.Is(err, invalidCorpus) {
			t.Fatal("Aucune synthèse possible avant le Radar")
		}
		return
	}
	d, err := c.radarExplorer()
	if err != nil {
		t.Fatal(err)
	}
	register, err := c.readings(d)
	if err != nil {
		t.Fatal(err)
	}
	analysis, err := c.analysisData(d)
	if err != nil {
		t.Fatal(err)
	}
	var export struct{ Candidats []radarIndicators }
	if readData(filepath.Join(c.root, "api", "radar", "indicateurs.json"), 2<<20, &export) != nil {
		t.Fatal("Indicateurs absents")
	}
	if len(export.Candidats) == 0 {
		t.Fatal("Aucune candidature testée")
	}
	for i := range export.Candidats {
		p := &export.Candidats[i]
		if !p.validTests(d, register) || !p.validPairs(d, register) {
			t.Errorf("Indicateurs %s, tests %v, paires %v", p.ID, p.validTests(d, register), p.validPairs(d, register))
		}
	}
	journal, err := c.radarMemory(d, analysis)
	if err != nil || len(journal.Journal) == 0 {
		t.Fatalf("Mémoire incohérente : %v", err)
	}
	questions, err := c.verifiedQuestions(d, analysis)
	if err != nil || len(questions) == 0 {
		t.Fatalf("Questions incohérentes : %v", err)
	}
	t.Run("indices et citations altérés", func(t *testing.T) {
		p := export.Candidats[0]
		p.Distance.Tests++
		p.Sensibilite.Paires++
		if p.validTests(d, register) || p.validPairs(d, register) {
			t.Fatal("Décomptes incompatibles avec les preuves")
		}
		for i := range export.Candidats {
			candidate := &export.Candidats[i]
			if candidate.Sensibilite.Enquetes == nil {
				continue
			}
			value := *candidate.Sensibilite.Enquetes
			*candidate.Sensibilite.Enquetes = value + 1
			valid := candidate.validPairs(d, register)
			*candidate.Sensibilite.Enquetes = value
			if valid {
				t.Fatal("Nombre d’enquêtes incompatible avec les paires")
			}
			break
		}
		p = export.Candidats[0]
		p.URL = site + "/radar/"
		if p.validTests(d, register) {
			t.Fatal("Lien vers une autre lecture")
		}
		item := journal.Journal[0]
		item.Preuves = []string{"absente"}
		if item.valid(d, analysis) {
			t.Fatal("Jalon sans preuve")
		}
		item = journal.Journal[0]
		item.Date = windowStart(item.Date, 2)
		if item.valid(d, analysis) {
			t.Fatal("Jalon antérieur à la publication")
		}
		fact, ok := questions["deuxieme-30"]
		if !ok || !fact.valid(d, analysis) {
			t.Fatal("Question absente")
		}
		fact.URL = "https://example.org/"
		if fact.valid(d, analysis) {
			t.Fatal("Redirection étrangère au site")
		}
		fact = questions["deuxieme-30"]
		fact.Preuves = []string{"absente"}
		if fact.valid(d, analysis) {
			t.Fatal("Conclusion sans pièce identifiable")
		}
		if _, _, err := c.explore(radarWatch, radarArgs{Mode: "synthese", Vue: "memoire", Ref: item.ID, Date: item.Date}); !errors.Is(err, errFilter) {
			t.Fatal("Date contradictoire ignorée")
		}
	})
	t.Run("provenance et révision", func(t *testing.T) {
		s := &snapshot{root: t.TempDir(), commit: c.commit, explorer: d, analysis: analysis, reading: register}
		for _, args := range []radarArgs{{Vue: "memoire", Candidat: journal.Journal[0].Candidat}, {Vue: "indicateurs", Candidat: export.Candidats[0].ID}, {Ref: "deuxieme-30"}} {
			args.Mode = "synthese"
			if v, _, err := s.explore(radarWatch, args); v != nil || !errors.Is(err, invalidCorpus) {
				t.Fatal("Pièce absente dans cette édition")
			}
			args.ExpectedRevision = strings.Repeat("0", 40)
			if v, _, err := s.explore(radarWatch, args); v != nil || !errors.Is(err, errRevision) {
				t.Fatal("Mélange de deux éditions")
			}
		}
	})
	h := protocol(data, openUsage(t.TempDir(), time.Now()))
	summary := func(args map[string]any) map[string]any {
		t.Helper()
		args["mode"], args["expectedRevision"] = "synthese", c.commit
		response := runTool(h, radarWatch, args)
		var msg struct {
			Result struct {
				IsError           bool
				StructuredContent struct{ Donnees map[string]any }
			}
		}
		if response.Code != 200 || json.Unmarshal(response.Body.Bytes(), &msg) != nil || msg.Result.IsError || msg.Result.StructuredContent.Donnees == nil {
			t.Fatalf("Réponse incorrecte pour %v : %.350s", args, response.Body.String())
		}
		page := msg.Result.StructuredContent.Donnees
		if page["suivant"] != nil || page["resume"].(map[string]any)["complet"] != true || page["limites"] == "" || !strings.HasPrefix(page["url"].(string), site+"/") {
			t.Fatalf("Synthèse incomplète %v", args)
		}
		seen := map[string]bool{}
		for _, entry := range page["aCiter"].([]any) {
			p := entry.(map[string]any)
			id := p["id"].(string)
			if seen[id] || d.rows[id] == nil || p["source"] != d.rows[id].Source || p["questionnaire"] != analysis.questionnaires[id] || analysis.questionnaires[id] == "" {
				t.Fatalf("Pièce orpheline ou dupliquée %s", id)
			}
			seen[id] = true
		}
		t.Logf("%v : %d octets, %d pièces", args, response.Body.Len(), len(seen))
		return page
	}
	count := summary(map[string]any{"vue": "registre"})
	if count["total"] != float64(len(register.Comparaisons)) || len(count["resultats"].([]any)) != 0 {
		t.Fatal("Registre tronqué")
	}
	for _, rows := range [][]readingRow{register.Comparaisons, register.Mouvements, register.Configurations} {
		if len(rows) > 0 {
			exact := summary(map[string]any{"ref": rows[0].ID})
			if exact["total"] != float64(1) || len(exact["resultats"].([]any)) != 1 {
				t.Fatal("Référence non résolue")
			}
		}
	}
	for _, args := range []map[string]any{
		{"vue": "indicateurs", "candidat": export.Candidats[0].ID},
		{"vue": "memoire", "candidat": journal.Journal[0].Candidat},
		{"ref": journal.Journal[len(journal.Journal)-1].ID},
		{"ref": "deuxieme-30"},
		{"ref": "progression-" + export.Candidats[0].ID + "-21"},
		{"vue": "convergence", "candidat": "attal", "adversaire": "philippe", "minimum": 2, "date": windowStart(d.AsOf, 10)},
		{"vue": "affirmation", "candidat": "glucksmann", "frequence": "toujours", "jours": 7},
		{"vue": "affirmation", "candidat": "melenchon", "pivot": "philippe", "famille": "sans", "frequence": "toujours"},
		{"vue": "affirmation", "candidat": "lepen", "adversaire": "melenchon", "jours": 90},
	} {
		summary(args)
	}
}
