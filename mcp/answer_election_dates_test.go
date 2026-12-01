package main

import (
	"path/filepath"
	"testing"
	"time"
)

func TestPublishedElectionDateAnswers(t *testing.T) {
	data := &store{root: publishedSite(t)}
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	var agenda struct{ ElectionRounds []record }
	if err := readData(filepath.Join(c.root, "api", "agenda.json"), 2<<20, &agenda); err != nil {
		t.Fatal(err)
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	if agenda.ElectionRounds == nil {
		out := answerThroughTransports(t, h, "Quelles sont les dates de la présidentielle ?", c.commit)
		expectComparisonFields(t, out.Data, map[string]any{"/intention": "calendrier", "/etat": "hors-perimetre", "/motif": "calendrier_indisponible"})
		return
	}
	const source = "https://www.elysee.fr/emmanuel-macron/2026/07/01/compte-rendu-du-conseil-des-ministres-du-mercredi-1er-juillet-2026"
	for _, tc := range []struct{ name, question, id, date string }{
		{"premier tour", "Quelle date a été retenue pour le premier tour de l’élection du président de la République ?", "premier-tour", "2027-04-18"},
		{"second tour", "Quel jour est annoncé pour le deuxième tour de la présidentielle de 2027 ?", "second-tour", "2027-05-02"},
		{"date de l’annonce", "Quelle est la date du premier tour de la présidentielle d’après le Conseil des ministres du 1er juillet 2026 ?", "premier-tour", "2027-04-18"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			out := answerThroughTransports(t, h, tc.question, c.commit)
			expectComparisonFields(t, out.Data, map[string]any{
				"/intention":                         "calendrier",
				"/etat":                              "documente",
				"/couverture/total":                  float64(1),
				"/resultats/0/id":                    tc.id,
				"/resultats/0/typeDate":              "evenement",
				"/resultats/0/statut":                "annonce",
				"/resultats/0/sources/0/url":         source,
				"/resultats/0/sources/0/publication": "2026-07-01",
				"/resultats/0/chiffres/0/sourceId":   "calendar",
				"/resultats/0/chiffres/0/valeur":     tc.date,
			})
		})
	}
	for _, tc := range []struct{ name, question, state string }{
		{"deux tours", "Quelles sont les dates des deux tours de la présidentielle ?", "documente"},
		{"autre édition", "Quelle était la date du premier tour de la présidentielle de 2022 ?", "sans-resultat"},
		{"autre édition avec préposition", "Quand a eu lieu le premier tour de la présidentielle en 2022 ?", "sans-resultat"},
		{"scrutin passé sans année", "Quel jour s’est tenu le premier tour de la présidentielle ?", "ambigu"},
		{"autre annonce", "Quelle date a été annoncée pour le premier tour de la présidentielle au Conseil du 2 juillet 2026 ?", "sans-resultat"},
		{"autre annonce sans année", "Quel jour a été annoncé pour le premier tour de la présidentielle au Conseil du 2 juillet ?", "sans-resultat"},
		{"date impossible", "Quel jour a été annoncé pour le premier tour de la présidentielle au Conseil du 31 novembre 2026 ?", "ambigu"},
		{"confusion annonce et vote", "Quelle date le Conseil des ministres du 18 avril 2027 a-t-il fixée pour le premier tour de la présidentielle ?", "sans-resultat"},
		{"date locale", "Quand est prévu le premier tour de la présidentielle en Guadeloupe ?", "partiel"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			out := answerThroughTransports(t, h, tc.question, c.commit)
			fields := map[string]any{"/intention": "calendrier", "/etat": tc.state}
			if tc.state == "documente" {
				fields["/couverture/total"] = float64(2)
				fields["/resultats/1/chiffres/0/valeur"] = "2027-05-02"
			} else if !out.Empty {
				t.Fatal("le périmètre de la question ne permet pas de restituer ces dates")
			}
			expectComparisonFields(t, out.Data, fields)
		})
	}
}

func TestElectionDateIntentBoundaries(t *testing.T) {
	for _, tc := range []struct{ question, intent string }{
		{"Quel jour l’Ifop a-t-il testé le premier tour de la présidentielle ?", "sondage"},
		{"À quelle date se termine la période d’équité du temps de parole pour la présidentielle de 2027 ?", "proposition"},
		{"Quel jour débute l’égalité du temps d’antenne pour le premier tour de la présidentielle ?", "proposition"},
		{"Quelle date est indiquée dans les archives pour le premier tour de la présidentielle ?", "historique"},
		{"Quel jour a lieu le premier tour de la présidentielle américaine ?", "proposition"},
		{"Quelle date a été annoncée pour le premier tour du scrutin présidentiel ?", "calendrier"},
		{"Qui va gagner au second tour de la présidentielle ?", "inconnue"},
	} {
		if got := answerIntent(normalize(tc.question), nil, ""); got != tc.intent {
			t.Errorf("%q : %s, attendu %s", tc.question, got, tc.intent)
		}
	}
}
