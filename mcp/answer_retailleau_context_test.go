package main

import (
	"strings"
	"testing"
)

func TestPublishedRetailleauRetirementContext(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	row, found := c.byID["retailleau-retraites-1"]
	if !found || c.Measures[row].Revision < 5 {
		t.Skip("édition antérieure à l’enrichissement de la mesure 108")
	}
	raw, empty, err := c.answer(answerArgs{Question: "Consulter la fiche retailleau-retraites-1.", ExpectedRevision: c.commit})
	if err != nil || empty {
		t.Fatalf("Mesure absente : %v", err)
	}
	got := raw.(documentaryAnswer)
	if got.State != "documente" || len(got.Results) != 1 || got.Results[0].Version != "retailleau-retraites-1-v5" {
		t.Fatalf("Édition inattendue : %+v", got)
	}
	want := map[string]string{
		"Âge du taux plein garanti":     "proratisation",
		"Plafond transitoire en 2028":   "en hausse comme en baisse",
		"Gain annoncé à l’horizon 2032": "annuel ou cumulé",
	}
	for _, fact := range got.Results[0].Facts {
		if text, ok := want[fact.Label]; ok {
			if !strings.Contains(fact.Condition, text) || fact.URLSource != "https://www.avecretailleau.fr/projet/mesure/d" {
				t.Fatalf("Contexte ou source absent : %+v", fact)
			}
			delete(want, fact.Label)
		}
	}
	if len(want) != 0 {
		t.Fatalf("Chiffres attendus absents : %v", want)
	}
}
