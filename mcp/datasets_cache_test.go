package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

func putCollectionFixture(t *testing.T, root, file string, payload []byte) {
	t.Helper()
	p := filepath.Join(root, "api", file)
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, payload, 0o600); err != nil {
		t.Fatal(err)
	}
}

func TestPublishedCollectionCachePreservesRevisionAndView(t *testing.T) {
	first, next := fixture(t), fixture(t)
	link := filepath.Join(t.TempDir(), "site")
	if err := os.Symlink(first, link); err != nil {
		t.Fatal(err)
	}
	corpus := store{root: link}
	initial, err := corpus.load()
	if err != nil {
		t.Fatal(err)
	}

	exact := dataArgs{Collection: "economie", ID: "serie", ExpectedRevision: initial.commit}
	value, empty, err := initial.publicData(exact)
	if err != nil || empty {
		t.Fatalf("fiche initiale introuvable : %v", err)
	}
	if rows, err := initial.answerRecords("economie"); err != nil || len(rows) != 1 || rows[0].str("id") != exact.ID {
		t.Fatalf("la réponse libre doit lire le même jeu publié : %v", err)
	}
	body, _ := json.Marshal(value)
	returned := value.(map[string]any)["publication"].(record)
	returned["title"][0] = 'x'
	delete(returned, "observations")
	var readers sync.WaitGroup
	for range 8 {
		readers.Go(func() {
			roundTrip, empty, err := initial.publicData(exact)
			equal, _ := json.Marshal(roundTrip)
			if err != nil || empty || !bytes.Equal(equal, body) {
				t.Error("le cache a exposé les buffers de l’édition")
			}
		})
	}
	readers.Wait()

	const nextTitle = "Nouvelle série vérifiée"
	putCollectionFixture(t, next, "economie.json", []byte(`{"series":[{"id":"serie","title":"`+nextTitle+`"}]}`))
	newRevision := strings.Repeat("b", 40)
	if err := os.WriteFile(filepath.Join(next, "build.json"), []byte(`{"sourceCommit":"`+newRevision+`"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(next, link+"-next"); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(link+"-next", link); err != nil {
		t.Fatal(err)
	}
	active, err := corpus.load()
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := active.publicData(exact); !errors.Is(err, errRevision) {
		t.Fatalf("révision antérieure acceptée : %v", err)
	}
	fresh, empty, err := active.publicData(dataArgs{Collection: "economie", Query: "nouvelle serie", ExpectedRevision: newRevision})
	search, _ := json.Marshal(fresh)
	if err != nil || empty || !bytes.Contains(search, []byte(nextTitle)) {
		t.Fatalf("l’index ne suit pas la bascule : %s, %v", search, err)
	}
	original, empty, err := initial.publicData(exact)
	o, _ := json.Marshal(original)
	if err != nil || empty || !bytes.Equal(o, body) {
		t.Fatalf("l’ancienne édition épinglée a changé : %s, %v", o, err)
	}
}

func TestPublishedCollectionCacheRejectsBadEditionsAndBoundsRetention(t *testing.T) {
	root := fixture(t)
	commit := strings.Repeat("a", 40)
	putCollectionFixture(t, root, "contrat-donnees.json", []byte(`{"version":1,"collections":{"corpus":1,"economie":1,"debats":1,"graphiques":1}}`))
	c, err := (&store{root: root}).load()
	if err != nil {
		t.Fatal(err)
	}
	putCollectionFixture(t, root, "debats.json", []byte(`{"sourceCommit":"`+strings.Repeat("b", 40)+`","items":[{"id":"debat","title":"Un débat"}]}`))
	request := dataArgs{Collection: "debats", ID: "debat"}
	if _, _, err := c.publicData(request); !errors.Is(err, invalidCorpus) {
		t.Fatalf("un débat d’une autre édition est retourné : %v", err)
	}
	putCollectionFixture(t, root, "debats.json", []byte(`{"sourceCommit":"`+commit+`","items":[{"id":"debat","title":"Un débat"}]}`))
	if _, empty, err := c.publicData(request); err != nil || empty || c.publications.items["debats"] == nil {
		t.Fatalf("une collection conforme doit pouvoir être chargée après un échec : %v", err)
	}
	putCollectionFixture(t, root, collections["graphiques"].file, []byte(`{"items":[{"id":"graph","title":"Évolution"}]}`))
	if _, empty, err := c.publicData(dataArgs{Collection: "graphiques", ID: "graph"}); err != nil || empty || c.publications.items["graphiques"] == nil {
		t.Fatalf("Un graphique doit être accessible par son identifiant : %v", err)
	}
	oversized := `{"series":[{"id":"serie","title":"Série","description":"` + strings.Repeat("x", cachedCollectionPayloadLimit) + `"}]}`
	putCollectionFixture(t, root, "economie.json", []byte(oversized))
	if _, empty, err := c.publicData(dataArgs{Collection: "economie", ID: "serie"}); err != nil || empty || c.publications.items["economie"] != nil {
		t.Fatalf("une collection au-delà du budget doit rester lisible hors cache : %v", err)
	}
	padded := strings.Repeat(" ", answerCollectionLimit) + `{"series":[{"id":"serie","title":"Série"}]}`
	putCollectionFixture(t, root, "economie.json", []byte(padded))
	if _, empty, err := c.publicData(dataArgs{Collection: "economie", ID: "serie"}); err != nil || empty || c.publications.items["economie"] != nil {
		t.Fatalf("une collection documentée plus grande reste lisible par l’outil général : %v", err)
	}
	if _, err := c.answerRecords("economie"); !errors.Is(err, invalidCorpus) {
		t.Fatalf("la limite propre aux réponses libres doit rester appliquée : %v", err)
	}
}

func TestPublicationCacheSharesBoundedSpaceWithinEdition(t *testing.T) {
	for _, name := range []string{"sources", "radar"} {
		t.Run(name, func(t *testing.T) {
			root := fixture(t)
			commit := strings.Repeat("a", 40)
			putCollectionFixture(t, root, "contrat-donnees.json", []byte(`{"version":1,"collections":{"corpus":1,"sources":1,"radar":1}}`))
			c, err := (&store{root: root}).load()
			if err != nil {
				t.Fatal(err)
			}
			def := collections[name]
			payload := []byte(`{"sourceCommit":"` + commit + `","items":[{"id":"test","title":"Texte","description":"` + strings.Repeat("x", cachedCollectionPayloadLimit) + `"}]}`)
			putCollectionFixture(t, root, def.file, payload)
			first, err := c.publishedCollection(name, def, publicCollectionLimit)
			if err != nil || first.byID == nil || first.publication("test") == nil {
				t.Fatalf("Index absent : %v", err)
			}
			used := c.publications.retained
			again, err := c.publishedCollection(name, def, answerCollectionLimit)
			if err != nil || again != first || used <= cachedCollectionPayloadLimit || used > answerCollectionLimit || c.publications.retained != used {
				t.Fatalf("Réutilisation du cache incorrecte : %v", err)
			}
			limited, err := (&store{root: root}).load()
			if err != nil {
				t.Fatal(err)
			}
			limited.publications.retained = cachedPublicationBudget - used + 1
			uncached, err := limited.publishedCollection(name, def, publicCollectionLimit)
			if err != nil || uncached.byID != nil || uncached.publication("test") == nil || limited.publications.items[name] != nil {
				t.Fatalf("Lecture hors cache incorrecte : %v", err)
			}
			padded := append(bytes.Repeat([]byte(" "), answerCollectionLimit), payload...)
			putCollectionFixture(t, root, def.file, padded)
			if _, err := limited.answerRecords(name); !errors.Is(err, invalidCorpus) {
				t.Fatalf("Limite de lecture dépassée : %v", err)
			}
		})
	}
}
