package main

import (
	"path/filepath"
	"testing"
	"time"
)

func TestPublishedElectionMediaRules(t *testing.T) {
	data := publishedStore(t)
	corpus, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	var agenda struct{ ElectionMediaRules []record }
	if err := readData(filepath.Join(corpus.root, "api", collections["agenda"].file), 2<<20, &agenda); err != nil {
		t.Fatal(err)
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	if agenda.ElectionMediaRules == nil {
		out := answerThroughTransports(t, h, "Quand débute l’égalité du temps d’antenne à la présidentielle ?", corpus.commit)
		expectComparisonFields(t, out.Data, map[string]any{"/etat": "hors-perimetre", "/intention": "juridique"})
		return
	}
	for _, test := range []struct{ question, day, value string }{
		{"À quelle date commence l’équité du temps de parole pour la présidentielle de 2027 ?", "2027-01-04", "2027-01-04"},
		{"Quand débute la seconde période d’équité du temps d’antenne prévue par l’Arcom ?", "2027-03-16", "2027-03-16"},
		{"Quel principe concerne le temps d’antenne et le temps de parole à la présidentielle dès le 16 mars 2027 ?", "2027-03-16", "Équité"},
	} {
		out := answerThroughTransports(t, h, test.question, corpus.commit)
		expectComparisonFields(t, out.Data, map[string]any{
			"/etat": "documente", "/intention": "juridique", "/couverture/total": float64(1),
			"/resultats/0/date": test.day, "/resultats/0/chiffres/0/valeur": test.value,
			"/resultats/0/chiffres/0/sourceId": electionMediaRecommendation,
			"/resultats/0/sources/0/url":       corpus.bySource[electionMediaRecommendation].URL,
		})
	}
	out := answerThroughTransports(t, h, "Selon la recommandation de l’Arcom, quel principe s’applique aux temps de parole et d’antenne des candidats et de leurs soutiens pendant la campagne officielle de la présidentielle de 2027 ?", corpus.commit)
	expectComparisonFields(t, out.Data, map[string]any{
		"/etat": "documente", "/couverture/total": float64(1),
		"/resultats/0/chiffres/0/valeur":   "Égalité",
		"/resultats/0/chiffres/0/sourceId": electionMediaRecommendation,
	})
	for _, test := range []struct{ question, state string }{
		{"Quand débute l’égalité du temps d’antenne à la présidentielle de 2027 ?", "partiel"},
		{"Quel principe concerne le temps d’antenne et le temps de parole à la présidentielle dès le 5 avril 2027 ?", "sans-resultat"},
		{"À quelle date se termine l’équité du temps de parole pour la présidentielle ?", "partiel"},
		{"Quand débute l’équité du temps de parole pour la présidentielle en 2030 ?", "sans-resultat"},
		{"Quand débute l’égalité du temps de parole pour le second tour de la présidentielle ?", "hors-perimetre"},
	} {
		out := answerThroughTransports(t, h, test.question, corpus.commit)
		expectComparisonFields(t, out.Data, map[string]any{"/etat": test.state, "/intention": "juridique"})
		if !out.Empty {
			t.Error("aucune période ne correspond à la question")
		}
	}
}
