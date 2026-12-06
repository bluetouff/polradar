package main

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestPublishedRadarSnapshotParity(t *testing.T) {
	data := publishedStore(t)
	snap, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if snap.contract.major("radar") != dataMajor {
		t.Skip("édition antérieure au Radar")
	}
	radar, err := snap.publishedCollection("radar", collections["radar"], answerCollectionLimit)
	if err != nil {
		t.Fatal(err)
	}
	handler := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, id := range []string{"edition", "archives", "preoccupations-programmes"} {
		var httpResult output
		var mcpResult struct {
			Result struct {
				IsError           bool
				StructuredContent output
			}
		}
		httpResp := call(handler, http.MethodGet, "/api/v1/donnees/radar/"+id+"?expectedRevision="+snap.commit, "", nil)
		mcpResp := runTool(handler, "polradar_donnees", map[string]string{
			"collection": "radar", "id": id, "expectedRevision": snap.commit,
		})
		if httpResp.Code != 200 || mcpResp.Code != 200 || json.Unmarshal(httpResp.Body.Bytes(), &httpResult) != nil ||
			json.Unmarshal(mcpResp.Body.Bytes(), &mcpResult) != nil || mcpResult.Result.IsError ||
			!reflect.DeepEqual(httpResult, mcpResult.Result.StructuredContent) || httpResult.Commit != snap.commit {
			t.Fatalf("les deux transports ne rendent pas %s dans la même édition", id)
		}
		if item := radar.publication(id); item == nil || httpResult.Data.(map[string]any)["rubrique"] != site+item.str("url") {
			t.Fatalf("la page de preuve manque pour %s", id)
		}
	}
	got := answerThroughTransports(t, handler, "Quel pourcentage des répondants cite la santé dans les priorités du Radar ?", snap.commit)
	item := got.Data.(map[string]any)["resultats"].([]any)[0].(map[string]any)
	fact := item["chiffres"].([]any)[0].(map[string]any)
	if fact["valeurCitable"] != "34 %" || !strings.HasSuffix(fact["urlSource"].(string), "#page=7") {
		t.Fatalf("priorités Élabe : %+v", fact)
	}
	old := answerThroughTransports(t, handler, "Quelle archive du Radar peut-on consulter au 2020-01-01 ?", snap.commit)
	if !old.Empty || old.Data.(map[string]any)["motif"] != "archive_indisponible" {
		t.Fatalf("un relevé ultérieur ne doit pas satisfaire une demande historique : %#v", old.Data)
	}
	absence := old.Data.(map[string]any)["absence"].(map[string]any)
	if absence["portee"] != "registre" || absence["urlSource"] != site+"/radar/editions/" {
		t.Fatalf("le registre doit étayer l’absence d’archive : %+v", absence)
	}
	prediction := answerThroughTransports(t, handler, "Quelle prédiction le Radar fait-il pour le second tour ?", snap.commit)
	if !prediction.Empty || prediction.Data.(map[string]any)["motif"] != "prediction_hors_perimetre" {
		t.Fatalf("une question de prévision ne doit pas être traitée comme un résultat : %#v", prediction.Data)
	}
	if radar.publication("medias-et-sondages").str("status") == "non-publie-dans-le-registre" {
		airtime := answerThroughTransports(t, handler, "Quels relevés Arcom de la campagne présidentielle 2027 le Radar peut-il citer ?", snap.commit)
		proof := airtime.Data.(map[string]any)["absence"].(map[string]any)
		if proof["portee"] != "registre" || proof["urlSource"] != radar.publication("medias-et-sondages").str("recommendation") {
			t.Fatalf("le relevé doit expliciter son registre et sa portée : %+v", proof)
		}
	}
}

func TestRadarArchivedPreservesWithdrawal(t *testing.T) {
	var archives []record
	if err := json.Unmarshal([]byte(`[
		{"id":"ancien","status":"edition-verifiee","asOf":"2026-12-05","observedAt":"2026-12-05T22:17:00Z"},
		{"id":"retire","status":"edition-retiree","asOf":"2026-12-05","observedAt":"2026-12-05T23:10:00Z"}
	]`), &archives); err != nil {
		t.Fatal(err)
	}
	zone, err := answerAsOfParis()
	if err != nil {
		t.Fatal(err)
	}
	for day, want := range map[int]string{5: "ancien", 6: "retire"} {
		cutoff := time.Date(2026, 12, day, 23, 59, 59, 0, zone)
		if row := radarArchiveAt(archives, cutoff, zone); row.str("id") != want {
			t.Fatalf("retrait et jour civil parisien %d : %+v, attendu %s", day, row, want)
		}
	}
}

