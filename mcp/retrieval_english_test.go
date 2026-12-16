package main

import (
	"slices"
	"testing"
)

func TestEnglishExplainerRanking(t *testing.T) {
	ed := englishEdition{explainers: map[string]englishExplainer{}, terms: explainerIndex{}}
	for _, doc := range []englishExplainer{
		{ID: "ports", Title: "Rules for ports", Description: "Shipping lanes", SearchTerms: "dredging estuaries tidal"},
		{ID: "water", Title: "Water supply", Description: "Water pipes", SearchTerms: "ports rules ports"},
		{ID: "bridges", Title: "Bridge repairs", Description: "Budget of 125,000 euros"},
		{ID: "fares", Title: "Train fares", Description: "Ticket prices"},
		{ID: "seeds", Title: "Plant varieties", Description: "Plant breeding"},
		{ID: "cycling", Title: "Bicycle lanes", Description: "Cycle traffic"},
	} {
		ed.explainers[doc.ID] = doc
		ed.terms.add(doc)
	}
	for q, id := range map[string]string{
		"How does dredging affect a tidal estuary?": "ports",
		"Rules for ports":        "ports",
		"125000 for the bridges": "bridges",
		"estuary estuary":        "",
		"What should one do?":    "",
		"dredging bananas":       "",
		"Cycle traffic":          "cycling",
	} {
		hits := ed.findExplainers(q)
		if (len(hits) == 0) != (id == "") || len(hits) > 0 && hits[0].ID != id {
			t.Errorf("%q: got %v, want %s", q, hits, id)
		}
	}
}

func TestEnglishExplainerMergePreservesEvidenceAndScope(t *testing.T) {
	e := englishExplainer{ID: "ports", OriginalURL: "/dossiers/ports/"}
	doc := answerItem{ID: "dossier-ports", Status: "dossier", URL: site + e.OriginalURL}
	idx := retrievalIndex{publicIDs: map[string]int{doc.ID: 0}, passages: map[string][]int{doc.ID: {1, 2}}}
	for _, text := range []string{"", "Ouverture", "Extrait précis"} {
		item := doc
		if text != "" {
			item.Passage = &documentPassage{Text: text}
		}
		idx.items = append(idx.items, retrievalItem{item: item, facets: &catalogueFacets{Type: "dossier"}})
	}
	idx.items = append(idx.items, retrievalItem{item: answerItem{ID: "other"}})
	check := func(rows, want []int, filters *answerConstraints) {
		t.Helper()
		got := idx.mergeExplainers(rows, []englishExplainer{e}, retrievalQuery{}, filters)
		if !slices.Equal(got, want) {
			t.Errorf("got %v, want %v", got, want)
		}
	}
	check([]int{3, 2}, []int{2, 3}, nil)
	check([]int{3}, []int{1, 3}, &answerConstraints{Type: "dossier"})
	check([]int{3}, []int{3}, &answerConstraints{Type: "breve"})
	check([]int{3, 0}, []int{1, 3}, nil)
	idx.items[1].item.Status = "archive"
	check(nil, []int{2}, nil)
	idx.items[0].item.URL = site + "/dossiers/other/"
	check(nil, nil, nil)
}

func TestEnglishExplainerTieIsStable(t *testing.T) {
	ed := englishEdition{explainers: map[string]englishExplainer{}, terms: explainerIndex{}}
	for _, slug := range []string{"west", "north", "east"} {
		doc := englishExplainer{ID: slug, Title: "Coastal transport"}
		ed.terms.add(doc)
		ed.explainers[slug] = doc
	}
	for range 20 {
		docs := ed.findExplainers("Coastal transport")
		if len(docs) != 2 || docs[0].ID != "east" || docs[1].ID != "north" {
			t.Fatalf("unstable order or unbounded results: %v", docs)
		}
	}
}
