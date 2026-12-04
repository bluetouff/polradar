package main

import (
	"encoding/json"
	"fmt"
	"reflect"
	"slices"
	"strings"
	"testing"
)

func sampleRetrievedPassage(version, nature, locator, text string) retrievalItem {
	item := newAnswerItem("balisage", "Balisage des ports fluviaux", measureURL("balisage", 1))
	item.Version, item.Person, item.Author = version, "delorme", "Sophie Delorme"
	item.Status = "campagne"
	source := answerSource{
		ID: "registre", Document: "Rapport sur les ports fluviaux",
		URL: "https://example.org/ports", Passage: locator,
	}
	item.Sources = []answerSource{source}
	item.Passage = &documentPassage{Nature: nature, Text: text, Source: source}
	return retrievalItem{collection: "droit", item: item}
}

func TestRetrievalKeepsComplementaryPassagesWithoutNumbers(t *testing.T) {
	first := sampleRetrievedPassage("balisage-v1", "citation-originale", "Page 1", "Le balisage des ports fluviaux est financé à hauteur de 3 000 euros.")
	first.item.Facts = []answerFact{{Label: "Montant du balisage", Value: "3000", Unit: "euros", SourceID: "registre"}}
	condition := sampleRetrievedPassage("balisage-v1", "citation-originale", "Page 2", "Condition du balisage des ports fluviaux : une convention doit être signée.")
	exception := sampleRetrievedPassage("balisage-v1", "citation-originale", "Page 3", "Exception au balisage des ports fluviaux : les ports saisonniers sont exclus.")
	rows := []retrievalItem{first, condition, exception, exception}
	index := makeRetrievalIndex(func(emit func(retrievalItem)) {
		for _, row := range rows {
			emit(row)
		}
	})
	results := index.find([]retrievalQuery{{topic: "balisage des ports fluviaux"}})
	encoded, err := json.Marshal(results)
	if err != nil {
		t.Fatal(err)
	}
	var decoded []struct {
		Passage *documentPassage  `json:"passageIndexe"`
		Extra   []documentPassage `json:"passagesComplementaires"`
	}
	if err := json.Unmarshal(encoded, &decoded); err != nil {
		t.Fatal(err)
	}
	if len(decoded) != 1 || decoded[0].Passage == nil {
		t.Fatalf("une fiche avec son passage historique était attendue : %s", encoded)
	}
	locators := []string{decoded[0].Passage.Source.Passage}
	for _, row := range decoded[0].Extra {
		locators = append(locators, row.Source.Passage)
	}
	slices.Sort(locators)
	if !slices.Equal(locators, []string{"Page 1", "Page 2", "Page 3"}) {
		t.Fatalf("montant, condition et exception doivent rester distincts : %v", locators)
	}
}

