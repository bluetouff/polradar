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
		{"id":"ancien","status":"edition-verifiee","observedAt":"2026-12-05T22:17:00Z"},
		{"id":"retire","status":"edition-retiree","observedAt":"2026-12-05T23:10:00Z"}
	]`), &archives); err != nil {
		t.Fatal(err)
	}
	if row := radarArchived(archives, "2026-12-05"); row.str("id") != "ancien" {
		t.Fatalf("le jour civil de Paris doit exclure l’édition suivante : %+v", row)
	}
	if row := radarArchived(archives, "2026-12-06"); row.str("id") != "retire" {
		t.Fatalf("le retrait doit rester visible sans substitution silencieuse : %+v", row)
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
			{"id":"edition","title":"Édition courante","asOf":"2030-05-04","url":"/radar/","counts":{"surveys":99}},
			{"id":"ancienne","title":"Édition de recette 1","asOf":"2030-05-01","observedAt":"2030-05-03T08:30:00Z","status":"edition-verifiee","url":"/radar/editions/ancienne/","counts":{"surveys":1}},
			{"id":"tardive","title":"Édition de recette 2","asOf":"2030-05-02","publishedAt":"2030-05-03T22:30:00Z","observedAt":"2030-05-04T08:00:00Z","status":"edition-verifiee","url":"/radar/editions/tardive/","counts":{"surveys":2}}
		]}`,
	}
	for name, body := range files {
		if err := os.WriteFile(filepath.Join(api, name), []byte(body), 0600); err != nil {
			t.Fatal(err)
		}
	}
	h := handler(&store{root: root}, openUsage(t.TempDir(), time.Now()))
	for _, tc := range []struct {
		question, id, reason string
	}{
		{"Que disait le Radar au 2 mai 2030 ?", "", "archive_indisponible"},
		{"Quelle édition du Radar était visible le 3 mai 2030 ?", "ancienne", ""},
		{"Combien de sondages le Radar recensait-il au 4 mai 2030 ?", "tardive", ""},
		{"Quelle variation le Radar affichait-il le 3 mai 2030 ?", "ancienne", "detail_dans_edition_figee"},
		{"Que disait le Radar le 2030-05-03T08:29:59Z ?", "", "archive_indisponible"},
		{"Que disait le Radar le 2030-05-03T08:30:00Z ?", "ancienne", ""},
		{"Quel était le contenu du Radar avant le 4 mai 2030 ?", "ancienne", ""},
		{"Quel était le contenu du Radar au 3 mai ?", "", "date_a_preciser"},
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
