package main

import (
	"strings"
	"testing"
)

func TestPublicDataInputContract(t *testing.T) {
	schema := toolInput[dataArgs]("polradar_donnees")
	resolved, err := schema.Resolve(nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct {
		name string
		args map[string]any
		ok   bool
	}{
		{"liste sans filtre", map[string]any{"collection": "sondages"}, true},
		{"recherche", map[string]any{"collection": "parlement", "query": "école", "institution": "assemblee"}, true},
		{"période", map[string]any{"collection": "senat", "periode": "2025"}, true},
		{"filtre vide", map[string]any{"collection": "economie", "query": "", "id": "", "offset": 0}, true},
		{"identifiant ordinaire maximal", map[string]any{"collection": "sondages", "id": strings.Repeat("a", collectionIDLimit("sondages"))}, true},
		{"identifiant ordinaire trop long", map[string]any{"collection": "sondages", "id": strings.Repeat("a", collectionIDLimit("sondages")+1)}, false},
		{"identifiant de relation maximal", map[string]any{"collection": "relations", "id": strings.Repeat("a", collectionIDLimit("relations"))}, true},
		{"identifiant de relation trop long", map[string]any{"collection": "relations", "id": strings.Repeat("a", collectionIDLimit("relations")+1)}, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			if err := resolved.Validate(test.args); (err == nil) != test.ok {
				t.Fatalf("validité attendue %t, erreur %v", test.ok, err)
			}
		})
	}
}
