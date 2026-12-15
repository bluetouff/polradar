package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func TestMunicipalFacts(t *testing.T) {
	for _, raw := range []string{`{"poverty":101}`, `{"median":null}`, `{"sales":4,"price":3000}`, `{"sales":"boundary","price":23}`, `{"debt":"0"}`, `{"unemployment":-1}`} {
		var row record
		if json.Unmarshal([]byte(raw), &row) != nil || validMunicipalValues(row) {
			t.Error(raw)
		}
	}
	for _, tc := range []struct{ key, raw, want string }{
		{"poverty", "3", "≤ 3"}, {"poverty", "97.0", "≥ 97"}, {"median", `"C"`, ""}, {"debt", "0", "0"},
	} {
		for _, metric := range municipalMetrics {
			if metric.key != tc.key {
				continue
			}
			f, note := metric.read(record{tc.key: json.RawMessage(tc.raw)})
			if tc.want == "" && note == "" || tc.want != "" && (note != "" || f.Value != tc.want) {
				t.Errorf("%s: %+v %s", tc.raw, f, note)
			}
		}
	}
}
func TestMunicipalIntentScope(t *testing.T) {
	d := territories{Names: map[string]string{"75056": "Paris", "76351": "Le Havre", "35238": "Rennes"}}
	d.indexPlaces()
	for _, q := range []string{"Quel candidat propose de réduire le chômage à Paris ?", "Taux de chômage national", "Dette de Paris et Rennes", "unemployment insurance in Paris", "Prix immobilier à Paris en 1980"} {
		_, words := municipalQuery(q)
		if len(d.resolvePlace(words)) != 0 {
			t.Error(q)
		}
	}
	for _, q := range []string{"chômage au Havre", "unemployment rate in Le Havre", "chômage 76351"} {
		_, words := municipalQuery(q)
		if got := d.resolvePlace(words); len(got) != 1 || got[0] != "76351" {
			t.Error(q)
		}
	}
}

func TestPublishedMunicipalEconomy(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.contract.check("territoires") != nil {
		t.Skip("édition antérieure aux territoires")
	}
	d, err := c.loadTerritories()
	if err != nil {
		t.Fatal(err)
	}
	if d.Economy == nil {
		t.Skip("édition antérieure aux séries communales")
	}
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	for _, tc := range []struct{ question, lang, code, field, source string }{
		{"Revenu médian à Rennes", "fr", "35238", "median", "income"},
		{"Marseille poverty rate", "en", "13055", "poverty", "income"},
		{"Chômage à Ajaccio", "fr", "2A004", "unemployment", "work"},
		{"Paris house prices", "en", "75056", "price", "price"},
		{"Dette par habitant 2A001", "fr", "2A001", "debt", "accounts"},
	} {
		data, err := c.municipalData(d, tc.code)
		if err != nil || data == nil {
			t.Fatal(tc.code, err)
		}
		for _, mode := range []string{"", "recherche"} {
			out := answerArgsThroughTransports(t, h, answerArgs{Question: tc.question, Language: tc.lang, Mode: mode, ExpectedRevision: c.commit})
			expectComparisonFields(t, out.Data, map[string]any{"/intention": "territoire", "/etat": "documente", "/resultats/0/id": tc.code, "/resultats/0/chiffres/0/valeur": string(data.Values[tc.field]), "/resultats/0/chiffres/0/urlSource": data.Sources[tc.source]})
		}
	}
	out := answerThroughTransports(t, h, "Niveau de vie médian à Saint-Denis", c.commit)
	expectComparisonFields(t, out.Data, map[string]any{"/etat": "ambigu", "/motif": "commune_a_preciser"})
	for _, q := range []string{"Prix au m² à Armix", "Armix poverty rate", "Unemployment in Mamoudzou"} {
		out = answerThroughTransports(t, h, q, c.commit)
		expectComparisonFields(t, out.Data, map[string]any{"/etat": "partiel"})
		if fact, ok := answerAt(out.Data, "/resultats/0/chiffres/0"); ok {
			t.Errorf("%s: %v", q, fact)
		}
	}
	for _, code := range []string{"97501", "75101"} {
		out, empty, err := c.territory(territoryArgs{Code: code})
		if err != nil || empty || out.(map[string]any)["economie"] != nil {
			t.Errorf("%s : une commune hors champ doit rester consultable", code)
		}
	}
	value, empty, err := c.territory(territoryArgs{Code: "35238"})
	if err != nil || empty {
		t.Fatal(err)
	}
	row := value.(map[string]any)
	if row["inventaireSRU"] == nil || row["accessibiliteGeneralistes"] == nil || !strings.HasSuffix(row["economie"].(*municipalReading).URL, "/35.json") {
		t.Fatal("séries de Rennes incomplètes")
	}
}
