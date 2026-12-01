package main

import (
	"slices"
	"testing"
	"time"
)

func TestCitedLawSections(t *testing.T) {
	for _, test := range []struct {
		label string
		want  []lawSection
	}{
		{"DSA, art. 19 et 28 § 2", []lawSection{{"19", ""}, {"28", "2"}}},
		{"RGPD, art. 21 § 2 et 3", []lawSection{{"21", "2"}, {"21", "3"}}},
		{"DMA, art. 6 § 9", []lawSection{{"6", "9"}}},
		{"RGPD, chapitre V", nil},
	} {
		if got := citedLawSections(test.label); !slices.Equal(got, test.want) {
			t.Errorf("%q : %v, attendu %v", test.label, got, test.want)
		}
	}
}

func TestPublishedEuropeanLawAnswer(t *testing.T) {
	data := &store{root: publishedSite(t)}
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.contract.major("droit") != dataMajor {
		t.Skip("édition sans dossiers juridiques")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, test := range []struct{ question, id, instrument, article, paragraph string }{
		{"Comment le DSA traite-t-il les publicités profilées pour les mineurs à l’article 28 ?", "publicite", "eurlex-dsa", "28", "2"},
		{"À quoi sert le paragraphe 3 de l’article 26 du DSA sur les publicités ?", "publicite", "eurlex-dsa", "26", "3"},
		{"Que prévoit le RGPD à son article 33 sur les violations de données et leur notification ?", "signalement-cyber", "eurlex-rgpd", "33", ""},
		{"Quel droit le RGPD donne-t-il à l’article 20 pour récupérer les données fournies ?", "portabilite", "eurlex-rgpd", "20", ""},
		{"Que prévoit l’article 6, paragraphe 9 du DMA pour la portabilité ?", "portabilite", "eurlex-dma", "6", "9"},
	} {
		t.Run(test.instrument+"-"+test.article, func(t *testing.T) {
			out := answerThroughTransports(t, h, test.question, c.commit)
			want := map[string]any{
				"/etat": "documente", "/intention": "juridique", "/resultats/0/id": test.id,
				"/resultats/0/chiffres/0/valeur": "Article " + test.article, "/resultats/0/chiffres/0/sourceId": test.instrument,
				"/resultats/0/sources/0/id": test.instrument,
			}
			if test.paragraph != "" {
				want["/resultats/0/chiffres/1/valeur"] = "Paragraphe " + test.paragraph
			}
			expectComparisonFields(t, out.Data, want)
		})
	}
	for _, test := range []struct{ question, state string }{
		{"Que prévoit l’article 33 du RGPD sur le droit à la portabilité ?", "hors-perimetre"},
		{"L’article 28 paragraphe 9 du DSA concerne-t-il les mineurs ?", "hors-perimetre"},
		{"Que disent les articles 20 et 22 du RGPD ?", "ambigu"},
		{"Que dit l’article 20 du RGPD en vigueur le 1er janvier 2010 ?", "hors-perimetre"},
	} {
		out := answerThroughTransports(t, h, test.question, c.commit)
		expectComparisonFields(t, out.Data, map[string]any{"/etat": test.state, "/intention": "juridique"})
		if !out.Empty {
			t.Error("passage présenté malgré le périmètre incompatible")
		}
	}
}
