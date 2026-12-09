package main

import (
	"slices"
	"testing"
)

func TestDatedCandidacyAndArchiveRequireSeparateEvidence(t *testing.T) {
	for _, tc := range []struct {
		name, edition, publication string
		withdrawal, archive        bool
		want                       []string
	}{
		{"retrait confirmé", "10 avril 2028", "2028-04-05", true, true, []string{"documente", "documente"}},
		{"borne incluse", "5 avril 2028", "2028-04-05", true, true, []string{"documente", "documente"}},
		{"retrait postérieur", "3 avril 2028", "2028-04-04", true, true, []string{"sans-resultat", "documente"}},
		{"preuve postérieure", "10 avril 2028", "2028-04-11", true, true, []string{"sans-resultat", "documente"}},
		{"preuve antérieure au retrait", "10 avril 2028", "2028-04-03", true, true, []string{"sans-resultat", "documente"}},
		{"date future", "30 avril 2028", "2028-04-05", true, true, []string{"sans-resultat", "documente"}},
		{"date invalide", "31 avril 2028", "2028-04-05", true, true, []string{"sans-resultat", "documente"}},
		{"statut courant seul", "10 avril 2028", "2028-04-05", false, true, []string{"sans-resultat", "documente"}},
		{"archive sans preuve", "10 avril 2028", "2028-04-05", true, false, []string{"documente", "sans-resultat"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			person := passageCandidate
			person.Status, person.StatusSource = "Candidature déclarée", "communique"
			if tc.withdrawal {
				person.Status, person.WithdrawnOn = "Candidature retirée", "2028-04-04"
			}
			m := passageMeasure("gardes", reference{SourceID: "rapport", Locator: "Section 4", Fragment: ":~:text=payer%20double%20les%20gardes"})
			m.Title = "Payer double les gardes portuaires"
			m.Scope = "archive"
			c := passageSnapshot(m)
			c.Candidates = []candidate{person}
			c.Meta.Edition = "2028-04-22"
			c.bySource["communique"] = source{ID: "communique", Title: "Communiqué", URL: "https://preuves.example/communique", Published: &tc.publication, Checked: "2028-04-21"}
			if !tc.archive {
				delete(c.bySource, "rapport")
			}
			question := "Dans l’édition du " + tc.edition + ", " + person.Name + " est-il toujours candidat ? " +
				"Dans sa mesure archivée, quel coefficient de rémunération vise les gardes portuaires ?"
			wire, _, err := c.answer(answerArgs{Question: question, Format: "court"})
			if err != nil {
				t.Fatal(err)
			}
			result := wire.(documentaryAnswer)
			var states []string
			for _, part := range result.Parts {
				states = append(states, part.State)
				if part.State == "sans-resultat" && len(part.Items) != 0 {
					t.Fatalf("un volet non documenté cite un résultat : %+v", part)
				}
			}
			if result.Intent != "dossier" || !slices.Equal(states, tc.want) {
				t.Fatalf("volets : %+v", result)
			}
			if result.Parts[0].State == "documente" {
				item := result.Results[result.Parts[0].Items[0]]
				fact := item.Facts[1]
				if fact.Period != documentaryDayValue(normalize(tc.edition)) || fact.URLSource != "https://preuves.example/communique" ||
					fact.ValeurCitable != "Candidature retirée" || item.Kind != "evenement" || item.Date != person.WithdrawnOn {
					t.Fatalf("date ou source du statut non préservée : %+v", item)
				}
			}
			if result.Parts[1].State == "documente" {
				fact := result.Results[result.Parts[1].Items[0]].Facts[0]
				if fact.Period != "" || fact.ValeurCitable != "×2" || fact.URLSource != "https://preuves.example/rapport#:~:text=payer%20double%20les%20gardes" {
					t.Fatalf("preuve d’archive modifiée par la date de candidature : %+v", fact)
				}
			}
			if tc.want[0] != tc.want[1] && result.State != "partiel" {
				t.Fatalf("le dossier doit rester partiel lorsqu’un volet manque : %+v", result)
			}
		})
	}
}