func TestRetrievalSeparatesPassagesClaimsAndEditions(t *testing.T) {
	first := sampleRetrievedPassage("balisage-v1", "citation-originale", "Page 1", "Le balisage des ports fluviaux est financé à hauteur de 3 000 euros.")
	first.item.Facts = []answerFact{{Label: "Montant du balisage", Value: "3000", Unit: "euros", SourceID: "registre"}}
	conflict := sampleRetrievedPassage("balisage-v1", "citation-originale", "Page 2", "Le balisage des ports fluviaux est financé à hauteur de 2 700 euros.")
	conflict.item.Facts = []answerFact{{Label: "Montant du balisage", Value: "2700", Unit: "euros", SourceID: "registre"}}
	condition := sampleRetrievedPassage("balisage-v1", "texte-editorial", "Page 3", "Le balisage des ports fluviaux suppose une convention préalable.")
	edition := sampleRetrievedPassage("balisage-v2", "citation-originale", "Page 1", first.item.Passage.Text)
	reused := sampleRetrievedPassage("balisage-v1", "citation-originale", "Page 6", first.item.Passage.Text)
	rows := []retrievalItem{first, conflict, condition, edition, reused, first}
	run := func(rows []retrievalItem) []answerItem {
		t.Helper()
		index := makeRetrievalIndex(func(emit func(retrievalItem)) {
			for _, row := range rows {
				emit(row)
			}
		})
		ranked := index.rank(retrievalQuery{topic: "balisage des ports fluviaux"})
		if got := len(index.distinctPassages(ranked)); got != 5 {
			t.Fatalf("les repères/versions distincts doivent rester dans le catalogue : %d", got)
		}
		answer := newDocumentaryAnswer("source")
		answer.Results = index.find([]retrievalQuery{{topic: "balisage des ports fluviaux"}})
		final, _, err := finalizeAnswer(answer, "dossier")
		if err != nil {
			t.Fatal(err)
		}
		return final.(documentaryAnswer).Results
	}
	results := run(rows)
	slices.Reverse(rows)
	if reversed := run(rows); !reflect.DeepEqual(reversed, results) {
		t.Fatalf("un autre ordre d’indexation modifie le résultat : %+v / %+v", results, reversed)
	}
	if len(results) != 2 || results[0].Version != "balisage-v1" || results[1].Version != "balisage-v2" ||
		results[0].Passage.ID == results[1].Passage.ID || len(results[0].Passages) != 3 {
		t.Fatalf("éditions ou passages voisins confondus : %+v", results)
	}
	firstEdition := results[0]
	if firstEdition.Author != "Sophie Delorme" || firstEdition.Person != "delorme" || len(firstEdition.Facts) != 2 ||
		firstEdition.Facts[0].ClaimID == firstEdition.Facts[1].ClaimID {
		t.Fatalf("attribution ou divergence perdue : %+v", firstEdition)
	}
	want := map[string]string{"3000": "Page 1", "2700": "Page 2"}
	for _, fact := range firstEdition.Facts {
		if fact.SourcePassage != want[fact.Value] || fact.URLSource != "https://example.org/ports" || fact.ValeurCitable == "" ||
			fact.SourceStatus != "" || fact.ClaimID == "" {
			t.Fatalf("les faits contradictoires doivent garder leur repère : %+v", fact)
		}
		for _, passage := range append([]documentPassage{*firstEdition.Passage}, firstEdition.Passages...) {
			linked := slices.Contains(passage.ClaimIDs, fact.ClaimID)
			if linked != (passage.Source.Passage == fact.SourcePassage) {
				t.Fatalf("liaison probante attribuée au mauvais passage : %+v / %+v", passage, fact)
			}
		}
	}
}

func TestRetrievalKeepsPassageWhenDocumentSlotsAreFull(t *testing.T) {
	primary := sampleRetrievedPassage("balisage-v1", "citation-originale", "A", "Balisage des ports fluviaux.")
	context := sampleRetrievedPassage("balisage-v1", "citation-originale", "Z", "Balisage des ports fluviaux, sauf pour les ports saisonniers.")
	index := makeRetrievalIndex(func(emit func(retrievalItem)) {
		emit(primary)
		for i := 2; i <= 4; i++ {
			other := primary
			other.item.ID = fmt.Sprintf("balisage-%d", i)
			other.item.Version = fmt.Sprintf("balisage-v%d", i)
			emit(other)
		}
		emit(context)
	})
	// Each first request receives at most one new document.
	q := retrievalQuery{topic: "balisage des ports fluviaux"}
	results := index.find([]retrievalQuery{q, q})
	if len(results) != answerLimit || len(results[0].Passages) != 1 || results[0].Passages[0].Source.Passage != "Z" {
		t.Fatalf("un plafond documentaire a écarté le contexte : %+v", results)
	}
}

func TestRetrievalTiesHaveStablePassageOrder(t *testing.T) {
	rows := make([]retrievalItem, 3)
	for i, nature := range []string{"citation-originale", "texte-editorial", "texte-editorial"} {
		rows[i] = sampleRetrievedPassage("balisage-v1", nature, "Page 1", "Balisage des ports fluviaux.")
		rows[i].item.Passage.References = []answerLink{{"Registre", fmt.Sprintf("https://example.org/ports#page=%d", i+2)}}
	}
	reversed := slices.Clone(rows)
	slices.Reverse(reversed)
	for _, order := range [][]retrievalItem{rows, reversed} {
		index := makeRetrievalIndex(func(emit func(retrievalItem)) {
			for _, row := range order {
				emit(row)
			}
		})
		query := retrievalQuery{topic: "balisage des ports fluviaux"}
		got := []string{}
		for _, id := range index.distinctPassages(index.rank(query)) {
			got = append(got, index.items[id].item.Passage.References[0].URL)
		}
		if !slices.Equal(got, []string{
			"https://example.org/ports#page=2", "https://example.org/ports#page=3", "https://example.org/ports#page=4",
		}) {
			t.Fatalf("ordre du passage principal ou de la pagination instable : %v", got)
		}
	}
}

