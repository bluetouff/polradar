package main

import (
	"encoding/json"
	"maps"
	"testing"
)

func TestMeasurePrefersMatchingPassageCitation(t *testing.T) {
	const primary = "https://example.org/primaires/volet-energie.pdf"
	const other = "https://example.org/primaires/annexe.pdf"
	c := &snapshot{bySource: map[string]source{
		"texte":  {ID: "texte", Title: "Document de cadrage", URL: primary},
		"annexe": {ID: "annexe", Title: "Annexe de calcul", URL: other},
	}}
	m := measure{SourceRefs: []reference{
		{
			SourceID: "texte", Locator: "Barème", Fragment: "page=4",
			Fact: &sourceReferenceFact{
				Label: "Montant annuel", Subject: "Montant du soutien", Value: "170",
				Unit: "euros", Period: "an", Basis: "net", Condition: "Logement principal",
			},
		},
		{SourceID: "annexe", Locator: "Tableau récapitulatif", Fragment: "page=2"},
	}}
	same := map[string]any{
		"label": "Montant annuel", "value": 170, "unit": "euros", "period": "an",
		"condition": "Logement principal", "sourceId": "texte",
	}
	for _, tc := range []struct {
		name, field   string
		value         any
		expectedCount int
	}{
		{"même fait avec base précisée dans le passage", "", nil, 1},
		{"même base explicite", "basis", "net", 1},
		{"base explicite différente", "basis", "brut", 2},
		{"condition différente", "condition", "Logement social", 2},
		{"période différente", "period", "mois", 2},
		{"document différent", "sourceId", "annexe", 2},
		{"valeur différente", "value", 171, 2},
	} {
		t.Run(tc.name, func(t *testing.T) {
			metric := maps.Clone(same)
			if tc.field != "" {
				metric[tc.field] = tc.value
			}
			raw, err := json.Marshal(metric)
			if err != nil {
				t.Fatal(err)
			}
			m.Metrics = []json.RawMessage{raw}
			item := answerItem{}
			c.addMeasureEvidence(&item, m)
			if len(item.Facts) != tc.expectedCount || item.Facts[0].URLSource != primary+"#page=4" || item.Facts[0].Basis != "net" {
				t.Fatalf("preuve annotée absente, dupliquée ou fusionnée hors périmètre : %+v", item.Facts)
			}
		})
	}
}
