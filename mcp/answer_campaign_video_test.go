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
	const rinerSource = "https://www.youtube.com/watch?v=A3cxgBOING4&t=96s"
	const melenchonSource = "https://www.youtube.com/watch?v=710Csjk1xUo&t=194s"
	if index, ok := c.byID[melenchon]; !ok || c.Measures[index].Revision < 3 {
		t.Skip("édition antérieure à la précision sur le rassemblement en soutien à Cuba")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, tc := range []struct {
		language, question, id, url, locator, state string
		firstInSearch                               bool
	}{
		{"fr", "Que propose Teddy Riner contre les circuits financiers du narcotrafic ?", riner, rinerSource, "1:36–1:49", "documente", false},
		{"fr", "Comment Teddy Riner veut-il s’attaquer à l’argent des trafiquants de drogue ?", riner, rinerSource, "1:36–1:49", "documente", false},
		{"fr", "Au Gosier, qu’a proposé Teddy Riner sur le financement des réseaux de drogue ?", riner, rinerSource, "1:36–1:49", "documente", false},
		{"en", "How would Teddy Riner target the money made by drug gangs?", riner, rinerSource, "1:36–1:49", "partiel", true},
		{"en", "What did Teddy Riner say in Guadeloupe about going after drug traffickers’ money?", riner, rinerSource, "1:36–1:49", "documente", true},
		{"fr", "Quelle alliance Jean-Luc Mélenchon a-t-il proposée après les frappes à Cuba ?", melenchon, melenchonSource, "3:14–3:42", "documente", false},
		{"fr", "Quel rapprochement avec le Mexique et le Brésil Jean-Luc Mélenchon évoque-t-il aux côtés des pays des Caraïbes ?", melenchon, melenchonSource, "3:14–3:42", "documente", false},
		{"en", "What alliance did Jean-Luc Mélenchon call for at the Cuba solidarity rally?", melenchon, melenchonSource, "3:14–3:42", "documente", true},
		{"en", "What did Jean-Luc Mélenchon propose for cooperation with Mexico, Brazil and the Caribbean?", melenchon, melenchonSource, "3:14–3:42", "documente", true},
	} {
		t.Run(tc.question, func(t *testing.T) {
			args := answerArgs{Question: tc.question, Language: tc.language, ExpectedRevision: c.commit}
			response := answerArgsThroughTransports(t, h, args)
			expectComparisonFields(t, response.Data, map[string]any{"/resultats/0/id": tc.id, "/etat": tc.state})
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
			if tc.id == melenchon && (strings.Contains(tc.question, "Mexique") || strings.Contains(tc.question, "Mexico")) {
				expectComparisonFields(t, response.Data, map[string]any{
					"/resultats/0/chiffres/0/urlSource": melenchonSource,
					"/resultats/0/sources/0/url":        melenchonSource,
					"/resultats/0/sources/1/id":         "melenchon-mdgt3vebfey-4551s",
				})
			}
			if tc.firstInSearch {
				args.Mode = "recherche"
				search := answerArgsThroughTransports(t, h, args)
				expectComparisonFields(t, search.Data, map[string]any{
					"/resultats/0/id": tc.id, "/resultats/0/sources/0/url": tc.url,
				})
			}
		})
	}
	for _, query := range []string{
		"Quelle coalition Jean-Luc Mélenchon propose-t-il pour les législatives françaises ?",
		"Jean-Luc Mélenchon annonce-t-il une coalition avec le Mexique et le Brésil sans les pays des Caraïbes ?",
	} {
		response := answerThroughTransports(t, h, query, c.commit)
		if id, _ := answerAt(response.Data, "/resultats/0/id"); id == melenchon {
			t.Errorf("Une autre coalition ou une exclusion absente du passage ne doit pas être attribuée à cette fiche : %s", query)
		}
	}
	for _, query := range []answerArgs{
		{Question: "What did Teddy Riner say in Martinique about going after drug traffickers’ money?", Language: "en"},
		{Question: "Que dit Teddy Riner sur les conditions pour cibler les circuits financiers du narcotrafic ?", Language: "fr"},
	} {
		query.ExpectedRevision = c.commit
		response := answerArgsThroughTransports(t, h, query)
		state, _ := answerAt(response.Data, "/etat")
		id, _ := answerAt(response.Data, "/resultats/0/id")
		if state == "documente" && id == riner {
			t.Errorf("L’extrait du Gosier ne permet pas une réponse complète : %s", query.Question)
		}
	}
}
