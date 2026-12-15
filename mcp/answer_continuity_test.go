package main

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"
)

func TestPublishedJointRetirementTerms(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	for _, tc := range []struct{ q, state string }{
		{"Quel âge légal et quelle durée de cotisation Édouard Philippe propose-t-il pour les retraites ?", "partiel"},
		{"Philippe : âge de départ et annuités pour la retraite ?", "documente"},
		{"À quel âge et après combien d’années de cotisation Édouard Philippe propose-t-il de partir à la retraite ?", "documente"},
		{"Édouard Philippe propose-t-il la retraite à 62 ans et 45 annuités ?", "sans-resultat"},
		{"Édouard Philippe propose-t-il la retraite à 65 ans et 40 annuités ?", "sans-resultat"},
		{"Retraite : quel âge et combien d’annuités pour Jean-Luc Mélenchon ?", "documente"},
		{"Le parti Horizons propose-t-il 65 ans et 45 annuités pour les retraites ?", "sans-resultat"},
	} {
		t.Run(tc.q, func(t *testing.T) {
			args := answerArgs{Question: tc.q, Format: "court", ExpectedRevision: c.commit}
			out := answerArgsThroughTransports(t, h, args)
			expectComparisonFields(t, out.Data, map[string]any{"/etat": tc.state})
			if tc.state == "sans-resultat" {
				if !out.Empty {
					t.Fatal("Attribution ou paramètre sans preuve")
				}
				return
			}
			if strings.Contains(tc.q, "Mélenchon") {
				expectComparisonFields(t, out.Data, map[string]any{"/resultats/0/auteur": "Jean-Luc Mélenchon", "/resultats/0/chiffres/0/valeurCitable": "60 ans", "/resultats/0/chiffres/1/valeurCitable": "40 annuités"})
				return
			}
			expectComparisonFields(t, out.Data, map[string]any{
				"/couverture/total": float64(1), "/resultats/0/id": "philippe-retraites-1", "/resultats/0/auteur": "Édouard Philippe", "/resultats/0/statut": "campagne",
				"/resultats/0/chiffres/0/libelle": "Âge de départ cible", "/resultats/0/chiffres/0/valeurCitable": "65 ans", "/resultats/0/chiffres/1/valeurCitable": "45 annuités",
			})
			if tc.state == "partiel" {
				expectComparisonFields(t, out.Data, map[string]any{"/motif": "age_legal_non_etabli"})
			}
			for i := range 2 {
				expectComparisonFields(t, out.Data, map[string]any{fmt.Sprintf("/resultats/0/chiffres/%d/urlSource", i): "https://www.edouardphilippe.fr/programme/retraites"})
			}
			summary, _ := answerAt(out.Data, "/resultats/0/resume")
			for _, s := range []string{"moins de dix ans", "santé", "carrières longues"} {
				if !strings.Contains(fmt.Sprint(summary), s) {
					t.Errorf("Condition absente %q", s)
				}
			}
		})
	}
}

func TestPublishedDatedMotionList(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	if c.Meta.Updated < "2026-12-14" {
		out := answerThroughTransports(t, h, "Quels sont les résultats des motions de censure du 14 décembre 2026 ?", c.commit)
		if !out.Empty {
			t.Fatal("Scrutin futur dans une édition antérieure")
		}
		return
	}
	for _, tc := range []struct{ q, state string }{
		{"Quels sont les résultats des quatre motions de censure du 14 décembre 2026 ?", "partiel"},
		{"Quels sont les résultats des motions de censure du 14 décembre 2026 ?", "partiel"},
		{"Quel a été le sort des motions de censure le 14 décembre 2026 ?", "partiel"},
		{"Résultats des trois motions de censure du 14 décembre 2026 ?", "partiel"},
		{"Résultats des motions de censure du 14 décembre 2030 ?", "sans-resultat"},
		{"Quels sont les résultats des motions de censure et du vote sur les retraites le 14 décembre 2026 ?", "sans-resultat"},
		{"Quel est le résultat du scrutin 10421 ?", "documente"},
	} {
		t.Run(tc.q, func(t *testing.T) {
			out := answerArgsThroughTransports(t, h, answerArgs{Question: tc.q, Format: "court", ExpectedRevision: c.commit})
			expectComparisonFields(t, out.Data, map[string]any{"/etat": tc.state})
			if tc.state == "sans-resultat" {
				return
			}
			if tc.state == "documente" {
				expectComparisonFields(t, out.Data, map[string]any{"/couverture/total": float64(1)})
				return
			}
			reason := "liste_bornee"
			if strings.Contains(tc.q, "trois") {
				reason = "nombre_scrutins_different"
			}
			expectComparisonFields(t, out.Data, map[string]any{"/couverture/total": float64(4), "/couverture/limite": float64(3), "/motif": reason})
			href, _ := answerAt(out.Data, "/liens/0/url")
			for _, param := range []string{"#debut=2026-12-14", "fin=2026-12-14", "edition=", "query=censure", "nature=vote", "institution=assemblee"} {
				if !strings.Contains(fmt.Sprint(href), param) {
					t.Fatal("Suite non rejouable", href)
				}
			}
			for i, n := range []string{"130", "172", "125"} {
				item, _ := answerAt(out.Data, fmt.Sprintf("/resultats/%d", i))
				expectComparisonFields(t, item, map[string]any{
					"/date": "2026-12-14", "/auteur": "Assemblée nationale", "/chiffres/0/valeur": n, "/chiffres/1/libelle": "Seuil requis", "/chiffres/1/valeur": "288", "/chiffres/2/valeur": "rejeté",
					"/sources/0/url": fmt.Sprintf("https://www.assemblee-nationale.fr/dyn/17/scrutins/%d", 10421+i)})
			}
		})
	}
}

