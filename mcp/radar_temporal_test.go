package main

import (
	"errors"
	"testing"
)

func TestRadarTemporalChanges(t *testing.T) {
	day := func(id, date, pub string, a, b float64) explorerRow {
		return explorerRow{ID: id, Survey: id, Round: "premier", End: date, Published: pub, Results: []explorerScore{{ID: "a", Value: &a}, {ID: "b", Value: &b}}}
	}
	d := &explorerData{AsOf: "2026-03-16", names: map[string]string{"a": "Alice", "b": "Boris"}, Rows: []explorerRow{
		day("one", "2026-03-08", "2026-03-08", 22, 18), day("two", "2026-03-09", "2026-03-10", 18, 18), day("three", "2026-03-11", "2026-03-11", 22, 18),
	}}
	doc := &analysisDocument{questionnaires: map[string]string{"one": "https://example.org/a", "two": "https://example.org/b", "three": "https://example.org/c"}}
	days := 7
	a := radarArgs{Mode: "synthese", Vue: "affirmation", Candidat: "a", Adversaire: "b", Depuis: "2026-03-09", Frequence: "toujours", Jours: &days}
	if !d.filters(radarWatch, &a) {
		t.Fatal("Intervalle refusé")
	}
	v, err := d.compareAssertions(a, doc)
	if err != nil {
		t.Fatal(err)
	}
	flip := v["premierChangement"].(explorerFields)
	if flip["date"] != "2026-03-10" || flip["publication"].(explorerFields)["id"] != "two" || v["initial"].(explorerFields)["verdict"] != "verifie" || v["final"].(explorerFields)["verdict"] != "verifie" || d.AsOf != "2026-03-16" {
		t.Fatalf("Deux changements masqués %+v", v)
	}
	a.Depuis = "2026-03-10"
	v, err = d.compareAssertions(a, doc)
	if err != nil {
		t.Fatal(err)
	}
	flip = v["premierChangement"].(explorerFields)
	if flip["date"] != "2026-03-16" || flip["sortie"].(explorerFields)["id"] != "two" || flip["publications"] != 0 || v["initial"].(explorerFields)["egalites"] != 1 || v["initial"].(explorerFields)["inverses"] != 0 {
		t.Fatal("Égalité confondue avec une avance ou sortie mal qualifiée")
	}
	delete(doc.questionnaires, "two")
	if _, err := d.compareAssertions(a, doc); !errors.Is(err, invalidCorpus) {
		t.Fatal("Questionnaire manquant ignoré")
	}
	for _, since := range []string{"2026-02-31", "2026-03-16", "2026-03-17", "2025-01-01"} {
		a.Depuis = since
		if d.filters(radarWatch, &a) {
			t.Fatal("Intervalle invalide accepté", since)
		}
	}
}
