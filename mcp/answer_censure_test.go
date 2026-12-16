package main

import (
	"slices"
	"strings"
	"testing"
	"time"
)

func TestPublishedCensureAnswers(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	index, err := c.actIndex()
	if err != nil {
		t.Fatal(err)
	}
	if !slices.ContainsFunc(index.Actes, func(row actRow) bool { return row.ID == "an17-10419" }) &&
		!slices.ContainsFunc(index.Actes, func(row actRow) bool { return row.ID == "VTANR5L17V10419" }) {
		t.Skip("édition antérieure aux motions du 11 décembre")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	const date = "2026-12-11"
	motions := map[string]string{"10419": "125", "10420": "172"}
	for _, tc := range []struct {
		question string
		numbers  []string
	}{
		{"Quel est le résultat du scrutin n° 10419 de l’Assemblée nationale ?", []string{"10419"}},
		{"Au scrutin 10419, combien de voix pour et combien en fallait-il ?", []string{"10419"}},
		{"Combien de voix favorables et quel seuil pour le scrutin 10420 ?", []string{"10420"}},
		{"Combien de suffrages ont soutenu la motion de Boris Vallaud au scrutin nº 10420 ?", []string{"10420"}},
		{"Quel a été le résultat des scrutins 10419 et 10420 ?", []string{"10419", "10420"}},
		{"Donne les voix pour et la majorité requise pour le scrutin 10420 et le scrutin 10419.", []string{"10419", "10420"}},
		{"Combien de voix ont obtenu les deux motions de censure sur la première partie du PLFSS 2027 le 11 décembre 2026 ?", []string{"10419", "10420"}},
	} {
		t.Run(tc.question, func(t *testing.T) {
			out := answerThroughTransports(t, h, tc.question, c.commit)
			expectComparisonFields(t, out.Data, map[string]any{
				"/intention": "scrutin", "/etat": "documente", "/couverture/total": float64(len(tc.numbers)),
			})
			payload := decoded(t, out.Data)
			results := payload["resultats"].([]any)
			if out.Empty || len(results) != len(tc.numbers) {
				t.Fatalf("scrutins incomplets : %v", payload)
			}
			for _, number := range tc.numbers {
				url := "https://www.assemblee-nationale.fr/dyn/17/scrutins/" + number
				var match map[string]any
				for _, value := range results {
					item := value.(map[string]any)
					if source, _ := answerAt(item, "/sources/0/url"); source == url {
						match = item
						break
					}
				}
				if match == nil {
					t.Fatalf("relevé officiel absent : %s", url)
				}
				expectComparisonFields(t, match, map[string]any{"/date": date})
				want := map[string]string{"Voix pour": motions[number], "Seuil requis": "288", "Issue du scrutin": "rejeté"}
				for _, raw := range match["chiffres"].([]any) {
					fact := raw.(map[string]any)
					label := fact["libelle"].(string)
					expected, ok := want[label]
					if !ok {
						t.Fatalf("champ de décompte inattendu : %v", fact)
					}
					expectComparisonFields(t, fact, map[string]any{
						"/valeur": expected, "/valeurCitable": expected, "/periode": date,
						"/urlSource": url, "/sourceId": match["id"],
					})
					delete(want, label)
				}
				if len(want) > 0 {
					t.Fatalf("faits non restitués : %v", want)
				}
			}
		})
	}
	for _, tc := range []struct{ question, state, reason string }{
		{"Quel est le résultat du scrutin 10419 du 10 décembre 2026 ?", "sans-resultat", "aucune_correspondance"},
		{"Quel est le résultat des scrutins 10419 ou 10420 ?", "ambigu", "scrutin_a_preciser"},
		{"Combien de voix contre au scrutin 10420 ?", "partiel", "total_non_documente"},
	} {
		t.Run(tc.question, func(t *testing.T) {
			out := answerThroughTransports(t, h, tc.question, c.commit)
			expectComparisonFields(t, out.Data, map[string]any{"/etat": tc.state, "/motif": tc.reason})
			if tc.state == "partiel" {
				value, _ := answerAt(out.Data, "/resultats/0/chiffres")
				for _, raw := range value.([]any) {
					if strings.Contains(raw.(map[string]any)["libelle"].(string), "contre") {
						t.Fatal("le compte rendu ne décompte pas les votes contre")
					}
				}
			}
		})
	}
}

func TestAssemblyThresholdRequiresMatchingRecord(t *testing.T) {
	const title = "Assemblée nationale · VTANR5L17V123 · syntheseVote.nbrSuffragesRequis"
	doc := actDocument{Title: title, URL: assemblyVoteData}
	row := actRow{ID: "an17-123", EditorialID: "an17-123", Titre: "Motion de censure", Institution: "assemblee", Source: "https://www.assemblee-nationale.fr/dyn/17/scrutins/123", Documents: []actDocument{doc}}
	for _, change := range []func(*actRow){
		func(r *actRow) { r.EditorialID = "an17-124" },
		func(r *actRow) { r.Institution = "senat" },
		func(r *actRow) { r.Titre = "Amendement" },
		func(r *actRow) { r.Source += "0" },
		func(r *actRow) { r.Documents = []actDocument{{Title: title, URL: assemblyVoteData + "?redirect=1"}} },
		func(r *actRow) {
			r.Documents = []actDocument{{Title: strings.Replace(title, "123", "124", 1), URL: assemblyVoteData}}
		},
	} {
		bad := row
		change(&bad)
		bad.attachSessionSource()
		if bad.sessionURL != "" {
			t.Fatal("unrelated source accepted")
		}
	}
	row.attachSessionSource()
	ref := row.thresholdReference()
	if ref.URL != assemblyVoteData || ref.Passage != "VTANR5L17V123 · syntheseVote.nbrSuffragesRequis" {
		t.Fatal("missing record locator")
	}
}
