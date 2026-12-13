package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestRadarAssertion(t *testing.T) {
	yes, no := true, false
	score, smaller, bound := 10.0, 9.5, 1.0
	row := func(id, end, publication string, other *float64) explorerRow {
		return explorerRow{ID: id, Survey: "commune", Round: "premier", End: end, Published: publication, Results: []explorerScore{{ID: "b", Value: other, TopTwo: &no}, {ID: "a", Value: &score, TopTwo: &yes}}}
	}
	const end = "2026-01-08"
	d := explorerData{AsOf: end, SourceCommit: strings.Repeat("a", 40), names: map[string]string{"a": "Alice", "b": "Bob", "c": "Camille", collective: "Personnes regroupées"}, Rows: []explorerRow{
		row("b", end, end, &smaller), row("a", end, end, &score), row("c", "2026-01-02", end, nil),
		row("trop-tot", "2026-01-01", end, &smaller), row("futur", end, "2026-01-09", &smaller),
		row("second", end, end, &smaller), row("absence", end, end, &score),
	}}
	d.Rows[2].Survey = "autre"
	d.Rows[2].Results[0].Below = &bound
	d.Rows[5].Round = "second"
	d.Rows[6].Results = d.Rows[6].Results[1:]
	days, invalid := 7, 8
	a := radarArgs{Mode: "affirmation", Candidat: "Alice", Adversaire: "Bob", Jours: &days, Frequence: "constat", Limit: 1}
	if !d.filters(radarWatch, &a) || a.Candidat != "a" || a.Adversaire != "b" {
		t.Fatal("résolution des noms")
	}
	for i, state := range []string{"non", "oui", "indetermine"} {
		a.Offset = i
		v, empty, e := d.affirmation(a, nil)
		if e != nil || empty {
			t.Fatal(e)
		}
		page := v.(explorerFields)
		x := page["resultats"].([]explorerFields)[0]
		r := page["resume"].(explorerFields)
		if page["total"] != 3 || r["oui"] != 1 || r["non"] != 1 || r["indetermines"] != 1 || r["enquetes"] != 2 || r["verdict"] != "partiel" || x["id"] != []string{"a", "b", "c"}[i] || x["etat"] != state || !strings.HasSuffix(page["url"].(string), "&edition="+d.SourceCommit) {
			t.Fatalf("page %d, bilan %#v", i, r)
		}
		gaps := r["ecarts"].(explorerFields)
		if gaps["connus"] != 2 || gaps["egalites"] != 1 || gaps["minimum"].(explorerFields)["points"] != 0.0 || gaps["maximum"].(explorerFields)["id"] != "b" || gaps["maximum"].(explorerFields)["points"] != 0.5 {
			t.Fatal("bornes tronquées ou estimation d’un score censuré")
		}
		if i == 2 && (x["ecart"].(*float64) != nil || x["adversaire"].(*explorerScore).Below == nil) {
			t.Fatal("score censuré chiffré")
		}
	}
	a.Offset = 3
	if _, _, e := d.affirmation(a, nil); !errors.Is(e, errFilter) {
		t.Fatal("page hors sélection")
	}
	a.Offset = 0
	a.Adversaire = ""
	d.Rows[0].score("a").TopTwo = nil
	if assertionState(&d.Rows[0], a) != "indetermine" || assertionState(&d.Rows[1], a) != "oui" {
		t.Fatal("rang à la frontière")
	}
	a.Candidat = "c"
	v, empty, e := d.affirmation(a, nil)
	summary := v.(explorerFields)["resume"].(explorerFields)
	if !empty || e != nil || summary["verdict"] != "indetermine" || summary["motif"] == nil {
		t.Fatal("absence assimilée à un échec")
	}
	for _, bad := range []radarArgs{
		{Mode: "affirmation", Candidat: "a", Frequence: "toujours", Jours: &invalid},
		{Mode: "affirmation", Candidat: "a", Frequence: "toujours", Adversaire: "Alice"},
		{Mode: "affirmation", Candidat: collective, Frequence: "jamais"},
		{Mode: "affirmation", Candidat: "a", Frequence: "constat", Institut: "X"},
		{Mode: "affirmation", Candidat: "a", Frequence: "constat", Offset: 1},
		{Mode: "comprendre", Vue: "comparaisons", Famille: "evolution"},
		{Mode: "comprendre", Vue: "configurations", Pivot: "a"},
		{Mode: "comprendre", Vue: "configurations", Candidat: "a", Pivot: "Alice"},
		{Mode: "comprendre", Vue: "configurations", Candidat: "a", Pivot: collective},
		{Mode: "comprendre", Vue: "mouvements", Jours: &days},
		{Mode: "comprendre", Vue: "comparaisons", Format: "inconnu"},
	} {
		if d.filters(radarWatch, &bad) {
			t.Errorf("filtres incompatibles acceptés %+v", bad)
		}
	}
}

