package main

import (
	"slices"
	"strings"
	"testing"
	"time"
)

func TestPublishedCampaignVideoParaphrases(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	const riner = "riner-cibler-financement-narcotrafic"
	const melenchon = "melenchon-proposer-front-pays-non-alignes"
	if index, ok := c.byID[melenchon]; !ok || c.Measures[index].Revision < 3 {
		t.Skip("édition antérieure à la précision sur le rassemblement en soutien à Cuba")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, tc := range []struct {
		language, question, id, url, locator string
	}{
		{"fr", "Comment Teddy Riner veut-il s’attaquer à l’argent des trafiquants de drogue ?", riner, "https://www.youtube.com/watch?v=A3cxgBOING4&t=96s", "1:36–1:49"},
		{"fr", "Au Gosier, qu’a proposé Teddy Riner sur le financement des réseaux de drogue ?", riner, "https://www.youtube.com/watch?v=A3cxgBOING4&t=96s", "1:36–1:49"},
		{"en", "How would Teddy Riner target the money made by drug gangs?", riner, "https://www.youtube.com/watch?v=A3cxgBOING4&t=96s", "1:36–1:49"},
		{"fr", "Quelle alliance Jean-Luc Mélenchon a-t-il proposée après les frappes à Cuba ?", melenchon, "https://www.youtube.com/watch?v=710Csjk1xUo&t=194s", "3:14–3:42"},
		{"en", "What alliance did Jean-Luc Mélenchon call for at the Cuba solidarity rally?", melenchon, "https://www.youtube.com/watch?v=710Csjk1xUo&t=194s", "3:14–3:42"},
		{"en", "What did Jean-Luc Mélenchon propose for cooperation with Mexico, Brazil and the Caribbean?", melenchon, "https://www.youtube.com/watch?v=710Csjk1xUo&t=194s", "3:14–3:42"},
	} {
		t.Run(tc.question, func(t *testing.T) {
			response := answerArgsThroughTransports(t, h, answerArgs{Question: tc.question, Language: tc.language, ExpectedRevision: c.commit})
			expectComparisonFields(t, response.Data, map[string]any{"/resultats/0/id": tc.id})
			if tc.language == "en" {
				expectComparisonFields(t, response.Data, map[string]any{"/presentation/language": "en"})
			}
			raw, _ := answerAt(response.Data, "/resultats/0/sources")
			sources, _ := raw.([]any)
			if !slices.ContainsFunc(sources, func(row any) bool {
				url, _ := answerAt(row, "/url")
				passage, _ := answerAt(row, "/passage")
				text, _ := passage.(string)
				return url == tc.url && strings.Contains(text, tc.locator)
			}) {
				t.Errorf("Source horodatée absente : %v", sources)
			}
		})
	}
	search := answerArgsThroughTransports(t, h, answerArgs{
		Question: "What did Jean-Luc Mélenchon propose for cooperation with Mexico, Brazil and the Caribbean?",
		Language: "en", Mode: "recherche", ExpectedRevision: c.commit,
	})
	expectComparisonFields(t, search.Data, map[string]any{
		"/resultats/0/id":            melenchon,
		"/resultats/0/sources/0/url": "https://www.youtube.com/watch?v=710Csjk1xUo&t=194s",
	})
	for _, query := range []string{
		"Quelle coalition Jean-Luc Mélenchon propose-t-il pour les législatives françaises ?",
		"Jean-Luc Mélenchon annonce-t-il une coalition avec le Mexique et le Brésil sans les pays des Caraïbes ?",
	} {
		response := answerThroughTransports(t, h, query, c.commit)
		if id, _ := answerAt(response.Data, "/resultats/0/id"); id == melenchon {
			t.Errorf("Une autre coalition ou une exclusion absente du passage ne doit pas être attribuée à cette fiche : %s", query)
		}
	}
}
