package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const pollProofURL = "https://www.commission-des-sondages.fr/notices/medias/fichiers/add/3210"

func pollProofCatalogueFixture(t *testing.T, hash string) *pollNoticeCatalogue {
	t.Helper()
	root := t.TempDir()
	if err := os.Mkdir(filepath.Join(root, "api"), 0700); err != nil {
		t.Fatal(err)
	}
	revision := strings.Repeat("a", 40)
	body := fmt.Sprintf(`{"version":1,"sourceCommit":%q,"notices":[{"number":"12345","url":%q,
		"audit":{"number":"12345","sha256":%q},"scenarios":[{"id":"essai-scenario-a"},{"id":"essai-scenario-b"}]}]}`,
		revision, pollProofURL, hash)
	if err := os.WriteFile(filepath.Join(root, "api", "notices-sondages.json"), []byte(body), 0600); err != nil {
		t.Fatal(err)
	}
	if bad := readPollNoticeCatalogue(root, strings.Repeat("b", 40)); bad != nil {
		t.Fatal("le catalogue d’une autre révision a été admis")
	}
	notices := readPollNoticeCatalogue(root, revision)
	if notices == nil {
		t.Fatal("catalogue de test indisponible")
	}
	return notices
}

func TestPollSourcePassagesBindOnlyTheVerifiedFact(t *testing.T) {
	const archivedFile = "https://www.commission-des-sondages.fr/notices/files/notices/2026/novembre/12345-pres-iv-exemple.pdf"
	const officialFile = "https://www.commission-des-sondages.fr/files/notices/2026/novembre/12345-pres-iv-exemple.pdf"
	for _, tc := range []struct{ notice, canonical string }{{pollProofURL, ""}, {archivedFile, officialFile}} {
		notice := tc.notice
		t.Run(notice, func(t *testing.T) {
			var polls []record
			if err := json.Unmarshal([]byte(fmt.Sprintf(`[
				{"id":"essai-scenario-a","institute":"Ifop","scenario":"Scénario A",
				 "noticeSource":"notice-essai","noticePage":7,"sampleSize":1460,"registeredSample":1239,"usefulSample":1010,
				 "fieldworkStart":"2026-11-18","fieldworkEnd":"2026-11-19","published":"2026-11-21",
				 "firstPublication":{"status":"verifiee","date":"2026-11-21","page":4,"sourceId":"notice-essai","sourceUrl":%q},
				 "results":[{"id":"mendes","percentage":12}]},
				{"id":"essai-scenario-b","institute":"Ifop","scenario":"Scénario B",
				 "noticeSource":"notice-essai","noticePage":11,"sampleSize":1460,"registeredSample":1240,"usefulSample":1010,
				 "results":[{"id":"mendes","percentage":15}]}
			]`, notice+"#page=4")), &polls); err != nil {
				t.Fatal(err)
			}
			hash := strings.Repeat("a", 64)
			pages, err := decodePollSourcePassages([]byte(fmt.Sprintf(`{"version":1,"passages":[
				{"notice":"12345","sourceId":"notice-essai","sha256":%q,"field":"sampleSize","value":"1460","page":1,"url":%q},
				{"notice":"12345","sourceId":"notice-essai","sha256":%q,"field":"registeredSample","value":"1239","page":3},
				{"notice":"12345","sourceId":"notice-essai","sha256":%q,"field":"fieldworkEnd","value":"2026-11-19","page":2},
				{"notice":"12345","sourceId":"notice-essai","sha256":%q,"field":"usefulSample","value":"1010","page":8,"scenarioId":"essai-scenario-a","scenarioNumber":3}
			]}`, hash, tc.canonical, hash, hash, hash)))
			if err != nil {
				t.Fatal(err)
			}
			c := &snapshot{
				catalog: catalog{Polls: polls, Candidates: []candidate{{ID: "mendes", Name: "Camille Mendès"}}},
				bySource: map[string]source{
					"notice-essai": {ID: "notice-essai", Title: "Notice d’essai", URL: notice},
				},
				pollNotices:  pollProofCatalogueFixture(t, hash),
				pollPassages: pages,
			}
			answer := func(question string) answerItem {
				t.Helper()
				raw, empty, err := c.answer(answerArgs{Question: question})
				if err != nil || empty {
					t.Fatalf("sondage indisponible : %+v, %v", raw, err)
				}
				reply := raw.(documentaryAnswer)
				if reply.State != "documente" || len(reply.Results) != 1 {
					t.Fatalf("sondage non documenté : %+v", reply)
				}
				return reply.Results[0]
			}
			proofURL := notice
			if tc.canonical != "" {
				proofURL = tc.canonical
			}
			check := func(item answerItem, label, value, suffix string) {
				t.Helper()
				for _, fact := range item.Facts {
					if fact.Label == label {
						if fact.Value != value || fact.URLSource != proofURL+suffix || fact.ValeurCitable == "" {
							t.Errorf("fait mal relié : %+v, preuve attendue %s", fact, proofURL+suffix)
						}
						return
					}
				}
				t.Errorf("fait %q absent : %+v", label, item.Facts)
			}
			const registered = "Effectif inscrit sur les listes électorales"
			const useful = "Effectif utile de ce scénario"
			const questionA = "Dans le sondage essai-scenario-a, quel est l’effectif total, combien d’inscrits et quel score pour Camille Mendès ?"
			a := answer(questionA)
			check(a, "Effectif total interrogé", "1460", "#page=1")
			check(a, registered, "1239", "#page=3")
			check(a, useful, "1010", "#page=8")
			check(a, "Camille Mendès", "12", "#page=7")
			b := answer("Dans le sondage essai-scenario-b, combien d’inscrits et quel score pour Camille Mendès ?")
			check(b, registered, "1240", "")
			check(b, useful, "1010", "")
			check(b, "Camille Mendès", "15", "#page=11")
			for _, question := range []string{
				"Dans la notice 12345, quel est l’effectif utile du scénario 3 ?",
				"Dans la notice 12345, quelle est la base utile de la troisième hypothèse ?",
			} {
				selected := answer(question)
				if selected.ID != "essai-scenario-a" {
					t.Errorf("scénario choisi d’après un ordre non attesté : %+v", selected)
				}
				check(selected, useful, "1010", "#page=8")
			}
			raw, empty, err := c.answer(answerArgs{Question: "Dans la notice 12345, quel est l’effectif utile du scénario 2 ?"})
			if err != nil || !empty || raw.(documentaryAnswer).Reason != "scenario_non_documente" {
				t.Fatalf("un scénario non vérifié a été présumé : %+v, %v", raw, err)
			}
			dates := answer("Dans la notice 12345 publiée le 21 novembre 2026, quelles sont la fin du terrain et la date de première publication ?")
			check(dates, "Fin du terrain", "2026-11-19", "#page=2")
			check(dates, "Première publication", "2026-11-21", "#page=4")
			c.pollNotices = pollProofCatalogueFixture(t, strings.Repeat("b", 64))
			proofURL = notice
			stale := answer(questionA)
			check(stale, registered, "1239", "")
			check(stale, useful, "1010", "")
			check(stale, "Camille Mendès", "12", "#page=7")
		})
	}
}

