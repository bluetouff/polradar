package main

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func TestCompiledRetrievalRejectsCorruptIndexAndKeepsFallback(t *testing.T) {
	root := fixture(t)
	body, err := os.ReadFile(filepath.Join(root, corpusExport))
	if err != nil {
		t.Fatal(err)
	}
	marker := fmt.Sprintf(`{"sourceCommit":"%s","sha256":{"api/corpus.json":"%x"}}`, strings.Repeat("a", 40), sha256.Sum256(body))
	if err := os.WriteFile(filepath.Join(root, "build.json"), []byte(marker), 0600); err != nil {
		t.Fatal(err)
	}
	if err := precompileRetrieval(root); err != nil {
		t.Fatal(err)
	}
	c, err := (&store{root: root}).load()
	if err != nil {
		t.Fatal(err)
	}
	index, err := c.readCompiledRetrievalIndex()
	if err != nil {
		t.Fatal(err)
	}
	query := []retrievalQuery{{topic: "étude de cas service public"}}
	expected := index.find(query)
	if len(expected) == 0 {
		t.Fatal("le test doit restituer une fiche")
	}
	corpusPath := filepath.Join(root, corpusExport)
	changed := strings.Replace(string(body), "Service public", "Ancien service public", 1)
	if err := os.WriteFile(corpusPath, []byte(changed), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := (&store{root: root}).load(); err == nil {
		t.Fatal("un autre corpus brut ne doit pas partager le sceau de l’index")
	}
	if err := os.WriteFile(corpusPath, body, 0600); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, compiledRetrievalPath)
	file, err := os.OpenFile(path, os.O_APPEND|os.O_WRONLY, 0600)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := file.WriteString("{}\n"); err != nil {
		t.Fatal(err)
	}
	if err := file.Close(); err != nil {
		t.Fatal(err)
	}
	if _, err := c.readCompiledRetrievalIndex(); err == nil {
		t.Fatal("un index altéré doit être écarté")
	}
	if got, err := c.retrieval.find(c, query); err != nil || !reflect.DeepEqual(got, expected) {
		t.Fatalf("le lecteur de secours change la réponse : %+v / %+v", got, expected)
	}
}

func TestPublishedCompiledIndexMatchesLive(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	if c.compiledRetrievalDigest == "" {
		t.Skip("édition archivée sans index précompilé")
	}
	compiled, err := c.readCompiledRetrievalIndex()
	if err != nil {
		t.Fatal(err)
	}
	live, err := c.buildRetrievalIndex()
	if err != nil {
		t.Fatal(err)
	}
	if len(compiled.items) != len(live.items) || !reflect.DeepEqual(compiled.postings, live.postings) || !reflect.DeepEqual(compiled.publicIDs, live.publicIDs) || !reflect.DeepEqual(compiled.passages, live.passages) {
		t.Fatal("le build a changé les entrées ou le classement de recherche")
	}
	for i := range live.items {
		// Both nil and an empty list represent no values for an optional facet.
		got, err := json.Marshal(compiled.items[i].facets)
		if err != nil {
			t.Fatal(err)
		}
		want, err := json.Marshal(live.items[i].facets)
		if err != nil {
			t.Fatal(err)
		}
		if string(got) != string(want) {
			t.Fatalf("Les filtres diffèrent après précompilation pour %s", live.items[i].item.ID)
		}
	}
	for _, query := range []retrievalQuery{
		{question: "Dette publique en millions d’euros au 2025-Q3", topic: "dette publique en millions d euros au 2025 q3"},
		{topic: "retraite age legal conditions depart", people: []candidate{c.people["retailleau"]}},
		{topic: "organisation justice independance magistrats", people: []candidate{c.people["fauvergue"]}},
		{topic: "les propositions pour la souverainete energetique"},
	} {
		got, want := compiled.find([]retrievalQuery{query}), live.find([]retrievalQuery{query})
		if !reflect.DeepEqual(got, want) {
			t.Errorf("le rendu compilé diffère du rendu dynamique pour %q : %+v / %+v", query.topic, got, want)
		}
	}
}
