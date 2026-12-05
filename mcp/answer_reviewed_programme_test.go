package main

import (
	"strings"
	"testing"
	"time"
)

func TestReviewedProgrammeRequiresTheDocumentedCondition(t *testing.T) {
	const sourceURL = "https://example.org/programme/sante"
	witness := answerItem{
		Facts: []answerFact{{
			Value: "1", Unit: "an", SourceID: "programme-sante", URLSource: sourceURL,
			Condition: "Bénéficiaire de l’AAH qui reprend un emploi.",
		}},
		Sources: []answerSource{{ID: "programme-sante", URL: sourceURL, Passage: "Reprise d’activité"}},
	}
	for _, test := range []struct {
		question string
		supports bool
	}{
		{"Si une personne qui touche l’AAH reprend un emploi, combien de temps peut-elle cumuler les deux ?", true},
		{"Si une personne qui touche l’AAH part en retraite, combien de temps peut-elle cumuler les deux ?", false},
		{"Le cumul de l’AAH et du salaire commence après 10 ans, quelle durée est prévue ?", false},
	} {
		if got := reviewedProgrammeSupports(test.question, normalize(test.question), witness); got != test.supports {
			t.Errorf("Périmètre du passage pour %q : %v, attendu %v", test.question, got, test.supports)
		}
	}
}

func TestPublishedReviewedProgrammeCitations(t *testing.T) {
	// This compatibility fixture predates both annotated source passages.
	const beforeReviewedPassages = "abc3846fc6c17d7e894e6a0add20d0611c2328e6"
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, test := range []struct {
		question, value, source string
	}{
		{"Combien de temps le programme santé d’Édouard Philippe donne-t-il aux médecins pour négocier avant une restriction d’installation ?",
			"1 an", "https://www.edouardphilippe.fr/programme/sante"},
		{"Le programme de Mélenchon pose des limites aux contrats précaires. Quel est le quota maximal pour les PME et les grandes entreprises ?",
			"10 %", "https://melenchon2027.fr/programme/livre/mettre-en-securite-sociale/chapitre1"},
	} {
		out := answerThroughTransports(t, h, test.question, c.commit)
		if out.Empty {
			if c.commit == beforeReviewedPassages {
				continue
			}
			t.Fatalf("Passage absent pour %q", test.question)
		}
		objects := out.Data.(map[string]any)["resultats"].([]any)
		if len(objects) == 0 {
			t.Fatalf("Aucun résultat structuré pour %q", test.question)
		}
		got, _ := objects[0].(map[string]any)["chiffres"].([]any)
		cited := false
		for _, raw := range got {
			fact := raw.(map[string]any)
			link, _ := fact["urlSource"].(string)
			if fact["valeurCitable"] == test.value && strings.HasPrefix(link, test.source+"#") {
				cited = true
			}
		}
		if c.commit == beforeReviewedPassages {
			if cited {
				t.Errorf("Passage annoté absent de cette édition pour %q", test.question)
			}
		} else if !cited {
			t.Errorf("Valeur et passage attendus pour %q : %+v", test.question, got)
		}
	}
}
