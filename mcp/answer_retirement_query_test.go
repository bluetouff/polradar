package main

import (
	"testing"
	"time"
)

func TestShortRetirementScope(t *testing.T) {
	for _, question := range []string{
		"1964", "retraite en 1964", "départ en 1964", "retraite 2027",
		"retraites 1964 et 1965", "retraite 1964 départ en 2026",
		"retraite 1964 carrière longue", "retraite 1964 fonction publique",
		"retraite 1964 Belgique", "retraite 1964 programme Retailleau",
		"retraite 1964 €", "retraite 1964 euros", "retraite mars avril 1965", "budget 1964",
	} {
		if shortRetirementQuery(question, normalize(question)) {
			t.Errorf("année de naissance déduite à tort pour %q", question)
		}
	}
}

func TestPublishedShortRetirementQueries(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.contract.major(economicScenarioCollection) == 0 {
		t.Skip("édition antérieure aux scénarios économiques")
	}
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	for _, mode := range []string{"", "recherche"} {
		for _, tc := range []struct{ query, id, age, duration string }{
			{"retraites 1964", "1963-mars-1965", "62 ans et 9 mois", "170 trimestres"},
			{"1964 retraite", "1963-mars-1965", "62 ans et 9 mois", "170 trimestres"},
			{"Âge légal 1964 ?", "1963-mars-1965", "62 ans et 9 mois", "170 trimestres"},
			{"née en 1964 retraite", "1963-mars-1965", "62 ans et 9 mois", "170 trimestres"},
			{"trimestres 1964", "1963-mars-1965", "62 ans et 9 mois", "170 trimestres"},
			{"taux plein 1964", "1963-mars-1965", "62 ans et 9 mois", "170 trimestres"},
			{"retraite mars 1965", "1963-mars-1965", "62 ans et 9 mois", "170 trimestres"},
			{"retraite avril 1965", "1965-avril", "63 ans", "171 trimestres"},
			{"retraite 1966", "1966", "63 ans et 3 mois", "172 trimestres"},
			{"retraite 1970", "1969-et-apres", "64 ans", "172 trimestres"},
		} {
			t.Run(mode+"/"+tc.query, func(t *testing.T) {
				out := answerArgsThroughTransports(t, h, answerArgs{Question: tc.query, Mode: mode, ExpectedRevision: c.commit})
				expectComparisonFields(t, out.Data, map[string]any{
					"/etat":                                 "documente",
					"/resultats/0/id":                       "retraite-" + tc.id,
					"/resultats/0/date":                     "2026-09-01",
					"/resultats/0/chiffres/0/valeurCitable": tc.age,
					"/resultats/0/chiffres/1/valeurCitable": tc.duration,
					"/resultats/0/chiffres/0/urlSource":     "https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006073189/LEGISCTA000006194414/2026-06-15",
				})
			})
		}
		out := answerArgsThroughTransports(t, h, answerArgs{Question: "retraite 1965", Mode: mode, ExpectedRevision: c.commit})
		if !out.Empty {
			t.Error("année de transition sans mois, aucun seuil unique n’est applicable")
		}
		expectComparisonFields(t, out.Data, map[string]any{"/etat": "ambigu", "/motif": "cohorte_a_preciser"})
	}
	out := answerArgsThroughTransports(t, h, answerArgs{Question: "retraite 1964", Mode: "recherche", ExpectedRevision: c.commit, Offset: 1})
	if !out.Empty {
		t.Error("la génération est répétée après la dernière page")
	}
}