func TestRadarHistoricalDateThroughBothTransports(t *testing.T) {
	root := fixture(t)
	api := filepath.Join(root, "api")
	if err := os.Mkdir(filepath.Join(api, "radar"), 0700); err != nil {
		t.Fatal(err)
	}
	revision := strings.Repeat("a", 40)
	files := map[string]string{
		"contrat-donnees.json": `{"version":1,"collections":{"corpus":1,"radar":1}}`,
		"radar/index.json": `{"version":1,"sourceCommit":"` + revision + `","items":[
			{"id":"edition","title":"Édition courante","asOf":"2024-05-04","url":"/radar/","counts":{"surveys":99}},
			{"id":"ancienne","title":"Édition de recette 1","asOf":"2024-05-01","observedAt":"2024-05-03T08:30:00Z","status":"edition-verifiee","url":"/radar/editions/ancienne/","counts":{"surveys":1}},
			{"id":"tardive","title":"Édition de recette 2","asOf":"2024-05-02","publishedAt":"2024-05-03T22:30:00Z","observedAt":"2024-05-04T08:00:00Z","status":"edition-verifiee","url":"/radar/editions/tardive/","counts":{"surveys":2},
				"preview":{"priorities":{"institute":"Institut de recette historique","commissioner":"Commanditaire de recette","source":"https://exemple.net/recette-historique.pdf#page=5",
					"question":"Quelles sont vos priorités ?","base":"Les 1 000 répondants de l’édition historique.","optionsAllowed":3,"options":[{"label":"Santé","percentage":17},{"label":"Éducation","percentage":null}]}}},
			{"id":"jamais-vue","asOf":"2024-05-02","builtAt":"2024-05-02T18:00:00Z","publishedAt":"2024-05-02T18:30:00Z","status":"edition-verifiee"},
			{"id":"publication-incoherente","asOf":"2024-05-02","publishedAt":"2024-05-04T22:30:00Z","observedAt":"2024-05-04T08:00:00Z","status":"edition-verifiee"},
			{"id":"paire-temoin","title":"Élabe · configurations 1 et 4","published":"2024-05-04","url":"/radar/#paire-temoin","institute":"Élabe","aNumber":1,"bNumber":4,"status":"disponible"},
			{"id":"preoccupations-programmes","title":"Priorités de recette","asOf":"2024-05-04","url":"/radar/#preoccupations-programmes","status":"disponible",
				"survey":{"published":"2024-05-04","source":"https://exemple.net/recette.pdf#page=7","options":[{"label":"Santé","percentage":34}]}}
		]}`,
	}
	for name, body := range files {
		if err := os.WriteFile(filepath.Join(api, name), []byte(body), 0600); err != nil {
			t.Fatal(err)
		}
	}
	h := handler(&store{root: root}, openUsage(t.TempDir(), time.Now()))
	emptyConstraints := answerArgsThroughTransports(t, h, answerArgs{
		Question:         "Quel pourcentage cite la santé dans les priorités du Radar au 2020-01-01 ?",
		ExpectedRevision: revision, Constraints: &answerConstraints{},
	})
	expectComparisonFields(t, emptyConstraints.Data, map[string]any{"/motif": "archive_indisponible"})
	frozen := answerThroughTransports(t, h, "Quel pourcentage des répondants cite la santé dans les priorités du Radar au 4 mai 2024 ?", revision)
	expectComparisonFields(t, frozen.Data, map[string]any{
		"/etat":                                 "documente",
		"/resultats/0/id":                       "tardive",
		"/resultats/0/chiffres/0/valeurCitable": "17 %",
		"/resultats/0/chiffres/0/base":          "Les 1 000 répondants de l’édition historique.",
		"/resultats/0/chiffres/0/urlSource":     "https://exemple.net/recette-historique.pdf#page=5",
		"/resultats/0/chiffres/0/condition":     "3 réponses possibles au maximum",
	})
	missing := answerThroughTransports(t, h, "Quel pourcentage cite l’éducation dans les priorités du Radar au 4 mai 2024 ?", revision)
	expectComparisonFields(t, missing.Data, map[string]any{"/etat": "partiel", "/motif": "detail_dans_edition_figee"})
	for _, tc := range []struct {
		question, id, reason string
	}{
		{"Que disait le Radar au 2 mai 2024 ?", "", "archive_indisponible"},
		{"Quelle édition du Radar était visible le 3 mai 2024 ?", "ancienne", ""},
		{"Combien de sondages le Radar recensait-il au 4 mai 2024 ?", "tardive", ""},
		{"Quelle variation le Radar affichait-il le 3 mai 2024 ?", "ancienne", "detail_dans_edition_figee"},
		{"Que disait le Radar le 2024-05-03T08:29:59Z ?", "", "archive_indisponible"},
		{"Que disait le Radar le 2024-05-03T08:30:00Z ?", "ancienne", ""},
		{"Quel était le contenu du Radar avant le 4 mai 2024 ?", "ancienne", ""},
		{"Quel était le contenu du Radar au 3 mai ?", "", "date_a_preciser"},
		{"Quel pourcentage des répondants cite la santé dans les priorités du Radar au 2020-01-01 ?", "", "archive_indisponible"},
		{"Quel pourcentage cite la santé dans les priorités du Radar au 3 mai 2024 ?", "ancienne", "detail_dans_edition_figee"},
		{"Dans l’archive du Radar au 3 mai 2024, quel pourcentage cite la santé dans les priorités ?", "ancienne", "detail_dans_edition_figee"},
		{"Quelle édition du Radar était visible le 03/05/2024 ?", "ancienne", ""},
		{"Quelle édition du Radar était visible le 1er mai 2024 ?", "", "archive_indisponible"},
		{"Quelle édition du Radar était visible le 2024-05-04T00:29:59+02:00 ?", "ancienne", ""},
		{"Quelle édition du Radar était visible le 2024-05-04T00:30:00+02:00 ?", "tardive", ""},
		{"Quelle édition du Radar était visible le 2024-05-04T00:30:00 ?", "", "date_a_preciser"},
		{"Quelle édition du Radar était visible le 2024-05-04T12:15:00+24:00 ?", "", "date_a_preciser"},
		{"Quelle édition du Radar était visible au 31/02/2024 ?", "", "date_a_preciser"},
		{"Quelle édition du Radar était visible au 2024-02-31 ?", "", "date_a_preciser"},
		{"Quelle édition du Radar était visible au 2024-05 ?", "", "date_a_preciser"},
		{"Quelle édition du Radar était visible le 3 mai 2024 ou le 4 mai 2024 ?", "", "date_a_preciser"},
		{"Quelle édition du Radar était visible au 2099-05-04 ?", "", "date_future"},
		{"Quelle édition du Radar sera visible en date du 2099-05-04T01:00:00Z ?", "", "date_future"},
		{"Quelle édition du Radar est disponible aujourd’hui ?", "tardive", ""},
		{"Que comparent les configurations 1 et 4 d’Élabe dans le Radar du 4 mai 2024 ?", "paire-temoin", ""},
		{"Que comparent les configurations 1 et 4 d’Élabe dans le Radar du 3 mai 2024 ?", "", "enquete_date_indisponible"},
		{"Quelles étaient les configurations 1 et 4 d’Élabe affichées dans le Radar au 3 mai 2024 ?", "ancienne", "detail_dans_edition_figee"},
		{"Quel pourcentage cite la santé dans l’enquête des priorités du Radar du 4 mai 2024 ?", "preoccupations-programmes", ""},
		{"Quel pourcentage cite la santé dans l’enquête des priorités du Radar du 3 mai 2024 ?", "", "enquete_date_indisponible"},
	} {
		t.Run(tc.question, func(t *testing.T) {
			got := answerThroughTransports(t, h, tc.question, revision)
			if tc.id != "" {
				expectComparisonFields(t, got.Data, map[string]any{"/resultats/0/id": tc.id})
			} else if !got.Empty {
				t.Fatalf("une date sans édition ne doit pas servir l’édition courante : %+v", got.Data)
			}
			if tc.reason != "" {
				expectComparisonFields(t, got.Data, map[string]any{"/motif": tc.reason})
			}
		})
	}
}

func TestRadarRejectsMixedEditions(t *testing.T) {
	root := fixture(t)
	if err := os.WriteFile(filepath.Join(root, "api", "contrat-donnees.json"),
		[]byte(`{"version":1,"collections":{"corpus":1,"radar":1}}`), 0600); err != nil {
		t.Fatal(err)
	}
	radarPath := filepath.Join(root, "api", "radar")
	if err := os.Mkdir(radarPath, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(radarPath, "index.json"),
		[]byte(`{"version":1,"items":[{"id":"edition","title":"Cas fictif"}],"sourceCommit":"`+strings.Repeat("b", 40)+`"}`), 0600); err != nil {
		t.Fatal(err)
	}
	h := handler(&store{root: root}, openUsage(t.TempDir(), time.Now()))
	res := call(h, http.MethodGet, "/api/v1/donnees/radar/edition", "", nil)
	if res.Code != http.StatusServiceUnavailable {
		t.Fatalf("une édition distincte doit être rejetée : %d", res.Code)
	}
}
