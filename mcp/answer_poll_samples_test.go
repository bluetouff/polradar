package main

import (
	"slices"
	"testing"
)

func TestPublishedPollSampleAnswers(t *testing.T) {
	c, err := (&store{root: publishedSite(t)}).load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("notices absentes de l’édition de compatibilité")
	}
	for _, tc := range []struct {
		name, question, period, notice, state string
		values                                []string
	}{
		{
			"inscrits de l’enquête sans confondre la base utile",
			"Combien d’inscrits ont été interrogés dans l’enquête Ipsos BVA pour Le Parisien des 21 et 22 octobre 2026 ?",
			"2026-10-21 – 2026-10-22", "https://www.commission-des-sondages.fr/notices/medias/fichiers/add/2357", "documente",
			[]string{"1500"},
		},
		{
			"deux bases distinctes et terrain sans année dans la demande",
			"Dans le Cluster17 pour Politico des 9 et 10 novembre, quels sont l’effectif total interrogé et le nombre d’inscrits sur les listes ?",
			"2026-11-09 – 2026-11-10", "https://www.commission-des-sondages.fr/notices/medias/fichiers/add/2387", "documente",
			[]string{"1242", "1164"},
		},
		{
			"le premier jour du terrain écarte une autre vague",
			"Combien d’inscrits ont été interrogés dans l’enquête Ipsos BVA pour Le Parisien des 20 et 22 octobre 2026 ?",
			"", "", "sans-resultat", nil,
		},
		{
			"un premier jour impossible ne sélectionne pas une vague par son dernier jour",
			"Combien d’inscrits ont été interrogés dans l’enquête Ipsos BVA pour Le Parisien des 32 et 22 octobre 2026 ?",
			"", "", "ambigu", nil,
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			raw, empty, err := c.answer(answerArgs{Question: tc.question, ExpectedRevision: c.commit})
			if err != nil {
				t.Fatal(err)
			}
			reply := raw.(documentaryAnswer)
			if tc.values == nil {
				if !empty || reply.Intent != "sondage" || reply.State != tc.state {
					t.Fatal(reply)
				}
				return
			}
			if empty || reply.Intent != "sondage" || reply.State != tc.state || len(reply.Results) != 1 {
				t.Fatal(reply)
			}
			item := reply.Results[0]
			if item.Status != "echantillon" || len(item.Sources) != 1 || item.Sources[0].URL != tc.notice {
				t.Fatal(item)
			}
			values := []string{}
			for _, fact := range item.Facts {
				values = append(values, fact.Value)
				if fact.SourceID != item.Sources[0].ID || fact.Period != tc.period || fact.Unit != "personnes" {
					t.Fatal(fact)
				}
			}
			if !slices.Equal(values, tc.values) {
				t.Fatalf("effectifs inattendus : %v", item.Facts)
			}
		})
	}
	t.Run("preuves distinctes pour l’échantillon et le score", func(t *testing.T) {
		raw, empty, err := c.answer(answerArgs{
			Question:         "Dans le sondage ipsos-2026-10-24-attal-philippe, combien d’inscrits dans l’enquête et quel score pour Nathalie Arthaud ?",
			ExpectedRevision: c.commit,
		})
		if err != nil {
			t.Fatal(err)
		}
		reply := raw.(documentaryAnswer)
		if empty || reply.State != "documente" || len(reply.Results) != 1 {
			t.Fatal(reply)
		}
		item := reply.Results[0]
		if len(item.Facts) != 3 || len(item.Sources) != 2 ||
			item.Facts[0].Value != "1500" || item.Facts[1].Value != "1057" || item.Facts[2].Value != "0.5" ||
			item.Facts[0].SourceID != item.Sources[1].ID || item.Facts[2].SourceID != item.Sources[0].ID ||
			item.Sources[1].URL != "https://www.commission-des-sondages.fr/notices/medias/fichiers/add/2357" ||
			item.Sources[0].URL != item.Sources[1].URL+"#page=11" {
			t.Fatal(item)
		}
	})
}
