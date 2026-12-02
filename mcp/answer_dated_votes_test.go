package main

import (
	"testing"
	"time"
)

func TestPublishedDatedVoteSources(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition antérieure aux réponses documentaires")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, tc := range []struct{ name, question, state, number, value string }{
		{"texte entier", "Sur la proposition de loi pour une montagne vivante et souveraine, le 20 juillet, combien de voix favorables au vote à l’Assemblée ?", "documente", "8421", "376"},
		{"motion", "Le 20 juillet, combien de voix pour la motion de rejet préalable de la loi pour une montagne vivante et souveraine à l’Assemblée nationale ?", "documente", "8420", ""},
		{"article", "Le 29 octobre à l’Assemblée, combien de votes contre au vote sur l’article premier de la loi sur les AESH ?", "documente", "9202", "119"},
		{"autre date", "Sur la proposition de loi pour une montagne vivante et souveraine, le 19 juillet 2026 à l’Assemblée, combien de voix favorables ?", "sans-resultat", "", ""},
		{"date impossible", "Sur la proposition de loi pour une montagne vivante et souveraine, le 31 novembre, combien de voix favorables au vote à l’Assemblée ?", "ambigu", "", ""},
		{"homonyme sur un autre sujet", "Le 29 octobre, combien de voix contre au vote à l’Assemblée sur l’ensemble de la loi sur le logement social ?", "sans-resultat", "", ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			result := answerThroughTransports(t, h, tc.question, c.commit)
			fields := map[string]any{"/intention": "scrutin", "/etat": tc.state}
			if tc.number != "" {
				fields["/resultats/0/id"] = "VTANR5L17V" + tc.number
				fields["/resultats/0/chiffres/0/urlSource"] = "https://www.assemblee-nationale.fr/dyn/17/scrutins/" + tc.number
				if tc.value != "" {
					fields["/resultats/0/chiffres/0/valeurCitable"] = tc.value
				}
			}
			expectComparisonFields(t, result.Data, fields)
		})
	}
}
