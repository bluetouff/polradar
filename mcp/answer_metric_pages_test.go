package main

import (
	"encoding/hex"
	"strings"
	"testing"
)

func TestReviewedMetricLocations(t *testing.T) {
	if len(metricPages) == 0 {
		t.Fatal("empty metric page registry")
	}
	for id, p := range metricPages {
		sum, err := hex.DecodeString(p.SHA256)
		if err != nil || len(sum) != 32 || p.Source == "" || p.Locator == "" || p.Revision < 1 || id == "" || !strings.HasPrefix(p.Document, "https://") || answerDocumentURL(p.Document) != p.Document {
			t.Fatalf("invalid reviewed document for %s", id)
		}
		source := answerSource{ID: p.Source, URL: p.Document, Passage: p.Locator}
		anchored, ok := p.match(p.Revision, p.Metric, source)
		if !ok || !strings.HasPrefix(anchored.URL, p.Document+"#page=") || anchored.Passage != source.Passage {
			t.Fatalf("unresolved page for %s", id)
		}
		if _, ok := p.match(p.Revision+1, p.Metric, source); ok {
			t.Fatal("reused a different edition")
		}
		if _, ok := p.match(p.Revision, p.Metric+"-other", source); ok {
			t.Fatal("reused a different metric")
		}
		for _, bad := range []answerSource{
			{ID: source.ID, URL: source.URL + "#section", Passage: source.Passage},
			{ID: source.ID, URL: source.URL + "?q=1", Passage: source.Passage},
			{ID: source.ID, URL: source.URL, Passage: "different"},
			{ID: "other", URL: source.URL, Passage: source.Passage},
			{ID: source.ID, URL: "https://other.example/file.pdf", Passage: source.Passage},
		} {
			if _, ok := p.match(p.Revision, p.Metric, bad); ok {
				t.Errorf("overrode a conflicting reference: %s", id)
			}
		}
	}
}

func TestMetricEvidenceTotalAndSubset(t *testing.T) {
	const url = "https://example.org/habitat"
	item := answerItem{
		ID: "homes", Version: "homes-v1", Title: "Réhabiliter les logements municipaux",
		Sources: []answerSource{{ID: "homes", URL: url, Document: "Plan municipal", Passage: "Fiche logement"}},
		Facts: []answerFact{
			{Label: "Logements municipaux", Value: "200", Unit: "logements par an", SourceID: "homes"},
			{Label: "Dont logements vacants", Value: "50", Unit: "logements par an", SourceID: "homes"},
		},
	}
	m := measure{Description: "Deux cents logements, dont cinquante vacants."}
	terms := []string{"logements", "total", "vacants"}
	topic := "combien de logements au total et combien de logements vacants"
	if !metricEvidenceMatches(item, m, terms, topic) {
		t.Fatal("labelled subset not identified")
	}
	item.Facts[0], item.Facts[1] = item.Facts[1], item.Facts[0]
	if !metricEvidenceMatches(item, m, terms, topic) {
		t.Fatal("result depends on order")
	}
	item.Facts[0].Unit = "logements par mois"
	if metricEvidenceMatches(item, m, terms, topic) {
		t.Fatal("incompatible frequencies")
	}
	item.Facts[0].Unit = "logements par an"
	item.Facts[0].Label = "Logements vacants"
	if metricEvidenceMatches(item, m, terms, topic) {
		t.Fatal("invented a subset")
	}
}

func TestMetricConditionRequiresExplicitPopulation(t *testing.T) {
	const url = "https://example.org/mesure"
	item := answerItem{
		Title:   "Aide générale et aide pour les familles nombreuses",
		Sources: []answerSource{{ID: "dossier", URL: url, Document: "Plan municipal", Passage: "Aides familiales"}},
		Facts: []answerFact{
			{Label: "Aide générale", Unit: "€", SourceID: "dossier", Value: "30"},
			{Label: "Aide pour les familles nombreuses", Unit: "€", SourceID: "dossier", Value: "50"},
		},
	}
	claim := programmeClaim{condition: "en cas de familles nombreuses"}
	if !metricClaimSupported(claim, item) {
		t.Fatal("population documented in both title and metric")
	}
	for _, bad := range []programmeClaim{
		{condition: "en cas de familles monoparentales"},
		{condition: "sauf familles nombreuses"},
		{condition: claim.condition, negative: true},
	} {
		if metricClaimSupported(bad, item) {
			t.Fatalf("unverified condition %+v", bad)
		}
	}
	item.Facts[1].Label = "Autre aide"
	if metricClaimSupported(claim, item) {
		t.Fatal("population not attributed to this value")
	}
}
