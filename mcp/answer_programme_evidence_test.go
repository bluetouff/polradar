package main

import (
	"testing"
	"time"
)

func TestPublishedReviewedProgrammeGaps(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition antérieure aux documents relus")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, test := range []struct{ question, source string }{
		{"La pétition du Rassemblement national en faveur du RIC indique-t-elle un seuil de signatures ?", "https://rassemblementnational.fr/"},
		{"Quel seuil le formulaire du RN prévoit-il pour transformer une initiative citoyenne en référendum ?", "https://rassemblementnational.fr/"},
		{"Combien de signataires exige la pétition du RN sur le RIC ?", "https://rassemblementnational.fr/"},
		{"Combien de personnes ont signé la pétition du RN sur le RIC ?", ""},
		{"La pétition du RN fixe-t-elle un seuil de participation au vote sur un référendum d’initiative citoyenne ?", ""},
		{"Quel seuil le formulaire du RN pour un référendum d’initiative citoyenne fixait-il en 2025 ?", ""},
		{"Quel nombre de parcs éoliens demande Édouard Philippe dans son volet énergie ?", "https://www.edouardphilippe.fr/programme/energie"},
		{"Quel article concernant la fin de vie Édouard Philippe veut-il modifier dans son volet santé ?", "https://www.edouardphilippe.fr/programme/sante"},
		{"Quel article concernant la fin de vie Édouard Philippe voulait-il modifier dans son volet santé en 2025 ?", ""},
		{"Quel nombre de signatures le projet de loi sur le RIC du Rassemblement national fixe-t-il ?", ""},
	} {
		t.Run(test.question, func(t *testing.T) {
			out := answerThroughTransports(t, h, test.question, c.commit)
			if test.source == "" {
				d, ok := out.Data.(map[string]any)
				if !ok || d["motif"] == "precision_absente_du_document" {
					t.Fatal("absence attribuée à un autre texte ou à une édition antérieure")
				}
				return
			}
			if !out.Empty {
				t.Fatal("la preuve d’absence ne doit pas devenir une proposition du programme")
			}
			expectComparisonFields(t, out.Data, map[string]any{
				"/etat":           "sans-resultat",
				"/motif":          "precision_absente_du_document",
				"/couverture/url": test.source,
				"/liens/0/url":    test.source,
			})
		})
	}
}
