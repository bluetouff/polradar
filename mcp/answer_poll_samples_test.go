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

func TestPollRegistrationConclusionKeepsDenominator(t *testing.T) {
	c := &snapshot{}
	for _, tc := range []struct{ registered, want, basis string }{
		{"118", "Oui", "118 inscrits sur 118 personnes interrogées"},
		{"97", "Non", "97 inscrits sur 118 personnes interrogées"},
		{"119", "", ""}, {"null", "", ""}, {"-1", "", ""},
	} {
		item := answerItem{}
		row := record{"sampleSize": json.RawMessage("118"), "registeredSample": json.RawMessage(tc.registered)}
		ok := c.addAllRegistered(&item, row, "Vague de mars", "notice-test")
		if ok != (tc.want != "") || !ok && len(item.Facts) != 0 {
			t.Fatalf("inscrits %s : %+v", tc.registered, item.Facts)
		}
		if ok && (len(item.Facts) != 1 || item.Facts[0].Value != tc.want || item.Facts[0].Basis != tc.basis ||
			item.Facts[0].SourceID != "notice-test" || item.Facts[0].Period != "Vague de mars") {
			t.Fatalf("conclusion ou base incorrecte : %+v", item.Facts)
		}
	}
	for _, tc := range []struct {
		question               string
		total, registered, all bool
	}{
		{"Les participants étaient-ils tous inscrits sur les listes électorales ?", false, false, true},
		{"Quel est l’effectif total et combien d’inscrits sur les listes électorales ?", true, true, false},
		{"Étaient-elles inscrites sur les listes électorales et combien d’inscrits au total ?", false, true, true},
	} {
		topic := normalize(tc.question)
		total, registered := pollSampleFields(topic)
		if total != tc.total || registered != tc.registered || asksWhetherAllRegistered(topic) != tc.all {
			t.Fatal(tc.question)
		}
	}
}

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
		{
			"date de publication répétée en contrainte de terrain",
			"Quelles dates pour le terrain du sondage de l’Institut Exemple publié le 4 avril 2026 et dont le terrain comprend le 4 avril 2026 ?",
			nil,
		},
		{
			"date ISO répétée en contrainte de terrain",
			"Quelles dates pour le terrain du sondage de l’Institut Exemple publié le 2026-04-04 et dont le terrain comprend le 2026-04-04 ?",
			nil,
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

func TestPollTemporalClauses(t *testing.T) {
	for _, tc := range []struct {
		question, publication, start, end string
	}{
		{"terrain du 31 decembre 2025 au 2 janvier 2026 publie le 2 janvier 2026", "2026-01-02", "2025-12-31", "2026-01-02"},
		{"terrain du 29 janvier 2026 au 2 fevrier 2026 diffuse le 3 fevrier 2026", "2026-02-03", "2026-01-29", "2026-02-02"},
		{"terrain du 2026 04 01 au 2026 04 03 publie le 2026 04 04", "2026-04-04", "2026-04-01", "2026-04-03"},
	} {
		publication, remaining, valid := pollPublicationConstraint(tc.question)
		fieldwork, validFieldwork := requestedPollFieldwork(remaining)
		if !valid || !validFieldwork || publication != tc.publication || fieldwork.start != tc.start || fieldwork.end != tc.end {
			t.Errorf("clauses mal interprétées pour %q : %q, %+v", tc.question, publication, fieldwork)
		}
	}
	for _, text := range []string{
		"publie le 30 fevrier 2026", "publie le 2 janvier", "publie le 2 janvier 2026 puis diffuse le 3 janvier 2026",
		"date de publication du 2 janvier 2026 ou le 3 janvier 2026",
	} {
		if _, _, valid := pollPublicationConstraint(text); valid {
			t.Errorf("publication non résolue acceptée : %q", text)
		}
	}
}

func TestPresidentialSurveyListing(t *testing.T) {
	c, err := (&store{root: constrainedAnswerFixture(t)}).load()
	if err != nil {
		t.Fatal(err)
	}
	for _, question := range []string{
		"Quelles enquêtes de la présidentielle ont été publiées le 1er janvier 2026 ?",
		"Quelles enquêtes électorales ont été publiées le 2026-01-01 ?",
	} {
		value, empty, err := c.answer(answerArgs{Question: question})
		if err != nil || empty {
			t.Fatalf("enquête absente pour %q : %v, %+v", question, err, value)
		}
		reply := value.(documentaryAnswer)
		if reply.Intent != "sondage" || len(reply.Results) != 1 || *reply.Coverage.Total != 1 {
			t.Fatalf("résultat hors du grain enquête : %+v", reply)
		}
		item := reply.Results[0]
		if item.Status != "enquete" || item.Author != "Ifop" || item.Date != "2026-01-01" ||
			len(item.Sources) != 1 || item.Sources[0].ID != "apres" || len(item.Facts) != 0 {
			t.Fatalf("attribution, source ou fait de scénario incorrect : %+v", item)
		}
	}
	for _, question := range []string{
		"Quelles enquêtes judiciaires sur la présidentielle ont été publiées le 1er janvier 2026 ?",
		"Quelles enquêtes de la présidentielle menées par des journalistes ont été publiées le 1er janvier 2026 ?",
	} {
		value, _, err := c.answer(answerArgs{Question: question})
		if err != nil || value.(documentaryAnswer).Intent == "sondage" {
			t.Fatalf("enquête journalistique ou judiciaire assimilée à un sondage : %+v, %v", value, err)
		}
	}
}

func TestPublishedPollNoticeLabelKeepsFieldworkScope(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("notices absentes de l’édition de compatibilité")
	}
	const proof = "https://www.commission-des-sondages.fr/files/notices/2026/novembre/10392-pres-iv-ifop-sud-radio-20-novembre.pdf#page=3"
	for _, tc := range []struct {
		question string
		found    bool
	}{
		{"Quel jour se termine le terrain de l’enquête Ifop pour Sud Radio dont la notice porte sur les indices de popularité en novembre 2026 ?", true},
		{"Quelle est la dernière journée de collecte du sondage Ifop-Fiducial pour Sud Radio avec la notice intitulée Les indices de popularité, publiée en novembre 2026 ?", true},
		{"Quand s’achèvent les entretiens du sondage Ifop pour Sud Radio dont la notice mentionne les indices de popularité, publiée le 20 novembre 2026 ?", true},
		{"Quel jour se termine le terrain de l’enquête Ifop pour Sud Radio dont la notice porte sur les indices de popularité en novembre 2025 ?", false},
		{"Quel jour se termine le terrain de l’enquête Ifop pour Sud Radio dont la notice porte sur les indices de popularité, publiée le 4 novembre 2026 ?", false},
		{"Quel jour se termine le terrain de l’enquête Ifop pour Sud Radio dont la notice porte sur les indices de popularité, publiée en octobre 2026 ?", false},
		{"Quel jour se termine le terrain de l’enquête Ifop pour Radio Imaginaire dont la notice porte sur les indices de popularité en novembre 2026 ?", false},
		{"Quel jour se termine le terrain de l’enquête Ifop pour Le Figaro dont la notice porte sur les indices de popularité en novembre 2026 ?", false},
		{"Quel jour se termine le terrain de l’enquête Ipsos pour Sud Radio dont la notice porte sur les indices de popularité en novembre 2026 ?", false},
		{"Quel jour se termine le terrain de l’enquête Ifop pour Sud Radio dont la notice porte sur les indices de popularité du maire de Grenoble en novembre 2026 ?", false},
	} {
		t.Run(tc.question, func(t *testing.T) {
			raw, empty, err := c.answer(answerArgs{Question: tc.question, Format: "court", ExpectedRevision: c.commit})
			if err != nil {
				t.Fatal(err)
			}
			reply := raw.(documentaryAnswer)
			if !tc.found {
				if !empty || reply.State != "sans-resultat" || len(reply.Results) != 0 {
					t.Fatalf("filtre explicite perdu : %+v", reply)
				}
				return
			}
			if empty || reply.Intent != "sondage" || reply.State != "documente" || len(reply.Results) != 1 || len(reply.Results[0].Facts) != 1 {
				t.Fatalf("résultat de terrain non résolu : %+v", reply)
			}
			fact := reply.Results[0].Facts[0]
			if fact.Label != "Fin du terrain" || fact.Value != "2026-11-04" || fact.URLSource != proof || fact.ValeurCitable == "" {
				t.Fatalf("fait et preuve inattendus : %+v", fact)
			}
		})
	}
}

