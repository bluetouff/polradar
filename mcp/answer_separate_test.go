package main

import (
	"slices"
	"testing"
)

func TestPublishedSeparateBudgetProposals(t *testing.T) {
	c, err := (&store{root: publishedSite(t)}).load()
	if err != nil {
		t.Fatal(err)
	}
	const question = "Quel seuil de déficit public Édouard Philippe annonce-t-il en fin de quinquennat, et quel type de solde Marine Le Pen veut-elle ramener à l’équilibre en 18 mois ?"
	data, _, err := c.answer(answerArgs{Question: question, ExpectedRevision: c.commit})
	if err != nil {
		t.Fatal(err)
	}
	got := data.(documentaryAnswer)
	ids := []string{}
	for _, item := range got.Results {
		ids = append(ids, item.ID)
		if len(item.Sources) == 0 {
			t.Fatalf("Source absente pour %s", item.ID)
		}
	}
	if got.State != "documente" || got.Intent != "proposition" ||
		!slices.Equal(ids, []string{"philippe-fiscalite-1", "lepen-equilibre-primaire-18-mois"}) {
		t.Fatalf("Réponse séparée inattendue : %s/%s, %v", got.Intent, got.State, ids)
	}
	explicit := newDocumentaryAnswer("comparaison")
	if handled, err := c.answerSeparateProposals(&explicit, "Compare les deux dossiers : "+question); handled || err != nil {
		t.Fatalf("Comparaison explicite absorbée : %v/%v", handled, err)
	}
}
