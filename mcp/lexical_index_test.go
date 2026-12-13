package main

import (
	"maps"
	"slices"
	"strings"
	"testing"
)

func TestLexicalWordsAndNumericBoundaries(t *testing.T) {
	for _, text := range []string{"hôpital à Mayotte", "guichet-unique d’assurance", "œuvre / école", "Ⅳ, ² et ٣", "sans…ponctuation", "?!", ""} {
		folded := accents.Replace(strings.ToLower(text))
		if got, want := lexicalTokens(text), lexicalWord.FindAllString(folded, -1); !slices.Equal(got, want) {
			t.Errorf("%q : %v au lieu de %v", text, got, want)
		}
	}
	if got := lexicalTokens("2 000,50 € et 5 %"); !slices.Equal(got, []string{"2000.50", "€", "et", "5", "%"}) {
		t.Fatal(got)
	}
}

func TestLexicalIndexKeepsCandidates(t *testing.T) {
	records := []lexicalRecord{
		{titleTerms: []string{"hydrogene"}, body: []string{"microreacteur", "microreseau"}},
		{titleTerms: []string{"fossile"}, body: []string{"fossile", "microreseau"}},
		{titleTerms: []string{"hydrogene"}, body: []string{"hydrogene"}},
		{body: []string{"prix"}},
	}
	measures := []measure{
		{Candidate: "a", Theme: "transport", SecondaryThemes: []string{"numerique"}, Scope: "campagne"},
		{Candidate: "b", Theme: "energie", Scope: "parti"},
		{Candidate: "a", Theme: "energie", Scope: "archive"},
		{Candidate: "b", Theme: "transport", Scope: "campagne"},
	}
	x := newLexicalIndex()
	for i, row := range records {
		x.add(uint32(i), row, measures[i], i%2 == 1)
	}
	x.terms = slices.Sorted(maps.Keys(x.postings))
	for _, test := range []struct {
		query string
		args  searchArgs
		want  []int
	}{
		{"micro", searchArgs{}, []int{0, 1}},
		{"micro hydrogene", searchArgs{}, []int{0, 1}},
		{"micro", searchArgs{Theme: "energie"}, []int{1, 2}},
		{"micro", searchArgs{Theme: "numerique"}, []int{0}},
		{"hydrogene", searchArgs{}, []int{0, 2}},
		{"hydrogene", searchArgs{Candidate: "inconnu"}, nil},
		{"hydrogene", searchArgs{Scope: "archive"}, []int{2}},
		{"hydrogene", searchArgs{CandidateStatus: "retirees"}, []int{1, 3}},
		{"3.5", searchArgs{}, nil},
		{"", searchArgs{}, []int{0, 1, 2, 3}},
	} {
		got := slices.Collect(x.rows(test.args, strings.Fields(test.query), len(measures)))
		if !slices.Equal(got, test.want) {
			t.Errorf("Candidats pour %q et %+v : %v, attendus %v", test.query, test.args, got, test.want)
		}
	}
	if score, ok := records[0].rank("micro hydrogene", []string{"micro", "hydrogene"}); !ok || score != 9 {
		t.Fatalf("Le classement doit conserver le poids du préfixe et du titre : %d, %v", score, ok)
	}
}
