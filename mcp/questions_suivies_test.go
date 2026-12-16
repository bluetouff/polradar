package main

import (
	"encoding/json"
	"fmt"
	"path/filepath"
	"testing"
	"time"
)

// Exécuter les requêtes fournies par le site, sans reconstruire leurs paramètres.
func TestPublishedQuestionsSuivies(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("Édition antérieure au suivi des questions")
	}
	var index struct {
		SourceCommit string
		Dossiers     []struct {
			ID, Version, Candidate, Status string
			Answer                         *string
			Interventions                  []struct{ Version string }
			Votes                          []struct{ ID, Version string }
			Calls                          []struct {
				Name      string
				Arguments map[string]any
			}
		}
	}
	if err := readData(filepath.Join(c.root, "api", "questions-suivies.json"), 1<<20, &index); err != nil || index.SourceCommit != c.commit || len(index.Dossiers) < 9 {
		t.Fatal("Dossiers absents ou incompatibles", err)
	}
	h := protocol(store, openUsage(t.TempDir(), time.Now()))
	count := 0
	for _, d := range index.Dossiers {
		if (d.Status == "documente") != (d.Answer != nil) {
			t.Fatalf("%s : état incohérent", d.ID)
		}
		measures := map[string]bool{d.Version: true}
		votes := map[string]string{}
		for _, v := range d.Votes {
			measures[v.Version] = true
			votes[v.ID] = v.Version
		}
		for _, s := range d.Interventions {
			measures[s.Version] = true
		}
		for _, q := range d.Calls {
			if q.Arguments["expectedRevision"] != c.commit {
				t.Fatalf("%s : appel sans révision", d.ID)
			}
			r := runTool(h, q.Name, q.Arguments)
			var msg struct {
				Result struct {
					IsError           bool
					StructuredContent output
				}
			}
			if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &msg) != nil || msg.Result.IsError || msg.Result.StructuredContent.Empty || msg.Result.StructuredContent.Commit != c.commit {
				t.Fatalf("%s : réponse invalide de %s", d.ID, q.Name)
			}
			data, ok := msg.Result.StructuredContent.Data.(map[string]any)
			if !ok {
				t.Fatalf("%s : réponse sans données", d.ID)
			}
			switch q.Name {
			case "polradar_measure":
				ref := fmt.Sprintf("%v-v%v", q.Arguments["id"], q.Arguments["version"])
				if !measures[ref] || data["versionDemandee"] != ref {
					t.Fatalf("%s : version inattendue %v", d.ID, data["versionDemandee"])
				}
				delete(measures, ref)
			case "polradar_votes":
				id, _ := q.Arguments["ballot"].(string)
				entries, _ := data["resultats"].([]any)
				if len(entries) != 1 || votes[id] == "" || q.Arguments["candidate"] != d.Candidate {
					t.Fatalf("%s : sélection de vote ambiguë", d.ID)
				}
				v, ok := entries[0].(map[string]any)
				if !ok || v["candidate"] != d.Candidate || v["versionId"] != votes[id] || v["ballotId"] != id {
					t.Fatalf("%s : scrutin incompatible", d.ID)
				}
				delete(votes, id)
			default:
				t.Fatalf("Appel inattendu %s", q.Name)
			}
			count++
		}
		if len(measures)+len(votes) > 0 {
			t.Fatalf("%s : des pièces manquent", d.ID)
		}
	}
	t.Logf("%d appels vérifiés dans %d dossiers", count, len(index.Dossiers))
}
