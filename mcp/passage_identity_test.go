package main

import (
	"fmt"
	"slices"
	"testing"
)

func TestComplementaryPassagesRemainCitable(t *testing.T) {
	makeRow := func(n int, value string) answerItem {
		return answerItem{ID: "rapport", Version: "v2", Person: "auteur", Status: "campagne", Passage: &documentPassage{
			Nature: "citation-originale", Text: value, Source: answerSource{ID: "rapport", URL: "https://example.org/rapport.pdf", Passage: fmt.Sprintf("page %d", n)},
		}}
	}
	first := makeRow(1, "Valeur de base")
	second := makeRow(2, "Sous condition")
	third := makeRow(3, "Un autre scénario donne une valeur différente")
	first.Passage.References = []answerLink{{"Tableau", "https://example.org/tableau"}}
	duplicate := makeRow(1, first.Passage.Text)
	duplicate.Passage.References = []answerLink{{"Annexe", "https://example.org/annexe"}}
	var stable []string
	for _, order := range [][]answerItem{{first, second, third, duplicate}, {third, duplicate, second, first}} {
		merged := order[0]
		for _, row := range order[1:] {
			mergeRetrievedFacts(&merged, row)
		}
		if len(merged.Passages) != 3 || merged.ExtraPassages || merged.Passage.ID != merged.Passages[0].ID {
			t.Fatal("extraits complémentaires confondus ou perdus", merged)
		}
		var ids []string
		for _, pass := range merged.Passages {
			ids = append(ids, pass.ID)
			if pass.Source.Passage == "page 1" && len(pass.References) != 2 {
				t.Fatal("référence complémentaire perdue", pass)
			}
		}
		slices.Sort(ids)
		if stable != nil && !slices.Equal(stable, ids) {
			t.Fatal("identité dépendante de l'ordre", ids, stable)
		}
		stable = ids
		for _, field := range []string{"version", "personne", "statut"} {
			alternate := makeRow(4, "Autre périmètre")
			switch field {
			case "version":
				alternate.Version = "v1"
			case "personne":
				alternate.Person = "autre"
			case "statut":
				alternate.Status = "archive"
			}
			mergeRetrievedFacts(&merged, alternate)
			if len(merged.Passages) != 3 {
				t.Fatalf("fusion entre deux périmètres : %s", field)
			}
		}
		mergeRetrievedFacts(&merged, makeRow(4, "Suite"))
		mergeRetrievedFacts(&merged, makeRow(5, "Fin"))
		if !merged.ExtraPassages || len(merged.Passages) != documentPassageLimit {
			t.Fatal("limite non signalée")
		}
	}
	if len(first.Passage.References) != 1 || first.Passage.ID != "" {
		t.Fatal("la requête a modifié les preuves de l’index partagé")
	}
}
