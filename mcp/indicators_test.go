package main

import (
	"encoding/json"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"
)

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
