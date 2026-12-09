package main

import (
	"slices"
	"strings"
	"testing"
	"time"
)

func TestCollectiveFollowUpRequiresSameSourcedSubject(t *testing.T) {
	terms := tokenSet(reviewedSubjectTerms("allocation de mobilité"))
	rate := reference{SourceID: "projet", Fact: &sourceReferenceFact{
		Subject: "Allocation de mobilité", Label: "Niveau mensuel", Unit: "euros par mois", Condition: "Aux conditions du document",
	}}
	age := reference{SourceID: "projet", Fact: &sourceReferenceFact{
		Subject: "Allocation de mobilité des adultes", Label: "Âge minimal des adultes", Unit: "ans", Condition: "Pour les personnes en formation",
	}}
	unrelated := reference{SourceID: "projet", Fact: &sourceReferenceFact{
		Subject: "Allocation de logement des adultes", Label: "Âge minimal des adultes", Unit: "ans", Condition: "Pour les personnes en formation",
	}}
	otherSource := age
	otherSource.SourceID = "autre-document"
	if got := collectiveFollowUpReferences([]reference{unrelated, otherSource, age, rate}, terms); !slices.EqualFunc(got, []reference{rate, age}, func(a, b reference) bool { return a.SourceID == b.SourceID && a.Fact == b.Fact }) {
		t.Fatalf("mauvais rattachement : %d références", len(got))
	}
	for _, refs := range [][]reference{{rate, unrelated}, {rate, otherSource}, {rate, age, age}, {rate, rate, age}} {
		if got := collectiveFollowUpReferences(refs, terms); len(got) != 0 {
			t.Fatalf("preuves incompatibles retenues : %d références", len(got))
		}
	}
}

func TestPublishedCompoundProgrammeProofs(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition antérieure aux preuves des propositions")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	const justice = "Jean-Michel Fauvergue : quels juges bénéficieraient de l’indépendance ? D’après le projet commun de LFI et les Écologistes, quel corps renforcerait son indépendance vis-à-vis de l’exécutif ?"
	const autonomy = "Selon le projet commun de LFI et les Écologistes, quel est l’âge d’accès à la garantie d’autonomie ? Qu’indique le même passage sur son âge d’accès et le niveau mensuel ?"
	for _, tc := range []struct {
		name, question, title string
		want                  map[string]any
	}{
		{"justice", justice, "dossier", map[string]any{
			"/resultats/0/id": "fauvergue-justice-independance-juges-siege",
			"/resultats/1/id": "projet-coalition-lfi-ecologistes-parquet-independant-et-modernisation-tribunaux",
		}},
		{"autonomie", autonomy, "proposition", map[string]any{
			"/resultats/0/id":               "projet-coalition-lfi-ecologistes-garantie-autonomie-jeunes-lycees-pro",
			"/resultats/0/chiffres/0/unite": "euros par mois",
			"/resultats/0/chiffres/1/unite": "ans",
			"/resultats/0/chiffres/2/unite": "ans",
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			out := answerArgsThroughTransports(t, h, answerArgs{Question: tc.question, Format: "court", ExpectedRevision: c.commit})
			expectComparisonFields(t, out.Data, tc.want)
			expectComparisonFields(t, out.Data, map[string]any{"/etat": "partiel", "/intention": tc.title})
			if tc.name == "autonomie" {
				for _, path := range []string{"/resultats/0/chiffres/0/urlSource", "/resultats/0/chiffres/1/urlSource", "/resultats/0/chiffres/2/urlSource"} {
					url, exists := answerAt(out.Data, path)
					if verified, typed := url.(string); !exists || !typed || !strings.HasSuffix(verified, "#page=8") {
						t.Errorf("référence de la page 8 manquante pour %s", path)
					}
				}
			}
		})
	}
	t.Run("contrepartie non établie", func(t *testing.T) {
		question := strings.Replace(justice, "de l’exécutif", "du Sénat", 1)
		out := answerThroughTransports(t, h, question, c.commit)
		expectComparisonFields(t, out.Data, map[string]any{
			"/etat": "partiel", "/intention": "dossier", "/volets/1/etat": "sans-resultat",
			"/resultats/0/id": "fauvergue-justice-independance-juges-siege",
		})
		if _, ok := answerAt(out.Data, "/resultats/1"); ok {
			t.Fatal("une autre institution a été citée malgré la contrepartie non établie")
		}
	})
}
