package main

import (
	"cmp"
	"reflect"
	"slices"
	"testing"
)

func metamorphicAnswer(t *testing.T, data *snapshot, args answerArgs) documentaryAnswer {
	t.Helper()
	args.ExpectedRevision = data.commit
	value, _, err := data.answer(args)
	answer, ok := value.(documentaryAnswer)
	if err != nil || !ok {
		t.Fatalf("%q : réponse illisible (%v)", args.Question, err)
	}
	return answer
}

func TestAnswerMetamorphicConstraints(t *testing.T) {
	c, err := (&store{root: constrainedAnswerFixture(t)}).load()
	if err != nil {
		t.Fatal(err)
	}
	const question = "Que contient mesure-exemple ?"
	baseline := metamorphicAnswer(t, c, answerArgs{Question: question, Constraints: &answerConstraints{
		Candidates: []string{"exemple"}, Scope: "parti", Version: new(2),
	}})
	if baseline.State != "documente" || len(baseline.Results) != 1 || baseline.Results[0].Version != "mesure-exemple-v2" ||
		len(baseline.Results[0].Sources) != 1 || baseline.Results[0].Sources[0].ID != "avant" {
		t.Fatalf("point de comparaison sans la version et la preuve attendues : %+v", baseline.Results)
	}
	compatible := metamorphicAnswer(t, c, answerArgs{Question: question, Constraints: &answerConstraints{
		Candidates: []string{"exemple"}, Scope: "parti", Version: new(2), Year: "2025", Author: "Collectif de test",
	}})
	if compatible.State != baseline.State || !reflect.DeepEqual(compatible.Results, baseline.Results) {
		t.Fatalf("une contrainte satisfaite a modifié la preuve : %+v", compatible.Results)
	}
	for _, variant := range []struct {
		name        string
		constraints answerConstraints
	}{
		{"auteur", answerConstraints{Candidates: []string{"exemple"}, Scope: "parti", Version: new(2), Author: "Camille Exemple"}},
		{"période", answerConstraints{Candidates: []string{"exemple"}, Scope: "parti", Version: new(2), Year: "2026"}},
		{"archive", answerConstraints{Candidates: []string{"exemple"}, Scope: "archive", Version: new(2)}},
	} {
		t.Run(variant.name, func(t *testing.T) {
			answer := metamorphicAnswer(t, c, answerArgs{Question: question, Constraints: &variant.constraints})
			if answer.State == "documente" || len(answer.Results) != 0 {
				t.Fatalf("la preuve courante a été présentée hors périmètre : %+v", answer.Results)
			}
		})
	}
}

func TestPublishedAnswerMetamorphicWording(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition antérieure aux réponses documentaires comparées")
	}
	for _, group := range []struct {
		name, intent, state string
		count               int
		questions           []string
	}{
		{"comparaison", "comparaison", "documente", 2, []string{
			"Compare Gabriel Attal et David Lisnard sur la CSG des salaires.",
			"Compare David Lisnard et Gabriel Attal sur la CSG des salaires !",
			"Compare les positions de Gabriel Attal et de David Lisnard sur la CSG des salaires.",
		}},
		{"comparaison-élision", "comparaison", "", 2, []string{
			"Compare Dominique de Villepin et Éric Zemmour sur la CSG des salaires.",
			"Compare les positions de Dominique de Villepin et d’Éric Zemmour sur la CSG des salaires.",
		}},
		{"scrutin", "scrutin", "documente", 1, []string{
			"Sur la proposition de loi pour une montagne vivante et souveraine, le 20 juillet 2026, combien de voix favorables au vote à l’Assemblée ?",
			"Sur la proposition de loi pour une montagne vivante et souveraine, le 2026-07-20, combien de voix favorables au vote à l’Assemblée ?",
			"Sur la proposition de loi pour une montagne vivante et souveraine le 20 juillet 2026, combien de voix favorables au vote a l'Assemblee ?",
		}},
		{"électricité", "simulation", "documente", 1, []string{
			"Pour 2 200 kWh d’électricité et 6 kVA, quelle économie avec Marine Le Pen si la baisse de TVA est transmise à 50 % ?",
			"Pour 2200 kWh d'electricite et 6 kVA, quelle economie avec Marine Le Pen si la baisse de TVA est transmise a 50% ?",
		}},
	} {
		t.Run(group.name, func(t *testing.T) {
			var expected []answerItem
			expectedState := group.state
			for i, question := range group.questions {
				answer := metamorphicAnswer(t, c, answerArgs{Question: question})
				if expectedState == "" && (answer.State == "documente" || answer.State == "partiel") {
					expectedState = answer.State
				}
				if answer.State != expectedState || answer.Intent != group.intent || len(answer.Results) != group.count {
					t.Fatalf("%q : état %s, intention %s, %d résultats", question, answer.State, answer.Intent, len(answer.Results))
				}
				items := slices.Clone(answer.Results)
				slices.SortFunc(items, func(a, b answerItem) int { return cmp.Or(cmp.Compare(a.Person, b.Person), cmp.Compare(a.ID, b.ID)) })
				if i == 0 {
					expected = items
				} else if !reflect.DeepEqual(items, expected) {
					t.Errorf("%q : la reformulation a changé les pièces, les faits ou leur attribution", question)
				}
			}
		})
	}
}

func TestPublishedAnswerMetamorphicScenarioUnits(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	if c.contract.major(economicScenarioCollection) == 0 {
		t.Skip("édition antérieure aux scénarios économiques")
	}
	gross := metamorphicAnswer(t, c, answerArgs{Question: "Simule la CSG pour 2 000 euros bruts mensuels."})
	converted, empty, err := c.economicScenario(economicScenarioArgs{
		Scenario: "csg", GrossCents: new(int64(200_000)), ExpectedRevision: c.commit,
	})
	typed, ok := converted.(documentaryAnswer)
	if err != nil || empty || !ok || gross.State != "documente" || len(gross.Results) == 0 || !reflect.DeepEqual(gross.Results, typed.Results) {
		t.Fatalf("euros et centimes doivent donner les mêmes résultats (%s : %d résultats, %s : %d résultats, %v)",
			gross.State, len(gross.Results), typed.State, len(typed.Results), err)
	}
	for _, variant := range []struct{ name, question string }{
		{"net", "Simule la CSG pour 2 000 euros nets mensuels."},
		{"annuel", "Simule la CSG pour 2 000 euros bruts par an."},
		{"devise", "Simule la CSG pour 2 000 dollars bruts mensuels."},
	} {
		t.Run(variant.name, func(t *testing.T) {
			answer := metamorphicAnswer(t, c, answerArgs{Question: variant.question})
			if answer.State == "documente" || len(answer.Results) != 0 {
				t.Fatalf("le résultat du profil brut mensuel en euros est repris pour %q : %+v", variant.question, answer.Results)
			}
		})
	}
}
