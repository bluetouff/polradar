package main

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestRetrievalIndexRetiresAfterValidRelease(t *testing.T) {
	first, second := fixture(t), fixture(t)
	secondCorpus := filepath.Join(second, corpusExport)
	valid, err := os.ReadFile(secondCorpus)
	if err != nil {
		t.Fatal(err)
	}
	valid = bytes.ReplaceAll(valid, []byte("https://example.org/programme"), []byte("https://example.org/nouvelle-edition"))
	if err := os.WriteFile(secondCorpus, []byte("{}"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(second, "build.json"), []byte(`{"sourceCommit":"`+strings.Repeat("b", 40)+`"}`), 0600); err != nil {
		t.Fatal(err)
	}
	link := filepath.Join(t.TempDir(), "site")
	if err := os.Symlink(first, link); err != nil {
		t.Fatal(err)
	}
	s := store{root: link}
	old, err := s.load()
	if err != nil {
		t.Fatal(err)
	}
	query := []retrievalQuery{{topic: "étude de cas service public", people: []candidate{old.people["exemple"]}}}
	old.retrieval.find(old, nil)
	acquired := make(chan struct{})
	resume := make(chan struct{}, 1)
	defer close(resume)
	results := make(chan []answerItem, 1)
	// Pause a reader after ranking, while it owns the search lock.
	for i := range old.retrieval.index.items {
		entry := &old.retrieval.index.items[i]
		if entry.item.ID == "mesure" {
			item := entry.item
			entry.expand = func([]candidate, bool) []answerItem {
				close(acquired)
				<-resume
				return []answerItem{item}
			}
			break
		}
	}
	go func() {
		items, err := old.retrieval.find(old, query)
		if err != nil {
			t.Error(err)
		}
		results <- items
	}()
	select {
	case <-acquired:
	case <-time.After(3 * time.Second):
		t.Fatal("le lecteur n’a pas atteint le rendu de la pièce")
	}
	incoming := link + "-next"
	if err := os.Symlink(second, incoming); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(incoming, link); err != nil {
		t.Fatal(err)
	}
	type loaded struct {
		value *snapshot
		err   error
	}
	load := func() <-chan loaded {
		done := make(chan loaded, 1)
		go func() {
			value, err := s.load()
			done <- loaded{value, err}
		}()
		return done
	}
	select {
	case invalid := <-load():
		if invalid.err == nil || invalid.value != nil || s.current != old {
			t.Fatal("un corpus invalide ne doit pas évincer l’édition servie")
		}
	case <-time.After(3 * time.Second):
		t.Fatal("la vérification du corpus invalide ne doit pas attendre le lecteur")
	}
	if err := os.WriteFile(secondCorpus, valid, 0600); err != nil {
		t.Fatal(err)
	}
	validLoad := load()
	select {
	case <-validLoad:
		t.Fatal("la bascule doit attendre le lecteur en cours")
	case <-time.After(50 * time.Millisecond):
	}
	resume <- struct{}{}
	next := <-validLoad
	if next.err != nil || next.value == nil || next.value == old {
		t.Fatalf("nouvelle édition non installée : %v", next.err)
	}
	old.retrieval.mu.Lock()
	retired := old.retrieval.retired && old.retrieval.index == nil
	old.retrieval.mu.Unlock()
	if after, err := old.retrieval.find(old, query); !retired || err != nil || len(after) != 0 {
		t.Fatal("un ancien lecteur ne doit pas reconstruire l’index évincé")
	}
	if matches := <-results; len(matches) == 0 || matches[0].Sources[0].URL != "https://example.org/programme#section" {
		t.Fatalf("la recherche en cours doit conserver son édition : %+v", matches)
	}
	if matches, err := next.value.retrieval.find(next.value, query); err != nil || len(matches) == 0 || matches[0].Sources[0].URL != "https://example.org/nouvelle-edition#section" {
		t.Fatalf("la nouvelle édition doit utiliser son propre index : %+v", matches)
	}
}
