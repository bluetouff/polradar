package main

import (
	"encoding/json"
	"net/http"
	"reflect"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestPublishedProgrammeOriginalEvidence(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	const horizon = "place-publique-doubler-budget-horizon-europe"
	if _, ok := c.byID[horizon]; !ok {
		t.Skip("édition antérieure à la relecture des programmes de Nouvelle Énergie et Place publique")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, tc := range []struct {
		id, author, scope, sourceID, fragment string
		version                               string
		values                                []float64
	}{
		{"lisnard-baisser-csg-revenus-activite-66", "David Lisnard", "campagne", "lisnard-dlive-recap-2026-11-13", "#:~:text=", "v2", []float64{9.2, 6.6}},
		{"lisnard-prolonger-reacteurs-nucleaires-60-ans", "Nouvelle Énergie", "parti", "lisnard-entretien-ecologie-2026", "#:~:text=", "v2", []float64{60}},
		{"lisnard-evaluations-cm2-sixieme-troisieme", "David Lisnard", "campagne", "lisnard-entretien-destinee-education", "", "v2", nil},
		{"place-publique-administrateurs-salaries-des-100", "Place publique", "parti", "place-publique-acte-i-pdf-officiel", "#page=41", "v2", []float64{100}},
		{horizon, "Place publique", "parti", "place-publique-acte-i-pdf-officiel", "#page=24", "v1", []float64{2}},
	} {
		t.Run(tc.id, func(t *testing.T) {
			r := call(h, http.MethodGet, "/api/v1/mesures/"+tc.id, "", nil)
			m := runTool(h, "polradar_measure", measureArgs{ID: tc.id, ExpectedRevision: c.commit})
			var rest output
			var rpc struct {
				Result struct {
					IsError           bool
					StructuredContent output
				}
			}
			if r.Code != http.StatusOK || m.Code != http.StatusOK || json.Unmarshal(r.Body.Bytes(), &rest) != nil ||
				json.Unmarshal(m.Body.Bytes(), &rpc) != nil || rpc.Result.IsError || !reflect.DeepEqual(rest, rpc.Result.StructuredContent) ||
				rest.Empty || rest.Commit != c.commit {
				t.Fatalf("parité fiche/version REST et MCP absente : REST %d, MCP %d", r.Code, m.Code)
			}
			row := rest.Data.(map[string]any)
			n, ok := c.byID[tc.id]
			if !ok {
				t.Fatal("fiche absente du corpus")
			}
			current := c.Measures[n].Revision
			if _, found := findAnswerEdition(c.history[tc.id], tc.id+"-"+tc.version); !found {
				t.Fatal("version documentaire antérieure absente de l’historique")
			}
			if row["auteur"] != tc.author || row["statut"] != tc.scope || !strings.HasSuffix(row["urlVersion"].(string), "#version-"+strconv.Itoa(current)) {
				t.Fatalf("attribution, portée ou version inattendue : %v, %v, %v", row["auteur"], row["statut"], row["urlVersion"])
			}
			sources := row["sources"].([]any)
			primary := sources[0].(map[string]any)
			if primary["id"] != tc.sourceID || primary["passage"] == "" || !strings.Contains(primary["url"].(string), tc.fragment) {
				t.Fatalf("passage original introuvable : %+v", primary)
			}
			if tc.values == nil {
				// The article links to the interview. The timestamp continues to point to the recording.
				if len(sources) != 2 || !strings.Contains(sources[1].(map[string]any)["url"].(string), "M3NH1GM9q5Y&t=1260s") {
					t.Fatalf("lien horodaté perdu : %+v", sources)
				}
				return
			}
			metrics := row["chiffres"].([]any)
			if len(metrics) != len(tc.values) {
				t.Fatalf("chiffres inattendus : %+v", metrics)
			}
			for i, value := range tc.values {
				fact := metrics[i].(map[string]any)
				if fact["value"] != value || fact["sourceId"] != tc.sourceID {
					t.Errorf("chiffre ou source incorrect : %+v", fact)
				}
			}
		})
	}
}