func TestPollLineupFiltersScoreAndExclusions(t *testing.T) {
	people := []candidate{
		{ID: "alba", Name: "Alice Alba"}, {ID: "brun", Name: "Benoît Brun"}, {ID: "colin", Name: "Claire Colin"},
	}
	filter, keep, ok := requestedPollLineup("Dans la liste élargie à gauche, hypothèse à trois candidats sans Alice Alba ni Brun, quel score pour Claire Colin ?", people)
	if !ok || !filter.expanded || filter.size != 3 || len(filter.excluded) != 2 || len(keep) != 1 || keep[0].ID != "colin" || people[0].ID != "alba" {
		t.Fatalf("filtre incohérent : %+v, %+v", filter, keep)
	}
	for i, tc := range []struct {
		ids  string
		want bool
	}{
		{`[{"id":"colin"},{"id":"dupont"},{"id":"roy"}]`, true},
		{`[{"id":"colin"},{"id":"brun"},{"id":"roy"}]`, false},
		{`[{"id":"colin"},{"id":"roy"}]`, false},
		{`[{"id":"petit"},{"id":"dupont"},{"id":"roy"}]`, false},
		{`[]`, false},
	} {
		row := record{"results": json.RawMessage(tc.ids), "scenario": json.RawMessage(`"Offre élargie"`)}
		if filter.matches(&snapshot{}, row, keep) != tc.want {
			t.Errorf("liste %d", i)
		}
		delete(row, "scenario")
		if filter.matches(&snapshot{}, row, keep) {
			t.Errorf("liste non qualifiée %d", i)
		}
	}
	for _, q := range []string{
		"Sans Alba, quel score pour Alice Alba et Brun ?",
		"Sans Durand, quel score pour Brun ?",
		"Avec ou sans Alba, combien pour Brun ?",
		"Liste de 3 candidats ou liste de 4 candidats ?",
		"Liste à un candidat",
	} {
		if _, _, ok := requestedPollLineup(q, people); ok {
			t.Errorf("filtre ambigu accepté : %s", q)
		}
	}
	if _, _, ok := requestedPollLineup("Sans Martin, quel score pour Colin ?", []candidate{{ID: "a", Name: "Alice Martin"}, {ID: "b", Name: "Bertrand Martin"}, people[2]}); ok {
		t.Error("homonyme")
	}
	if f, kept, ok := requestedPollLineup("Présitrack, quelle part sans intention exprimée ?", people); !ok || len(kept) != 3 || !f.track || f.matches(&snapshot{}, record{}, kept) {
		t.Error("la non-réponse ne doit pas exclure un candidat ni élargir le sondage")
	}
}
