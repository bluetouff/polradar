package main

import (
	"testing"
	"time"
)

func TestCitationDistinguishesFactorsFromOccurrences(t *testing.T) {
	for _, tc := range []struct{ label, value, want string }{
		{"Facteur d’augmentation", "2", "×2"},
		{"Multiplicateur des recettes", "1.5", "×1,5"},
		{"Nombre de renouvellements", "2", "2 fois"},
	} {
		got := answerCitationValue(answerFact{Label: tc.label, Value: tc.value, Unit: "fois"})
		if got != tc.want {
			t.Errorf("%s : %q, attendu %q", tc.label, got, tc.want)
		}
	}
}

func TestAnswerFactsBindOnlyTheirOwnSource(t *testing.T) {
	const first = "https://example.org/programme#emploi"
	const second = "https://example.org/programme#formation"
	item := newAnswerItem("programme", "Programme", "https://polradar.fr/mesures/programme/")
	item.Sources = []answerSource{
		{ID: "emploi", URL: first}, {ID: "formation", URL: second},
		{ID: "ambigue", URL: first}, {ID: "ambigue", URL: second},
	}
	item.Facts = []answerFact{
		{Value: "1250.50", Unit: "euros par an", SourceID: "emploi"},
		{Value: "2027-02-02", SourceID: "formation"},
		{Value: "2032", Unit: "année", SourceID: "formation"},
		{Value: "autorisé", SourceID: "ambigue", URLSource: second},
		{Value: "inconnu", SourceID: "emploi", URLSource: second},
		{Value: "14", Unit: "places", SourceID: "ambigue"},
		{Value: "40", Unit: "places"},
	}
	answer := documentaryAnswer{Results: []answerItem{item}}
	answer.bindFactCitations()
	facts := answer.Results[0].Facts
	if a := facts[0]; a.ValeurCitable != "1\u202f250,50 euros par an" || a.Value != "1250.50" || a.URLSource != first {
		t.Fatalf("montant ou source perdus : %+v", a)
	}
	if a := facts[1]; a.ValeurCitable != "2 février 2027" || a.Value != "2027-02-02" || a.URLSource != second {
		t.Fatalf("date ou source perdue : %+v", a)
	}
	if a := facts[2]; a.ValeurCitable != "2032" || a.Unit != "année" || a.URLSource != second {
		t.Fatalf("année civile mal rendue : %+v", a)
	}
	if a := facts[3]; a.ValeurCitable != "autorisé" || a.URLSource != second {
		t.Fatalf("le passage explicite doit départager les liens du même document : %+v", a)
	}
	for _, a := range facts[4:] {
		if a.ValeurCitable != "" || a.URLSource != "" {
			t.Fatalf("citation attribuée à un passage non déterminé : %+v", a)
		}
	}
}

func TestFactCitationsDistinguishLocatorsAtTheSameURL(t *testing.T) {
	const url = "https://example.org/ports"
	item := newAnswerItem("balisage", "Balisage des ports", measureURL("balisage", 1))
	item.Sources = []answerSource{
		{ID: "registre", URL: url, Passage: "Page 2"},
		{ID: "registre", URL: url, Passage: "Page 7"},
	}
	item.Facts = []answerFact{
		{Label: "Montant", Value: "3000", Unit: "euros", SourceID: "registre", URLSource: url},
		{Label: "Montant", Value: "2700", Unit: "euros", SourceID: "registre", URLSource: url, SourcePassage: "Page 7"},
	}
	a := documentaryAnswer{Results: []answerItem{item}}
	a.bindFactCitations()
	// A second pass must not silently recover a different citation.
	a.bindFactCitations()
	first, second := a.Results[0].Facts[0], a.Results[0].Facts[1]
	if first.SourceStatus != "repere_ambigu" || first.URLSource != "" || first.ValeurCitable != "" {
		t.Fatalf("repère arbitrairement choisi : %+v", first)
	}
	if second.SourceStatus != "" || second.SourcePassage != "Page 7" || second.URLSource != url || second.ValeurCitable == "" {
		t.Fatalf("repère explicite manquant : %+v", second)
	}
}

