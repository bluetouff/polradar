package main

import (
	"encoding/json"
	"slices"
	"testing"
)

const (
	ipsosOctobreNotice    = "https://www.commission-des-sondages.fr/files/notices/2026/octobre/10338-pres-iv-ipsos-bva-le-parisien-24-octobre.pdf"
	clusterNovembreNotice = "https://www.commission-des-sondages.fr/files/notices/2026/novembre/10368-pres-iv-cluster17-politico-11-novembre.pdf"
)

func TestPublishedPollSampleAnswers(t *testing.T) {
	c, err := publishedStore(t).load()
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
			"2026-10-21 – 2026-10-22", ipsosOctobreNotice, "documente",
			[]string{"1500"},
		},
		{
			"deux bases distinctes et terrain sans année dans la demande",
			"Dans le Cluster17 pour Politico entre le 9 et le 10 novembre, quels sont l’effectif total interrogé et le nombre d’inscrits sur les listes ?",
			"2026-11-09 – 2026-11-10", clusterNovembreNotice, "documente",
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
			if item.Status != "echantillon" || len(item.Sources) != 2 || item.Sources[0].URL != tc.notice || item.Sources[1].URL != tc.notice+"#page=2" {
				t.Fatal(item)
			}
			values := []string{}
			for _, fact := range item.Facts {
				values = append(values, fact.Value)
				if fact.SourceID != item.Sources[1].ID || fact.URLSource != item.Sources[1].URL || fact.Period != tc.period || fact.Unit != "personnes" {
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
		if len(item.Facts) != 3 || len(item.Sources) != 3 ||
			item.Facts[0].Value != "1500" || item.Facts[1].Value != "1057" || item.Facts[2].Value != "0.5" ||
			item.Facts[0].URLSource != ipsosOctobreNotice+"#page=2" || item.Facts[1].URLSource != ipsosOctobreNotice ||
			item.Facts[2].URLSource != ipsosOctobreNotice+"#page=11" {
			t.Fatal(item)
		}
	})
}

func TestPublishedPollSurveyMetadata(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("notices absentes de l’édition de compatibilité")
	}
	for _, tc := range []struct {
		name, question, source string
		facts                  [][2]string
	}{
		{
			"commanditaires de la vague, une seule notice pour plusieurs scénarios",
			"Qui a commandé le sondage Toluna Harris Interactive diffusé le 9 novembre 2026 ?",
			"https://www.commission-des-sondages.fr/files/notices/2026/novembre/10362-pres-iv-toluna-harris-interactive-9-novembre.pdf#page=1",
			[][2]string{{"Commanditaire", "M6"}, {"Commanditaire", "RTL"}},
		},
		{
			"fin du terrain demandé sans confondre le début ou la diffusion",
			"Quel jour se termine le terrain de l’enquête Ifop pour Sud Radio publiée le 20 novembre 2026 ?",
			"https://www.commission-des-sondages.fr/files/notices/2026/novembre/10392-pres-iv-ifop-sud-radio-20-novembre.pdf#page=3",
			[][2]string{{"Fin du terrain", "2026-11-04"}},
		},
		{
			"effectifs de deux périmètres, lien vers la notice de méthodologie",
			"Dans le sondage cluster17-2026-11-11-lagarde, donne la base utile du scénario et l’effectif total de l’enquête.",
			clusterNovembreNotice + "#page=2",
			[][2]string{{"Effectif total interrogé", "1242"}, {"Effectif utile de ce scénario", "883"}},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			raw, empty, err := c.answer(answerArgs{Question: tc.question, ExpectedRevision: c.commit})
			if err != nil {
				t.Fatal(err)
			}
			reply := raw.(documentaryAnswer)
			if empty || reply.Intent != "sondage" || reply.State != "documente" || len(reply.Results) != 1 {
				t.Fatalf("enquête non résolue : %+v", reply)
			}
			item := reply.Results[0]
			if len(item.Facts) != len(tc.facts) {
				t.Fatalf("faits inattendus : %+v", item.Facts)
			}
			for i, want := range tc.facts {
				if got := item.Facts[i]; got.Label != want[0] || got.Value != want[1] || got.URLSource != tc.source || got.ValeurCitable == "" {
					t.Errorf("fait %d inattendu : %+v", i, got)
				}
			}
		})
	}
}

func TestPollAnswerKeepsDateRolesDistinct(t *testing.T) {
	var poll record
	if err := json.Unmarshal([]byte(`{
		"id": "exemple-2026-04-04",
		"institute": "Institut Exemple",
		"scenario": "Scénario de test",
		"published": "2026-04-04",
		"fieldworkStart": "2026-04-01",
		"fieldworkEnd": "2026-04-03",
		"noticeSource": "notice-exemple",
		"noticePage": 2
	}`), &poll); err != nil {
		t.Fatal(err)
	}
	const notice = "https://example.org/notice"
	c := &snapshot{
		catalog: catalog{Polls: []record{poll}},
		bySource: map[string]source{
			"notice-exemple": {ID: "notice-exemple", Title: "Notice de test", URL: notice},
		},
	}
	for _, tc := range []struct {
		name, question string
		dates          []string
	}{
		{
			"date comprise dans l’identifiant",
			"À quelles dates s’est déroulé le terrain du sondage exemple-2026-04-04 ?",
			[]string{"2026-04-01", "2026-04-03"},
		},
		{
			"date de terrain ajoutée au scénario",
			"Quelles sont les dates du terrain du sondage exemple-2026-04-04, en cours le 2026-04-02 ?",
			[]string{"2026-04-01", "2026-04-03"},
		},
		{
			"date ajoutée hors du terrain",
			"Quelles sont les dates du terrain du sondage exemple-2026-04-04, en cours le 4 avril 2026 ?",
			nil,
		},
		{
			"une date de terrain ne vaut pas date de publication",
			"Quelles dates de terrain pour les sondages de l’Institut Exemple publiés le 3 avril 2026 ?",
			nil,
		},
		{
			"publication au singulier",
			"Quelles dates de terrain pour le sondage de l’Institut Exemple publié le 4 avril 2026 ?",
			[]string{"2026-04-01", "2026-04-03"},
		},
		{
			"publication et terrain distincts",
			"Quelles dates pour le terrain des sondages de l’Institut Exemple diffusés le 4 avril 2026 dont le terrain comprend le 2 avril 2026 ?",
			[]string{"2026-04-01", "2026-04-03"},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			raw, empty, err := c.answer(answerArgs{Question: tc.question})
			if err != nil {
				t.Fatal(err)
			}
			reply := raw.(documentaryAnswer)
			if tc.dates == nil {
				if !empty || reply.Intent != "sondage" || reply.State != "sans-resultat" {
					t.Fatalf("filtre explicite perdu : %+v", reply)
				}
				return
			}
			if empty || reply.Intent != "sondage" || reply.State != "documente" || len(reply.Results) != 1 {
				t.Fatalf("scénario non résolu : %+v", reply)
			}
			scenario := reply.Results[0]
			if scenario.ID != "exemple-2026-04-04" || len(scenario.Facts) != len(tc.dates) {
				t.Fatalf("scénario incorrect : %+v", scenario)
			}
			for i, fact := range scenario.Facts {
				if fact.Value != tc.dates[i] || fact.URLSource != notice {
					t.Errorf("date %d sans référence correcte : %+v", i, fact)
				}
			}
		})
	}
}
