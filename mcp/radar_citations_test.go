package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestRadarCitationQuery(t *testing.T) {
	d := &explorerData{AsOf: "2026-03-08", names: map[string]string{"a": "Alice"}, Rows: []explorerRow{{Round: "premier", Published: "2026-03-02"}}}
	for _, a := range []radarArgs{{Vue: "citations"}, {Ref: "cite-duel-20261215"}, {Vue: "citations", Ref: "cite-duel-20261215"}} {
		a.Mode = "synthese"
		if !d.filters(radarWatch, &a) || a.Vue != "citations" {
			t.Fatal("Référence rejetée")
		}
	}
	for _, a := range []radarArgs{{Ref: "cite-../../etc"}, {Ref: "cite-%2f"}, {Ref: "cite-a", Vue: "registre"}, {Ref: "cite-a", Candidat: "a"}, {Vue: "citations", Depuis: "2026-03-05"}, {Vue: "citations", Date: "2026-03-05"}, {Vue: "citations", Format: "court"}, {Vue: "citations", Question: "citation"}, {Vue: "citations", Limit: 1}, {Vue: "citations", Frequence: "jamais"}, {Vue: "citations", Ref: "mem-a"}} {
		a.Mode = "synthese"
		if d.filters(radarWatch, &a) {
			t.Fatalf("Filtre ignoré %+v", a)
		}
	}
	c := snapshot{root: t.TempDir(), commit: strings.Repeat("a", 40), explorer: d}
	if _, _, err := c.explore(radarWatch, radarArgs{Mode: "synthese", Vue: "citations"}); !errors.Is(err, invalidCorpus) {
		t.Fatal("Absence de citation masquée")
	}
	if _, _, err := c.explore(radarWatch, radarArgs{Mode: "synthese", Vue: "citations", ExpectedRevision: strings.Repeat("b", 40)}); !errors.Is(err, errRevision) {
		t.Fatal("Révisions mélangées")
	}
}

func TestPublishedRadarCitations(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	// Legacy releases predate the optional citation collection.
	if c.commit == answerLegacyCommit {
		if _, _, err := c.explore(radarWatch, radarArgs{Mode: "synthese", Vue: "citations"}); !errors.Is(err, invalidCorpus) {
			t.Fatal("Citation inventée pour une ancienne édition")
		}
		return
	}
	d, err := c.radarExplorer()
	if err != nil {
		t.Fatal(err)
	}
	var doc struct{ Citations []radarCitation }
	if err = readData(filepath.Join(c.root, "api", "radar", "citations.json"), 2<<20, &doc); err != nil {
		t.Fatal("Données de citations absentes ou invalides", err)
	}
	h := protocol(store, openUsage(t.TempDir(), time.Now()))
	run := func(a map[string]any) map[string]any {
		t.Helper()
		a["mode"] = "synthese"
		a["expectedRevision"] = c.commit
		response := runTool(h, radarWatch, a)
		var msg struct {
			Result struct {
				IsError           bool
				StructuredContent struct{ Donnees map[string]any }
			}
		}
		if response.Code != 200 || json.Unmarshal(response.Body.Bytes(), &msg) != nil || msg.Result.IsError || msg.Result.StructuredContent.Donnees == nil {
			t.Fatalf("Réponse incorrecte pour %v : %.350s", a, response.Body.String())
		}
		return msg.Result.StructuredContent.Donnees
	}
	page := run(map[string]any{"vue": "citations"})
	listed := page["resultats"].([]any)
	if len(listed) != len(doc.Citations) || len(listed) == 0 {
		t.Fatal("Inventaire incomplet")
	}
	for i, row := range listed {
		entry := row.(map[string]any)
		ref := entry["ref"].(string)
		result := run(map[string]any{"ref": ref})
		expected := doc.Citations[i]
		r := result["resume"].(map[string]any)
		if ref != expected.Ref || result["url"] != entry["url"] || r["origine"].(map[string]any)["conclusion"] != expected.Origine.Conclusion || r["actuel"].(map[string]any)["verdict"] != expected.Actuel.Verdict || r["empreinte"] != expected.Empreinte {
			t.Fatal("Dérive entre liste, détail et édition web")
		}
		if ref == "cite-duel-20261215" {
			// The public pages use the JS verifier. Reissue every dated comparison
			// via the independent MCP implementation, pinned to this edition.
			for _, step := range expected.Jalons[1:] {
				if step.Arret > expected.Origine.Arret {
					continue
				}
				page := run(map[string]any{"vue": "affirmation", "candidat": "melenchon", "adversaire": "lisnard", "frequence": "toujours", "jours": 30, "depuis": expected.Jalons[0].Arret, "date": step.Arret})
				compared := page["resume"].(map[string]any)["comparaison"].(map[string]any)
				final := compared["final"].(map[string]any)
				if final["verdict"] != step.Verdict {
					t.Error("Verdicts web et MCP différents", step.Arret)
				}
				for field, n := range step.Effectifs {
					if final[field] != float64(n) {
						t.Errorf("Écart de décompte %s %s %v / %v", step.Arret, field, final[field], n)
					}
				}
			}
			count := r["origine"].(map[string]any)["effectifs"].(map[string]any)
			if count["inverses"] != float64(4) || count["egalites"] != float64(2) {
				t.Fatal("Égalités mal comptées")
			}
		}
		if len(expected.Actuel.Observations) > 0 {
			bad := expected.Actuel
			bad.Observations[0].Source = "javascript:void(0)"
			if bad.valid(d, expected.Selection.Jours, false) || bad.valid(d, expected.Selection.Jours, true) {
				t.Fatal("Lien non sûr accepté")
			}
		}
	}
	if _, _, err := c.explore(radarWatch, radarArgs{Mode: "synthese", Ref: "cite-inconnue"}); !errors.Is(err, errFilter) {
		t.Fatal("Substitution de citation")
	}
	tmp := t.TempDir()
	if err := os.MkdirAll(filepath.Join(tmp, "api", "radar"), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(tmp, "api", "radar", "citations.json"), []byte(`{"version":1,"sourceCommit":"autre"}`), 0600); err != nil {
		t.Fatal(err)
	}
	s := snapshot{root: tmp, commit: c.commit, explorer: d}
	if _, _, err := s.explore(radarWatch, radarArgs{Mode: "synthese", Vue: "citations"}); !errors.Is(err, invalidCorpus) {
		t.Fatal("Révision de citation non contrôlée")
	}
}
