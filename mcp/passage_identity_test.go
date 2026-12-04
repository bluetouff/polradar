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
		if len(merged.Passages) != 3 || merged.PassagesTruncated || merged.Passage.ID == "" {
			t.Fatal("extraits complémentaires confondus ou perdus", merged)
		}
		var ids []string
		var refs []string
		for _, pass := range append([]documentPassage{*merged.Passage}, merged.Passages...) {
			ids = append(ids, pass.ID)
			if pass.Source.Passage == "page 1" {
				for _, ref := range pass.References {
					refs = append(refs, ref.URL)
				}
			}
		}
		if !slices.Contains(refs, "https://example.org/tableau") || !slices.Contains(refs, "https://example.org/annexe") {
			t.Fatal("référence complémentaire perdue", refs)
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
		for n := 5; n <= answerSupplementLimit+2; n++ {
			mergeRetrievedFacts(&merged, makeRow(n, "Suite"))
		}
		if !merged.PassagesTruncated || len(merged.Passages) != answerSupplementLimit {
			t.Fatal("limite non signalée")
		}
	}
	if len(first.Passage.References) != 1 || first.Passage.ID != "" {
		t.Fatal("la requête a modifié les preuves de l’index partagé")
	}
}

func TestMeasureFieldsPreserveCitedVersionAndEveryRequestedPassage(t *testing.T) {
	oldDate, oldPeople := "À compter du printemps de l'édition initiale.", "Les résidents de la commune."
	newDate, newPeople := "À compter de la rentrée de l'édition révisée.", "Les habitants de toute la région."
	previous := measure{ID: "aide", Revision: 1, Description: "Une aide locale.", Beneficiaries: &oldPeople, Timing: &oldDate}
	current := measure{ID: "aide", Revision: 2, Description: "Une aide régionale.", Beneficiaries: &newPeople, Timing: &newDate}
	source := snapshot{history: map[string][]edition{"aide": {{ID: "aide-v2", Number: 2, Snapshot: current}, {ID: "aide-v1", Number: 1, Snapshot: previous}}}}
	for _, tc := range []struct{ version, people, date string }{{"aide-v1", oldPeople, oldDate}, {"aide-v2", newPeople, newDate}} {
		for _, query := range []string{"Quels bénéficiaires et quel calendrier ?", "Quel calendrier et quels bénéficiaires ?"} {
			item := answerItem{ID: "aide", Version: tc.version, URL: "https://polradar.fr/mesures/aide/#" + tc.version}
			source.attachMeasurePassages(&item, current, query)
			if item.Passage == nil || len(item.Passages) != 1 {
				t.Fatalf("Deux champs demandés pour %s : %+v", tc.version, item.Passages)
			}
			got := map[string]bool{}
			for _, p := range append([]documentPassage{*item.Passage}, item.Passages...) {
				got[p.Text] = true
				if p.Source.URL != item.URL || p.Source.Passage == "" || p.Nature != "texte-editorial" {
					t.Fatalf("preuve mal rattachée : %+v", p)
				}
			}
			if !got[tc.people] || !got[tc.date] {
				t.Fatalf("passage emprunté à une autre version : %+v", got)
			}
		}
	}
	missing := answerItem{ID: "aide", Version: "aide-v3"}
	source.attachMeasurePassages(&missing, current, "Quels bénéficiaires et quel calendrier ?")
	if missing.Passage != nil {
		t.Fatal("version inconnue remplacée par la version courante")
	}
}
