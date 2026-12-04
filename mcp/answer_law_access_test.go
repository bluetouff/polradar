package main

import (
	"slices"
	"testing"
	"time"
)

func TestWalletLawQuestionKeepsTheRequestedScope(t *testing.T) {
	tests := []struct {
		question string
		want     digitalWalletFields
	}{
		{"Les services publics restent-ils accessibles si je n’utilise pas le portefeuille eIDAS ?", digitalWalletFields{access: true}},
		{"Combien de portefeuilles d’identité numérique faut-il proposer au minimum dans chaque État membre ?", digitalWalletFields{minimum: true}},
		{"Puis-je accéder aux services privés sans portefeuille d’identité numérique et quel nombre de portefeuilles doit fournir un État membre ?", digitalWalletFields{access: true, minimum: true}},
		{"Peut-on me refuser l’accès aux services publics si je refuse le portefeuille d’identité numérique ?", digitalWalletFields{}},
		{"En 2025, les services publics sont-ils accessibles sans le portefeuille d’identité numérique ?", digitalWalletFields{}},
		{"Combien de temps un État membre a-t-il pour fournir des portefeuilles eIDAS ?", digitalWalletFields{}},
		{"Combien de portefeuilles numériques peuvent être utilisés par titulaire ?", digitalWalletFields{}},
	}
	for _, test := range tests {
		if got := requestedWalletFields(normalize(test.question)); got != test.want {
			t.Errorf("%s : %+v, attendu %+v", test.question, got, test.want)
		}
	}
}

func TestWalletEvidenceRequiresTheNamedParagraphsAndUnqualifiedSummary(t *testing.T) {
	rule := lawRule{
		Body: "Le cadre eIDAS demande à chaque État membre de fournir au moins un portefeuille d’identité numérique. Son utilisation reste volontaire. Les services publics et privés restent accessibles par d’autres moyens d’identification existants.",
		Refs: []lawReference{{SourceID: "eurlex-eidas-2024", Label: "eIDAS, art. 5 bis § 1 et 15"}},
	}
	both := digitalWalletFields{access: true, minimum: true}
	for _, modified := range []lawRule{
		{Body: rule.Body, Refs: nil},
		{Body: rule.Body, Refs: []lawReference{{SourceID: "eurlex-eidas-2024", Label: "eIDAS, art. 5 bis § 14"}}},
		{Body: rule.Body, Refs: append(slices.Clone(rule.Refs), lawReference{SourceID: "autre-article"})},
		{Body: rule.Body + " Une réserve s’applique.", Refs: rule.Refs},
	} {
		if facts := summarizedWalletFacts(modified, both); len(facts) != 0 {
			t.Fatalf("preuve mal délimitée : %+v", facts)
		}
	}
}

func TestPublishedWalletFactsCiteSeparateParagraphsAcrossTransports(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.contract.major("droit") != dataMajor || c.commit == answerLegacyCommit {
		t.Skip("édition sans dossier juridique compatible")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	const question = "Puis-je accéder aux services privés sans portefeuille d’identité numérique et quel nombre de portefeuilles doit fournir un État membre ?"
	const source = "https://eur-lex.europa.eu/eli/reg/2024/1183/oj?locale=fr"
	out := answerThroughTransports(t, h, question, c.commit)
	expectComparisonFields(t, out.Data, map[string]any{
		"/etat":                                 "documente",
		"/resultats/0/chiffres/0/valeurCitable": "Oui",
		"/resultats/0/chiffres/0/condition":     "Par d’autres moyens d’identification existants.",
		"/resultats/0/chiffres/0/urlSource":     source,
		"/resultats/0/chiffres/0/repereSource":  "Article 5 bis, paragraphe 15",
		"/resultats/0/chiffres/1/valeurCitable": "Au moins un portefeuille",
		"/resultats/0/chiffres/1/urlSource":     source,
		"/resultats/0/chiffres/1/repereSource":  "Article 5 bis, paragraphe 1",
	})
}
