package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestNamedAgendaDoesNotCountCoverageAsConfirmations(t *testing.T) {
	root := t.TempDir()
	api := filepath.Join(root, "api")
	if err := os.Mkdir(api, 0700); err != nil {
		t.Fatal(err)
	}
	const agenda = `{"events":[
		{"title":"Forum des mobilités", "source":"annonce-forum", "date":"2026-10-12", "candidate":"candidat-a", "venue":"Centre de congrès", "status":"annonce"},
		{"title":"Forum des mobilités", "source":"annonce-forum", "date":"2026-10-12", "candidate":"candidat-b", "venue":"Centre de congrès", "status":"annonce"}
	]}`
	if err := os.WriteFile(filepath.Join(api, "agenda.json"), []byte(agenda), 0600); err != nil {
		t.Fatal(err)
	}
	const link = "https://example.org/actualites/forum"
	const id = "annonce-forum"
	publication := "2026-10-06"
	c := snapshot{root: root, bySource: map[string]source{id: {ID: id, URL: link, Published: &publication, Title: "Invitation au Forum des mobilités"}}}
	question := "Quand le Forum des mobilités est-il prévu et combien de candidats sont annoncés dans le communiqué du 6 octobre ?"
	result, handled, err := c.answerNamedAgenda(question, normalize(question))
	if err != nil || !handled || result.State != "partiel" || len(result.Results) != 1 {
		t.Fatalf("annonce du forum : %v, %v, %v", result, handled, err)
	}
	result.bindFactCitations()
	facts := result.Results[0].Facts
	if len(facts) != 1 || facts[0].Value != "2026-10-12" || facts[0].URLSource != link {
		t.Fatalf("date seule attendue : %+v", facts)
	}
}

func TestPublishedNamedAgenda(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.contract.check("agenda") != nil || c.commit == answerLegacyCommit {
		t.Skip("édition antérieure aux réponses d’agenda")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	const url = "https://www.acteursdutourisme.fr/app/uploads/2026/11/CP_GOT_2_vdef-1.pdf#page=1"
	for _, tc := range []struct {
		name, question string
		want           map[string]any
	}{
		{"date et compte", "Quand le Grand Oral Tourisme est-il prévu et combien de participations de candidats les organisateurs annoncent-ils dans leur communiqué du 25 novembre ?", map[string]any{
			"/etat":                                 "documente",
			"/resultats/0/chiffres/0/valeur":        "2026-12-01",
			"/resultats/0/chiffres/0/urlSource":     url,
			"/resultats/0/chiffres/1/valeurCitable": "7",
			"/resultats/0/chiffres/1/urlSource":     url,
			"/resultats/0/sources/0/publication":    "2026-11-25",
		}},
		{"lieu", "Dans quel hôtel parisien les organisateurs prévoient-ils de réunir les candidats pour le Grand Oral Tourisme du 1er décembre 2026 ?", map[string]any{
			"/etat":                                 "documente",
			"/resultats/0/chiffres/0/valeurCitable": "InterContinental Paris Le Grand",
			"/resultats/0/chiffres/0/urlSource":     url,
		}},
		{"mauvaise annonce", "Quand le Grand Oral du tourisme est-il prévu selon le communiqué du 1er décembre ?", map[string]any{
			"/etat": "sans-resultat",
		}},
		{"mauvaise date du rendez-vous", "Dans quel hôtel le Grand Oral du tourisme du 25 novembre est-il prévu ?", map[string]any{
			"/etat": "sans-resultat",
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			out := answerThroughTransports(t, h, tc.question, c.commit)
			expectComparisonFields(t, out.Data, tc.want)
		})
	}
}