func TestUnresolvedFactOnlyQualifiesItsOwnPart(t *testing.T) {
	const url = "https://example.org/ports"
	item := newAnswerItem("balisage", "Balisage des ports", measureURL("balisage", 1))
	item.Sources = []answerSource{
		{ID: "registre", URL: url, Passage: "Page 2"},
		{ID: "registre", URL: url, Passage: "Page 7"},
	}
	item.Facts = []answerFact{{Label: "Montant", Value: "3000", Unit: "euros", SourceID: "registre", Condition: "année de démarrage"}}
	valid := item
	valid.Sources = item.Sources[:1]
	single := newDocumentaryAnswer("source")
	single.State, single.Results = "documente", []answerItem{item}
	check := func(a documentaryAnswer) documentaryAnswer {
		t.Helper()
		wire, _, err := finalizeAnswer(a, "court")
		if err != nil {
			t.Fatal(err)
		}
		got := wire.(documentaryAnswer)
		fact := got.Results[0].Facts[0]
		if got.State != "partiel" || fact.SourceStatus != "repere_ambigu" || fact.ValeurCitable != "" ||
			fact.URLSource != "" || fact.Value != "3000" || fact.Condition != "année de démarrage" {
			t.Fatalf("qualification ou fait consultable perdu : %+v, %+v", got, fact)
		}
		return got
	}
	if got := check(single); got.Reason != "preuve_non_attribuee" {
		t.Fatalf("motif du résultat manquant : %+v", got)
	}
	absent := valid
	absent.Facts = []answerFact{{Label: "Montant", Value: "3000", SourceID: "autre-registre"}}
	missing := single
	missing.Results = []answerItem{absent}
	wire, _, err := finalizeAnswer(missing, "dossier")
	if err != nil {
		t.Fatal(err)
	}
	got := wire.(documentaryAnswer)
	if fact := got.Results[0].Facts[0]; got.State != "partiel" || fact.SourceStatus != "source_non_attribuee" ||
		fact.ValeurCitable != "" || fact.URLSource != "" || fact.Value != "3000" {
		t.Fatalf("fait sans référence originale considéré comme citable : %+v", got)
	}
	bundle := newDocumentaryAnswer("dossier")
	bundle.State, bundle.Results = "documente", []answerItem{item, valid}
	bundle.Parts = []answerPart{
		{Kind: "financement", State: "documente", Items: []int{0}},
		{Kind: "juridique", State: "documente", Items: []int{1}},
	}
	result := check(bundle)
	if result.Reason != "volets_incomplets" || result.Parts[0].State != "partiel" ||
		result.Parts[0].Reason != "preuve_non_attribuee" || result.Parts[1].State != "documente" ||
		result.Results[1].Facts[0].ValeurCitable == "" {
		t.Fatalf("le volet indépendant a été modifié, ou le volet ambigu n’a pas été signalé : %+v", result)
	}
}

func TestPublishedProgrammeFactsComeWithOriginalCitation(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition antérieure à ces mesures")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	result := answerThroughTransports(t, h, "Dans le volet santé, combien de médecins Édouard Philippe prévoit-il de former par an et combien d’assistants médicaux veut-il recruter ?", c.commit)
	const passage = "https://www.edouardphilippe.fr/programme/sante#:~:text=14%20000%20m%C3%A9decins%20par%20an%20pendant%20le%20quinquennat"
	expectComparisonFields(t, result.Data, map[string]any{
		"/resultats/0/chiffres/0/valeur":        "14000",
		"/resultats/0/chiffres/0/valeurCitable": "14\u202f000 médecins par an",
		"/resultats/0/chiffres/0/urlSource":     passage,
		"/resultats/0/chiffres/1/valeurCitable": "20\u202f000 assistants médicaux",
		"/resultats/0/chiffres/1/urlSource":     passage,
	})
}