func TestPublishedActReads(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	read := func(a dataArgs) output {
		t.Helper()
		a.ExpectedRevision = c.commit
		r := runTool(h, "polradar_donnees", a)
		var wire struct {
			Result struct {
				IsError           bool
				StructuredContent output
			}
		}
		if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &wire) != nil || wire.Result.IsError || wire.Result.StructuredContent.Commit != c.commit {
			t.Fatalf("Lecture impossible %+v", a)
		}
		return wire.Result.StructuredContent
	}
	var batch []dataRead
	for _, sample := range []struct{ chamber, nature, query, kind string }{
		{"assemblee", "vote", "VTANR5L16V3213", "releve-nominatif"},
		{"assemblee", "vote", "an17-10424", "synthese-editoriale"},
		{"assemblee", "intervention", "", "notice"},
		{"senat", "depot", "", "notice"},
		{"senat", "rapport", "", "notice"},
		{"parlement-europeen", "vote", "", "notice"},
	} {
		list := read(dataArgs{Collection: "parlement", Recherche: true, Institution: sample.chamber, Nature: sample.nature, Query: sample.query})
		if sample.query == "an17-10424" && c.Meta.Updated < "2026-12-14" {
			if !list.Empty || !read(dataArgs{Collection: "parlement", ID: sample.query}).Empty {
				t.Fatal("Publication indue dans une édition antérieure")
			}
			continue
		}
		item, ok := answerAt(list.Data, "/publications/0")
		if !ok {
			t.Fatalf("Liste vide %+v", sample)
		}
		id, _ := answerAt(item, "/id")
		url, _ := answerAt(item, "/source")
		date, _ := answerAt(item, "/date")
		if url == nil || date == nil {
			t.Fatal("Pièce sans source ou date")
		}
		detail := read(dataArgs{Collection: "parlement", ID: id.(string)})
		expectComparisonFields(t, detail.Data, map[string]any{"/publication/id": id, "/publication/source": url, "/publication/date": date, "/typeLecture": sample.kind})
		if sample.kind != "releve-nominatif" {
			expectComparisonFields(t, detail.Data, map[string]any{"/publication/nature": sample.nature, "/publication/institution": sample.chamber})
			if _, ok := answerAt(detail.Data, "/publication/positions"); ok {
				t.Fatal("Notice présentée comme un relevé")
			}
		}
		if sample.kind == "synthese-editoriale" {
			expectComparisonFields(t, detail.Data, map[string]any{"/decision": "rejeté", "/totaux/pour": float64(166), "/totaux/majorite": float64(288), "/totaux/exprimes": float64(166)})
		}
		batch = append(batch, dataRead{Collection: "parlement", ID: id.(string)})
	}
	const missing = "an17-999999"
	batch = append(batch, dataRead{Collection: "parlement", ID: missing})
	if !read(dataArgs{Collection: "parlement", ID: missing}).Empty {
		t.Fatal("Faux positif")
	}
	group := read(dataArgs{Reads: batch})
	for i, row := range batch {
		path := fmt.Sprintf("/lectures/%d", i)
		if row.ID == missing {
			expectComparisonFields(t, group.Data, map[string]any{path + "/etat": "sans-resultat"})
			continue
		}
		expectComparisonFields(t, group.Data, map[string]any{path + "/etat": "documente", path + "/publication/publication/id": row.ID})
	}
	for _, args := range []dataArgs{{Reads: batch}, {Collection: "parlement", ID: batch[1].ID}} {
		args.ExpectedRevision = strings.Repeat("0", 40)
		r := runTool(h, "polradar_donnees", args)
		if !strings.Contains(r.Body.String(), "revision_changee") || strings.Contains(r.Body.String(), "structuredContent") {
			t.Fatal("Révision obsolète non refusée")
		}
	}
}