func TestComplementaryPassagesRespectBudgetsAndSignalTruncation(t *testing.T) {
	primary := sampleRetrievedPassage("balisage-v1", "citation-originale", "Page 1", "Rapport sur le balisage des ports fluviaux.")
	item := primary.item
	newPassage := func(locator, text string) *documentPassage {
		return sampleRetrievedPassage("balisage-v1", "citation-originale", locator, text).item.Passage
	}
	for i := range answerSupplementLimit + 2 {
		item.addIndexedPassage(newPassage(fmt.Sprintf("Annexe %02d", i), strings.Repeat("Élément du rapport & ", 170)))
	}
	item.addIndexedPassage(newPassage("Condition", "Une convention doit être signée."))
	item.addIndexedPassage(newPassage("Exception", "Les ports saisonniers sont exclus."))
	item.addIndexedPassage(newPassage("Calendrier", "La mesure entre en vigueur en janvier 2027."))
	if len(item.Passages) != answerSupplementLimit || !item.PassagesTruncated {
		t.Fatalf("le nombre de preuves supplémentaires doit être borné : %+v", item)
	}
	base := newDocumentaryAnswer("source")
	base.Results = []answerItem{item}
	for _, tc := range []struct {
		format string
		limit  int
	}{{"dossier", answerSupplementBytes}, {"court", answerShortSupplementBytes}} {
		t.Run(tc.format, func(t *testing.T) {
			got, _, err := finalizeAnswer(base, tc.format)
			if err != nil {
				t.Fatal(err)
			}
			answer := got.(documentaryAnswer)
			row := answer.Results[0]
			raw, err := json.Marshal(row.Passages)
			if err != nil || len(raw) > tc.limit || !row.PassagesTruncated ||
				row.Passage.Text != primary.item.Passage.Text ||
				!slices.ContainsFunc(answer.Links, func(link answerLink) bool { return link.URL == item.URL }) {
				t.Fatalf("limite non tenue ou signalement absent : %d octets, signalement %t, liens %+v", len(raw), row.PassagesTruncated, answer.Links)
			}
			for _, locator := range []string{"Condition", "Exception", "Calendrier"} {
				if !slices.ContainsFunc(row.Passages, func(p documentPassage) bool { return p.Source.Passage == locator }) {
					t.Fatalf("passage prioritaire perdu : %s", locator)
				}
			}
		})
	}
}

func TestDossierPassageBudgetKeepsLaterEssentialEvidence(t *testing.T) {
	bundle := newDocumentaryAnswer("dossier")
	for i := range answerBundleItems {
		id := fmt.Sprintf("balisage-%02d", i)
		item := sampleRetrievedPassage(id+"-v1", "citation-originale", "Page 1", "Rapport sur le balisage.").item
		item.ID, item.URL = id, measureURL(id, 1)
		item.addIndexedPassage(sampleRetrievedPassage(item.Version, "texte-editorial", "Annexe",
			strings.Repeat("Élément du rapport & ", 170)).item.Passage)
		if i == answerBundleItems-1 {
			item.addIndexedPassage(sampleRetrievedPassage(item.Version, "citation-originale", "Condition",
				"Le versement suppose une convention préalable.").item.Passage)
		}
		bundle.Results = append(bundle.Results, item)
	}
	for _, tc := range []struct {
		format string
		limit  int
	}{{"dossier", answerSupplementTotalBytes}, {"court", answerShortSupplementTotalBytes}} {
		t.Run(tc.format, func(t *testing.T) {
			got, _, err := finalizeAnswer(bundle, tc.format)
			if err != nil {
				t.Fatal(err)
			}
			answer := got.(documentaryAnswer)
			var total int
			var truncated bool
			for _, row := range answer.Results {
				truncated = truncated || row.PassagesTruncated
				if len(row.Passages) > 0 {
					raw, _ := json.Marshal(row.Passages)
					total += len(raw)
				}
			}
			last := answer.Results[len(answer.Results)-1]
			raw, _ := json.Marshal(answer)
			if total > tc.limit || len(raw)*2 >= maxOutput || !truncated || last.Passage == nil ||
				!slices.ContainsFunc(last.Passages, func(p documentPassage) bool { return p.Source.Passage == "Condition" }) {
				t.Fatalf("budget agrégé ou priorité de la condition perdus : %d octets supplémentaires, %d octets, signalement %t", total, len(raw), truncated)
			}
		})
	}
}
