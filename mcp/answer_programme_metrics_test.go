package main

import (
	"encoding/json"
	"slices"
	"testing"
	"time"
)

func TestPublishedProgrammeMetricQuestions(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition antérieure à ces mesures et leurs chiffres")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, test := range []struct {
		name, question, id string
		values             []string
	}{
		{"formation et recrutement", "Dans le volet santé, combien de médecins Édouard Philippe prévoit-il de former par an et combien d’assistants médicaux veut-il recruter ?", "philippe-former-medecins-assistants-infirmiers", []string{"14000", "20000"}},
		{"unité annuelle", "Combien de médecins par an Édouard Philippe envisage-t-il de former pendant le quinquennat ?", "philippe-former-medecins-assistants-infirmiers", []string{"14000"}},
		{"ratio public privé", "Dans le plan Horizon 2050 d’Édouard Philippe, combien d’euros privés prévoit-il pour un euro public ?", "philippe-travail-plan-horizon-2050", []string{"1"}},
		{"durée après reprise", "Quelle durée de cumul intégral de l’AAH et du salaire Édouard Philippe prévoit-il après la reprise d’un emploi ?", "philippe-cumuler-integralement-aah-et-salaire-pendant-un-an-a-la-reprise-demploi", []string{"1"}},
		{"durée annuelle en zone sous-dotée", "Édouard Philippe veut faire intervenir des médecins dans les zones sous-dotées. Quelle durée minimale prévoit-il chaque année ?", "philippe-obligation-solidarite-medecins", []string{"1"}},
	} {
		t.Run(test.name, func(t *testing.T) {
			out := answerThroughTransports(t, h, test.question, c.commit)
			raw, err := json.Marshal(out.Data)
			if err != nil {
				t.Fatal(err)
			}
			var answer documentaryAnswer
			if err := json.Unmarshal(raw, &answer); err != nil {
				t.Fatal(err)
			}
			if answer.State != "documente" || len(answer.Results) != 1 || answer.Results[0].ID != test.id {
				t.Fatalf("fiche %s attendue, état %s, %d résultats", test.id, answer.State, len(answer.Results))
			}
			item := answer.Results[0]
			values := make([]string, 0, len(item.Facts))
			for _, fact := range item.Facts {
				values = append(values, fact.Value)
				if !slices.ContainsFunc(item.Sources, func(s answerSource) bool { return s.ID == fact.SourceID && s.Passage != "" && s.URL != "" }) {
					t.Errorf("chiffre sans passage cité : %s", fact.Label)
				}
			}
			if !slices.Equal(values, test.values) {
				t.Errorf("chiffres obtenus %v, attendus %v", values, test.values)
			}
		})
	}
	for _, question := range []string{
		"Combien d’assistants médicaux par an Édouard Philippe veut-il recruter ?",
		"Combien d’assistants médicaux Édouard Philippe veut-il recruter en un an ?",
		"Combien d’infirmiers en pratique avancée Édouard Philippe veut-il recruter par an pendant le quinquennat ?",
		"Édouard Philippe veut faire intervenir des médecins dans les zones sous-dotées. Quelle durée minimale prévoit-il par mois ?",
		"Dans le plan Horizon 2050 d’Édouard Philippe, combien d’euros privés prévoit-il pour deux euros publics ?",
		"Dans le plan Horizon 2050 d’Édouard Philippe, combien d’euros publics prévoit-il pour un euro privé ?",
		"Quelle durée de cumul intégral de l’AAH et du salaire Édouard Philippe prévoit-il après une démission ?",
		"Combien de médecins Édouard Philippe prévoit-il de former par an et combien d’hôpitaux veut-il construire ?",
	} {
		t.Run(question, func(t *testing.T) {
			out := answerThroughTransports(t, h, question, c.commit)
			if !out.Empty {
				t.Error("chiffre présenté malgré une condition non documentée")
			}
		})
	}
}