func TestRadarReadingBoundaries(t *testing.T) {
	for _, tc := range []struct {
		yes, no, unknown int
		wants            []string
	}{
		{0, 0, 0, []string{"indetermine", "indetermine", "indetermine", "indetermine"}},
		{1, 0, 1, []string{"indetermine", "indetermine", "verifie", "contredit"}},
		{0, 1, 1, []string{"indetermine", "contredit", "indetermine", "indetermine"}},
		{1, 1, 1, []string{"partiel", "contredit", "verifie", "contredit"}},
		{0, 1, 0, []string{"contredit", "contredit", "contredit", "verifie"}},
		{1, 0, 0, []string{"verifie", "verifie", "verifie", "contredit"}},
	} {
		for i, q := range []string{"constat", "toujours", "parfois", "jamais"} {
			if got := assertionVerdict(q, map[string]int{"oui": tc.yes, "non": tc.no, "indetermine": tc.unknown}); got != tc.wants[i] {
				t.Errorf("%s %+v, reçu %s", q, tc, got)
			}
		}
	}
	v := readingRow{Avec: []string{collective, "a"}}
	if v.pivot("lepen") != "incertain" || v.pivot("bardella") != "incertain" || v.pivot("a") != "avec" || v.pivot("b") != "sans" {
		t.Fatal("candidature groupée ou absente")
	}
}

func TestPublishedRadarReadings(t *testing.T) {
	data := publishedStore(t)
	c, e := data.load()
	if e != nil {
		t.Fatal(e)
	}
	// The pinned pre-Radar edition is also exercised during rollback.
	// Neither mode may answer from a different edition, even in short form.
	if c.commit == answerLegacyCommit {
		for _, file := range []string{"explorer.json", "comprendre.json"} {
			if _, err := os.Lstat(filepath.Join(c.root, "api", "radar", file)); !errors.Is(err, os.ErrNotExist) {
				t.Fatalf("contenu inattendu de l’archive historique : %s", file)
			}
		}
		h := protocol(data, openUsage(t.TempDir(), time.Now()))
		for _, args := range []map[string]any{
			{"mode": "comprendre", "vue": "mouvements"},
			{"mode": "comprendre", "vue": "comparaisons", "format": "dossier"},
			{"mode": "affirmation", "candidat": "lepen", "frequence": "constat", "format": "court"},
		} {
			args["expectedRevision"] = c.commit
			res := runTool(h, radarWatch, args)
			var msg struct {
				Result struct {
					IsError           bool
					StructuredContent json.RawMessage
					Meta              map[string]toolFailureMetadata `json:"_meta"`
				}
			}
			if res.Code != 200 || json.Unmarshal(res.Body.Bytes(), &msg) != nil || !msg.Result.IsError || len(msg.Result.StructuredContent) > 0 {
				t.Fatalf("%s : une réponse sans données est requise", args["mode"])
			}
			meta := msg.Result.Meta["polradar.fr/erreur"]
			if meta.Code != "service_indisponible" || meta.Action != "reessayer" || !meta.Temporary {
				t.Fatalf("%s : erreur insuffisamment qualifiée %+v", args["mode"], meta)
			}
		}
		return
	}
	d, e := c.radarExplorer()
	if e != nil {
		t.Fatal(e)
	}
	doc, e := c.readings(d)
	if e != nil {
		t.Fatal(e)
	}
	checkPublishedReadingEvidence(t, data, d, doc)
	bad := *doc
	bad.SourceCommit = "incompatible"
	if bad.valid(d) {
		t.Fatal("édition incompatible acceptée")
	}
	if len(doc.Preuves) > 0 {
		bad = *doc
		bad.Preuves = slices.Clone(doc.Preuves)
		bad.Preuves[0].Source = "https://example.org/autre"
		if bad.valid(d) {
			t.Fatal("attribution modifiée acceptée")
		}
		bad.Preuves[0] = doc.Preuves[0]
		bad.Preuves[0].Resultats = slices.Clone(bad.Preuves[0].Resultats)
		bad.Preuves[0].Resultats[0].ID = "autre"
		if bad.valid(d) {
			t.Fatal("classement modifié accepté")
		}
	}
	if len(doc.Configurations) > 0 {
		bad = *doc
		bad.Configurations = slices.Clone(doc.Configurations)
		bad.Configurations[0].Oui++
		if bad.valid(d) {
			t.Fatal("décompte modifié accepté")
		}
	}
	for _, view := range []string{"mouvements", "comparaisons", "configurations"} {
		a := radarArgs{Mode: "comprendre", Vue: view, Format: "dossier", Limit: radarPageLimit, ExpectedRevision: d.SourceCommit}
		for {
			value, empty, e := c.explore(radarWatch, a)
			if e != nil {
				t.Fatal(e)
			}
			page := value.(explorerFields)
			if body, e := json.Marshal(value); e != nil || len(body) >= maxOutput-2048 || empty != (len(doc.rows(view)) == 0) {
				t.Fatalf("%s, page %d, %d octets", view, a.Offset, len(body))
			}
			proofs := page["resume"].(explorerFields)["preuves"].(map[string]explorerFields)
			cited := map[string]bool{}
			for _, p := range page["aCiter"].([]explorerFields) {
				id := p["id"].(string)
				if cited[id] || p["source"] != doc.sources[id].Source || p["questionnaire"] != doc.sources[id].Questionnaire {
					t.Fatal("citation non attribuée ou répétée")
				}
				cited[id] = true
			}
			for i, item := range page["resultats"].([]explorerFields) {
				if item["id"] != doc.rows(view)[a.Offset+i].ID {
					t.Fatal("ligne décalée")
				}
				for _, id := range item["preuves"].([]string) {
					if !cited[id] || proofs[id]["source"] != d.rows[id].Source || proofs[id]["question"] == nil || proofs[id]["resultats"] == nil {
						t.Fatal("dossier incomplet")
					}
				}
			}
			next := page["suivant"].(*int)
			if next == nil {
				break
			}
			if *next <= a.Offset {
				t.Fatal("pagination bloquée")
			}
			a.Offset = *next
		}
	}
}
