package main

import (
	"encoding/json"
	"reflect"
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
			f, note := metric.read(record{tc.key: json.RawMessage(tc.raw)}, false)
			if tc.want == "" && note == "" || tc.want != "" && (note != "" || f.Value != tc.want) {
				t.Errorf("%s: %+v %s", tc.raw, f, note)
			}
		}
	}
}

func TestMunicipalEnglishValues(t *testing.T) {
	for _, tc := range []struct{ key, raw, value, note string }{
		{"median", `{"median":25100}`, "€25,100 per year per consumption unit", ""},
		{"poverty", `{"poverty":3}`, "≤ 3%", ""},
		{"poverty", `{"poverty":97.0}`, "≥ 97%", ""},
		{"poverty", `{"poverty":"C"}`, "", "withheld for statistical or tax confidentiality"},
		{"unemployment", `{"unemployment":7.1}`, "7.1%", ""},
		{"unemployment", `{}`, "", "data unavailable"},
		{"price", `{"sales":5,"price":10125}`, "€10,125/m²", ""},
		{"price", `{"sales":1}`, "", "1 sale from July 2021 to June 2026 (at least five sales required to publish a price)"},
		{"price", `{"sales":0}`, "", "no sales data available"},
		{"price", `{"sales":"boundary"}`, "", "municipal code or boundaries changed during this period"},
		{"debt", `{"debt":0}`, "€0 per resident", ""},
		{"revenue", `{"revenue":1234.50}`, "€1,234.50 per resident", ""},
		{"expenses", `{"expenses":659.45}`, "€659.45 per resident", ""},
	} {
		var row record
		if err := json.Unmarshal([]byte(tc.raw), &row); err != nil {
			t.Fatal(err)
		}
		for _, metric := range municipalMetrics {
			if metric.key == tc.key {
				f, note := metric.read(row, true)
				if note != tc.note || f.ValeurCitable != tc.value || f.Label == metric.label || f.Basis == metric.basis {
					t.Errorf("%s: %+v %q", tc.raw, f, note)
				}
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

func TestMunicipalQualifiersStayWithinScope(t *testing.T) {
	d := territories{Names: map[string]string{"97422": "Le Tampon", "76351": "Le Havre", "35238": "Rennes"}}
	d.indexPlaces()
	for _, tc := range []struct{ query, field, code string }{
		{"Niveau de vie par unité de consommation au Havre", "median", "76351"},
		{"Annual median income in Rennes", "median", "35238"},
		{"Share living below the poverty threshold in Le Tampon", "poverty", "97422"},
		{"Taux de chômage de la population active au Tampon", "unemployment", "97422"},
		{"Unemployment among 15–64 year olds in Le Havre", "unemployment", "76351"},
		{"Prix de vente au m² des maisons et appartements du Havre", "price", "76351"},
		{"Operating expenditure per resident in Rennes", "expenses", "35238"},
		{"Montant de la dette par habitant du Tampon", "debt", "97422"},
	} {
		fields, words := municipalQuery(tc.query)
		if len(fields) != 1 || fields[0] != tc.field || !reflect.DeepEqual(d.resolvePlace(words), []string{tc.code}) {
			t.Errorf("%s: %v %v", tc.query, fields, words)
		}
	}
	for _, query := range []string{
		"Chômage des 15 à 24 ans au Havre", "Unemployment among students in Rennes",
		"Poverty threshold in Rennes", "Pauvreté des 15 à 64 ans au Tampon",
		"Median income per household in Rennes", "Loyer au m² du Havre",
		"Operating revenue in Rennes in 2010", "Dette de Rennes ou du Havre",
	} {
		_, words := municipalQuery(query)
		if got := d.resolvePlace(words); len(got) > 0 {
			t.Errorf("%s: %v", query, got)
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
	for _, tc := range []struct{ query, label string }{
		{"Rennes median income", "Median living standard"},
		{"Marseille poverty rate", "Poverty rate"},
		{"Ajaccio unemployment rate", "Unemployment rate"},
		{"Paris house prices", "Median sale price"},
		{"Municipal debt per capita in Strasbourg", "Outstanding debt at 31 December"},
	} {
		args := answerArgs{Question: tc.query, ExpectedRevision: c.commit}
		read := func(lang string) documentaryAnswer {
			args.Language = lang
			out := answerArgsThroughTransports(t, h, args)
			body, err := json.Marshal(out.Data)
			if err != nil {
				t.Fatal(err)
			}
			var answer documentaryAnswer
			if json.Unmarshal(body, &answer) != nil || len(answer.Results) != 1 || len(answer.Results[0].Facts) != 1 {
				t.Fatalf("%s: %s", tc.query, body)
			}
			return answer
		}
		fr, en := read("fr"), read("en")
		if !reflect.DeepEqual(en, read("")) || en.Presentation == nil || en.Presentation.FieldLanguage != "en" ||
			en.Title != "Local data" || fr.Title != "Données territoriales" ||
			en.Coverage.Scope == fr.Coverage.Scope || en.Explanation == fr.Explanation || en.Links[0].Label == fr.Links[0].Label {
			t.Errorf("%s: language selection or labels", tc.query)
		}
		a, b := fr.Results[0], en.Results[0]
		x, y := a.Facts[0], b.Facts[0]
		if y.Label != tc.label || y.Basis == x.Basis || y.ValeurCitable == "" || x.Value != y.Value ||
			x.SourcePassage != y.SourcePassage || x.URLSource != y.URLSource || !reflect.DeepEqual(a.Sources, b.Sources) {
			t.Errorf("%s: %+v / %+v", tc.query, a, b)
		}
		if y.Label == "Median sale price" && !strings.Contains(y.Condition, "sales from July 2021 to June 2026") {
			t.Error(y.Condition)
		}
	}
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

func TestMunicipalSpellingAndIdentifiers(t *testing.T) {
	d := territories{Names: map[string]string{
		"93066": "Saint-Denis", "97411": "Saint-Denis", "31555": "Toulouse",
		"12345": "Belleville", "54321": "Bellevalle",
	}}
	d.indexPlaces()
	for _, tc := range []struct {
		q    string
		want []string
	}{
		{"Pauvreté à Saint-Denis (93)", []string{"93066"}},
		{"Unemployment in Saint-Denis 974", []string{"97411"}},
		{"Dette de Saint-Denis code Insee 97411", []string{"97411"}},
		{"Chômage à Saint-Denis 97", nil},
		{"Poverty in Toulouse 93066", nil},
		{"Poverty in Toulouse 2024", nil},
		{"Pauvreté à Toulosue", []string{"31555"}},
		{"Unemployment in Touluse", []string{"31555"}},
		{"Poverty in Bellevelle", []string{"12345", "54321"}},
		{"Poverty in Bellevelle 54", []string{"54321"}},
		{"Poverty in Belleville 54", nil},
		{"Poverty in Belleville", []string{"12345"}},
		{"Chômage des 15 à 24 ans à Toulosue", nil},
		{"Unemployment among students in Toulosue", nil},
		{"Poverty in Toulussez", nil},
		{"Poverty in 3155", nil},
	} {
		_, w := municipalQuery(tc.q)
		got := d.resolvePlace(w)
		if len(got) == 0 {
			got = d.placeMatch(w, true)
		}
		if !reflect.DeepEqual(got, tc.want) {
			t.Errorf("%q: got %v, want %v", tc.q, got, tc.want)
		}
	}
	for _, q := range []string{"Unemploymnet in Toulouse", "Pauvretée à Toulouse", "Taux de chômag à Toulouse"} {
		f, w := municipalQuery(municipalCorrection(q))
		if len(f) != 1 || !reflect.DeepEqual(d.resolvePlace(w), []string{"31555"}) {
			t.Errorf("%s: %v %v", q, f, w)
		}
	}
	for _, q := range []string{"Pauvretée et chômag à Toulouse", "Poverty in 31555", "povrtyyy in Toulouse", "detet à Toulouse"} {
		if got := municipalCorrection(q); got != "" {
			t.Errorf("%q corrected to %q", q, got)
		}
	}
}
