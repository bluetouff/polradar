package main

import (
	"encoding/json"
	"maps"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/jsonschema-go/jsonschema"
)

func TestIndicatorLimitsContract(t *testing.T) {
	// Existing clients may retain the closed schema from the previous service.
	props := toolOutput(answerTool)["properties"].(map[string]any)
	schema := props["donnees"].(*jsonschema.Schema).Properties["indicateurs"].Items
	expected := []string{"auteur", "conditions", "id", "limites", "methode", "resume", "url", "versionId"}
	if got := slices.Sorted(maps.Keys(schema.Properties)); !slices.Equal(got, expected) || schema.Properties["limites"].Type != "string" {
		t.Fatalf("contrat des indicateurs modifié %v", got)
	}
	for _, tc := range []struct{ raw, want string }{
		{`{"limits":"Texte initial."}`, "Texte initial."},
		{`{"limits":"Limite.","dates":{"reviewedOn":"2026-12-09"},"caveat":"Précision.","review":{"message":"Revue à refaire."}}`, "Revue à refaire.\nPrécision.\nLimite.\nRevue du 2026-12-09."},
		{`{"limits":"Même réserve.","caveat":"Même réserve.","review":{"message":null}}`, "Même réserve."},
	} {
		var item record
		if err := json.Unmarshal([]byte(tc.raw), &item); err != nil {
			t.Fatal(err)
		}
		if got, err := indicatorLimits(item); err != nil || got != tc.want {
			t.Fatalf("limites %q, erreur %v", got, err)
		}
	}
	for _, key := range []string{"dates", "review"} {
		if _, err := indicatorLimits(record{key: json.RawMessage(`[]`)}); err != invalidCorpus {
			t.Fatalf("%s incohérent accepté", key)
		}
	}
}

func TestPublishedDocumentaryIndicators(t *testing.T) {
	store := publishedStore(t)
	d, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	const collection = "indicateurs-documentaires"
	if d.contract.major(collection) != dataMajor {
		t.Skip("édition antérieure aux indicateurs documentaires")
	}
	var exported struct{ Items []record }
	if err := readData(d.root+"/api/"+collection+".json", answerCollectionLimit, &exported); err != nil {
		t.Fatal(err)
	}
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	t.Run("réserve et revue dans la réponse courte", func(t *testing.T) {
		answer := answerArgsThroughTransports(t, h, answerArgs{Question: "Quel âge de départ à la retraite proposent Marine Le Pen et Gabriel Attal ?", Format: "court", ExpectedRevision: d.commit})
		group, _ := answerAt(answer.Data, "/indicateurs")
		rows, ok := group.([]any)
		if !ok || len(rows) != 2 {
			t.Fatal("repères absents")
		}
		for _, row := range rows {
			indicator := row.(map[string]any)
			id := indicator["id"]
			i := slices.IndexFunc(exported.Items, func(item record) bool { return item.str("id") == id })
			if i < 0 {
				t.Fatal("repère absent de la publication", id)
			}
			item := exported.Items[i]
			var dates record
			if err := json.Unmarshal(item["dates"], &dates); err != nil {
				t.Fatal(err)
			}
			for _, note := range []string{item.str("limits"), item.str("caveat"), dates.str("reviewedOn")} {
				if note != "" && strings.Count(indicator["limites"].(string), note) != 1 {
					t.Fatalf("réserve absente ou répétée pour %v", id)
				}
			}
		}
	})
	base := restPrefix + "donnees/" + collection
	lists := call(h, http.MethodGet, base+"?expectedRevision="+d.commit, "", nil)
	var discovery output
	if lists.Code != http.StatusOK || json.Unmarshal(lists.Body.Bytes(), &discovery) != nil {
		t.Fatalf("Liste indisponible : %s", lists.Body)
	}
	expectComparisonFields(t, discovery.Data, map[string]any{
		"/total": float64(len(exported.Items)), "/suivant": nil,
	})
	for _, item := range exported.Items {
		id := item.str("id")
		t.Run(id, func(t *testing.T) {
			rest := call(h, http.MethodGet, base+"/"+id+"?expectedRevision="+d.commit, "", nil)
			rpc := runTool(h, "polradar_donnees", dataArgs{Collection: collection, ID: id, ExpectedRevision: d.commit})
			var fromREST, fromText output
			var fromMCP struct {
				Result struct {
					IsError           bool
					StructuredContent output
					Content           []struct{ Text string }
				}
			}
			if rest.Code != http.StatusOK || rpc.Code != http.StatusOK ||
				json.Unmarshal(rest.Body.Bytes(), &fromREST) != nil ||
				json.Unmarshal(rpc.Body.Bytes(), &fromMCP) != nil || fromMCP.Result.IsError ||
				len(fromMCP.Result.Content) != 1 ||
				json.Unmarshal([]byte(fromMCP.Result.Content[0].Text), &fromText) != nil ||
				!reflect.DeepEqual(fromREST, fromMCP.Result.StructuredContent) ||
				!reflect.DeepEqual(fromREST, fromText) || fromREST.Commit != d.commit {
				t.Fatalf("REST, MCP structuré ou texte divergent : %s", id)
			}
			var want any
			raw, _ := json.Marshal(item)
			if json.Unmarshal(raw, &want) != nil {
				t.Fatal("Objet exporté invalide")
			}
			expectComparisonFields(t, fromREST.Data, map[string]any{"/publication": want})
		})
	}
	oldRevision := call(h, http.MethodGet, base+"?expectedRevision="+strings.Repeat("0", 40), "", nil)
	if oldRevision.Code != http.StatusConflict {
		t.Fatalf("Révision incompatible acceptée : %d", oldRevision.Code)
	}
}
