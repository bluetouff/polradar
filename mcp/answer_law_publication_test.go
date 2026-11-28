package main

import "testing"

func TestLawSourceDateRequiresPublicationEvidence(t *testing.T) {
	tests := []struct {
		source answerSource
		legacy bool
		want   string
	}{
		{answerSource{Publication: "2026-08-19"}, false, "2026-08-19"},
		{answerSource{Passage: "Journal officiel du 19 août 2026 · articles 2 et 4"}, true, "2026-08-19"},
		{answerSource{Passage: "Journal officiel du 19 août 2026 · articles 2 et 4"}, false, ""},
		{answerSource{Passage: "Promulgation du 18 août 2026"}, true, ""},
		{answerSource{Passage: "Journal officiel du 31 juin 2026"}, true, ""},
		{answerSource{Passage: "Journal officiel du 19 août 2026 à confirmer"}, true, ""},
	}
	for _, tc := range tests {
		if got := lawSourceDate(tc.source, tc.legacy); got != tc.want {
			t.Errorf("Date du passage %q = %q, attendue %q", tc.source.Passage, got, tc.want)
		}
	}
}

func TestPublishedLawPublicationAnswer(t *testing.T) {
	c, err := (&store{root: publishedSite(t)}).load()
	if err != nil {
		t.Fatal(err)
	}
	if c.contract.major("relations") != dataMajor {
		t.Skip("relations documentaires absentes de l’édition")
	}
	graph, err := c.proofGraph(collections["relations"].file)
	if err != nil {
		t.Fatal(err)
	}
	if len(graph.byNode["loi-2026-794"]) == 0 {
		t.Skip("la loi du 18 août 2026 ne figure pas dans l’édition")
	}
	for _, question := range []string{
		"La loi relative au droit à l’aide à mourir est du 18 août 2026. Quel jour le Journal officiel l’a-t-il publiée ?",
		"Quel jour le Journal officiel a-t-il publié la loi du 18 août 2026 relative au droit à l’aide à mourir ?",
		"Quand la loi n° 2026-794 a-t-elle été publiée ?",
	} {
		t.Run(question, func(t *testing.T) {
			got, _, err := c.answer(answerArgs{Question: question})
			if err != nil {
				t.Fatal(err)
			}
			answer := got.(documentaryAnswer)
			if answer.Intent != "juridique" || answer.State != "documente" || len(answer.Results) != 1 {
				t.Fatalf("Publication non documentée : %+v", answer)
			}
			item := answer.Results[0]
			if item.Date != "2026-08-19" || item.Kind != "publication" ||
				len(item.Facts) != 1 || item.Facts[0].Value != item.Date || len(item.Sources) != 1 ||
				item.Facts[0].SourceID != item.Sources[0].ID || item.Sources[0].Publication != item.Date ||
				item.Sources[0].URL != "https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000054706877" {
				t.Fatalf("Date ou preuve incorrecte : %+v", item)
			}
		})
	}
	for _, question := range []string{
		"À quelle date le Journal officiel a-t-il publié la loi du 23 août 2026 relative au droit à l’aide à mourir ?",
		"À quelle date le Journal officiel a-t-il publié la loi sur la garde des enfants ?",
	} {
		got, _, err := c.answer(answerArgs{Question: question})
		if err != nil || got.(documentaryAnswer).State != "hors-perimetre" {
			t.Fatalf("%s : %+v (%v)", question, got, err)
		}
	}
}

func TestPublishedDatedArchiveUsesCoverageIndex(t *testing.T) {
	c, err := (&store{root: publishedSite(t)}).load()
	if err != nil {
		t.Fatal(err)
	}
	for _, question := range []string{
		"Dans les archives de Polradar, quelle position le relevé du Sénat donne-t-il pour le 4 octobre 2021 ?",
		"Dans les archives du Sénat, quelle position le relevé donne-t-il pour le 2021-10-04 ?",
		"Quel vote individuel de Raphaël Glucksmann le registre Polradar indique-t-il pour le 18 mars 2024 au Parlement européen ?",
	} {
		got, _, err := c.answer(answerArgs{Question: question})
		if err != nil {
			t.Fatal(err)
		}
		answer := got.(documentaryAnswer)
		if answer.Intent != "scrutin" || answer.State != "hors-perimetre" || answer.Reason != "periode_hors_registre" ||
			answer.Coverage.URL != parliamentaryArchivePage || len(answer.Results) != 0 ||
			len(answer.Links) != 1 || answer.Links[0].URL != parliamentaryArchiveIndex {
			t.Fatalf("%s : mauvais repère de couverture : %+v", question, answer)
		}
	}
}