func TestPollSourcePassagesRegistryRejectsInvalidEvidence(t *testing.T) {
	valid := fmt.Sprintf(`{"notice":"12345","sourceId":"notice-essai","sha256":%q,"field":"sampleSize","value":"1460","page":1}`, strings.Repeat("a", 64))
	for _, entry := range []string{
		strings.Replace(valid, `"page":1`, `"page":0`, 1),
		strings.Replace(valid, `"1460"`, `"1 460"`, 1),
		strings.Replace(valid, `"sampleSize"`, `"usefulSample"`, 1),
		strings.Replace(valid, `"sampleSize"`, `"noticePage"`, 1),
		strings.Replace(valid, `"page":1`, `"page":1,"scenarioNumber":3`, 1),
		strings.Replace(valid, `"page":1`, `"page":1,"url":"https://www.commission-des-sondages.fr.example.net/files/notices/2026/novembre/12345-essai.pdf"`, 1),
		strings.Replace(valid, `"page":1`, `"page":1,"url":"https://www.commission-des-sondages.fr/files/notices/2026/novembre/12346-essai.pdf"`, 1),
		strings.Replace(valid, `"page":1`, `"page":1,"url":"https://www.commission-des-sondages.fr/files/notices/2026/novembre/12345-essai.pdf#page=1"`, 1),
		valid + "," + valid,
	} {
		if _, err := decodePollSourcePassages([]byte(`{"version":1,"passages":[` + entry + `]}`)); err == nil {
			t.Errorf("registre invalide admis : %s", entry)
		}
	}
}
