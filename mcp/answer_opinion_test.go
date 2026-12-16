package main

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
	"time"
)

func opinionFixture() *snapshot {
	return &snapshot{pollNotices: &pollNoticeCatalogue{studies: []opinionStudy{
		{
			ID: "notice-3333", Number: "11111", URL: site + "/sondages/enquetes/#notice-3333",
			Title: "Les déplacements nocturnes en train", Institute: "CSA", Commissioner: "Observatoire des déplacements",
			FieldworkStart: "2026-10-04", FieldworkEnd: "2026-10-08", Published: "2026-10-12",
			Population: "1 500 adultes résidant en France.", Method: "Questionnaire en ligne.",
			Tables: []opinionTable{
				{
					Title: "Aide publique aux trains de nuit", Page: 7,
					Question: "Êtes-vous favorable à une aide publique aux trains de nuit ?",
					Base:     "1 500 répondants adultes.", Note: "Question posée à tout l’échantillon.",
					SourceID: "notice-commission-11111-page-7", SourceURL: "https://example.org/resultats.pdf#page=7",
					QuestionURL: "https://example.org/notice.pdf#page=4", MethodURL: "https://example.org/notice.pdf#page=2",
					Results: []opinionResult{{"Favorables", json.Number("54.2")}, {"Opposés", json.Number("45.8")}},
				},
				{
					Title: "Réservation anticipée des trains de nuit", Page: 8,
					Question: "Réservez-vous votre billet de train de nuit au moins un mois à l’avance ?",
					Base:     "Parmi les 420 usagers interrogés.", SourceID: "notice-commission-11111-page-8",
					SourceURL: "https://example.org/resultats.pdf#page=8",
					Results:   []opinionResult{{"Oui", json.Number("63")}, {"Non", json.Number("37")}},
				},
			},
		},
	}}}
}

func TestOpinionStudyAnswerKeepsScopeAndPrimaryPages(t *testing.T) {
	c := opinionFixture()
	got, empty, err := c.answer(answerArgs{Question: "Dans l’enquête CSA publiée le 12 octobre 2026, quelle part soutient une aide publique aux trains de nuit ?"})
	if err != nil || empty {
		t.Fatalf("réponse d’enquête indisponible : %v", err)
	}
	answer := got.(documentaryAnswer)
	if len(answer.Results) != 1 || answer.Intent != "opinion" || answer.State != "documente" {
		t.Fatalf("réponse documentaire inattendue : %+v", answer)
	}
	item := answer.Results[0]
	fact := item.Facts[0]
	if fact.Value != "54.2" || fact.ValeurCitable != "54,2\u00a0%" || fact.URLSource != "https://example.org/resultats.pdf#page=7" ||
		fact.SourcePassage != "Page 7" || !strings.Contains(fact.Basis, "1 500") ||
		!strings.Contains(fact.Condition, "trains de nuit") || fact.Period != "2026-10-04 – 2026-10-08" {
		t.Fatalf("preuve mal qualifiée : %+v", fact)
	}
	if len(item.Sources) != 3 || item.Sources[1].URL != "https://example.org/notice.pdf#page=4" {
		t.Fatalf("question et résultats doivent garder chacun leur page : %+v", item.Sources)
	}
}

func TestOpinionStudyAbstainsForAnUndocumentedScope(t *testing.T) {
	c := opinionFixture()
	for _, question := range []string{
		"Dans la notice 11111, quelle proportion des femmes approuve l’aide aux trains de nuit ?",
		"Dans la notice 11111, quelle part de tous les Français réserve ses billets de train de nuit un mois à l’avance ?",
		"Quelle part soutient une aide publique aux trains de nuit dans l’enquête CSA publiée le 12 novembre 2026 ?",
		"Dans la notice 11111 à la page 40, combien sont favorables à l’aide publique aux trains de nuit ?",
		"Dans la notice 11111, quel est le taux de chômage régional ?",
	} {
		result, handled := c.answerOpinion(question)
		if !handled || result.State != "sans-resultat" || len(result.Results) != 0 || !result.specificScope {
			t.Fatalf("%q a reçu une réponse hors périmètre : %+v", question, result)
		}
	}
	for _, question := range []string{
		"Dans la notice 10415, quelles intentions de vote mesure le premier tour ?",
		"Quelles étaient les intentions de vote dans le sondage CSA du premier tour ?",
		"Quel est le prix d’un billet dans les trains de nuit ?",
	} {
		if result, handled := c.answerOpinion(question); handled {
			t.Fatalf("%q a été routé vers les études d’opinion : %+v", question, result)
		}
	}
}

func TestOpinionStudyNamedParaphrase(t *testing.T) {
	c := opinionFixture()
	study := &c.pollNotices.studies[0]
	study.Title = "Les Français et la fonction publique"
	study.Institute = "Elabe"
	study.Tables[0].Title = "Effectifs de la fonction publique dans la santé"
	study.Tables[0].Question = "Faut-il augmenter, maintenir ou diminuer le nombre de postes de fonctionnaires dans la santé ?"
	study.Tables[0].Results = []opinionResult{{"Augmenter les postes", json.Number("75")}}
	result, handled := c.answerOpinion("D’après l’étude Elabe, quelle proportion veut plus de fonctionnaires dans la santé ?")
	if !handled || len(result.Results) != 1 || result.Results[0].Facts[0].Value != "75" {
		t.Fatalf("le tableau est introuvable avec la paraphrase : %+v", result)
	}
	if result, handled := c.answerOpinion("D’après l’étude Elabe, quelle proportion veut décentraliser la santé ?"); handled {
		t.Fatalf("un mot commun suffit à identifier le tableau : %+v", result)
	}
}

func TestOpinionStudyNamedQuantitativeQuestion(t *testing.T) {
	c := opinionFixture()
	question := "Selon CSA du 12 octobre 2026, combien soutiennent une aide publique aux trains de nuit ?"
	got, empty, err := c.answer(answerArgs{Question: question})
	if err != nil || empty {
		t.Fatalf("le tableau d’opinion est introuvable : %v (%+v)", err, got)
	}
	result := got.(documentaryAnswer)
	if result.Intent != "opinion" || result.State != "documente" || len(result.Results) != 1 || len(result.Results[0].Facts) != 2 {
		t.Fatalf("le tableau d’opinion n’a pas été retrouvé : %+v", result)
	}
	fact := result.Results[0].Facts[0]
	if fact.Value != "54.2" || fact.URLSource != "https://example.org/resultats.pdf#page=7" {
		t.Fatalf("preuve inattendue : %+v", fact)
	}
	for _, query := range []string{
		"Combien soutiennent une aide publique aux trains de nuit ?",
		"Selon CSA, combien d’intentions de vote au premier tour ?",
		"Selon CSA, combien veulent décentraliser la santé ?",
		"Selon CSA, combien de sénateurs ont voté pour une aide publique aux trains de nuit au scrutin 361 ?",
	} {
		if _, handled := c.answerOpinion(query); handled {
			t.Errorf("routage d’opinion hors périmètre : %q", query)
		}
	}
}

func TestOpinionCampaignTopicsWithNamedInstitute(t *testing.T) {
	c := opinionFixture()
	study := &c.pollNotices.studies[0]
	study.Tables[0].Title = "Priorités pour le vote présidentiel"
	study.Tables[0].Question = "Quels sujets comptent pour votre vote ?"
	study.Tables[1].Title = "Thèmes abordés dans la campagne"
	study.Tables[1].Question = "De quels thèmes les candidats parlent-ils dans la campagne ?"
	for i, question := range []string{
		"Selon CSA, quelles priorités pour le vote présidentiel ?",
		"Selon CSA, quels thèmes les candidats abordent-ils dans la campagne ?",
	} {
		got, handled := c.answerOpinion(question)
		if !handled || len(got.Results) != 1 || got.Results[0].Facts[0].URLSource != study.Tables[i].SourceURL {
			t.Errorf("%s : mauvais tableau (%s)", question, got.State)
		}
	}
	for _, question := range []string{
		"Quels thèmes les candidats abordent-ils dans la campagne ?",
		"Selon CSA, quelles intentions de vote au premier tour pour les candidats de la campagne ?",
		"Selon CSA, les députés ont-ils adopté les priorités pour le vote présidentiel au scrutin 361 ?",
	} {
		if _, handled := c.answerOpinion(question); handled {
			t.Errorf("hors périmètre : %s", question)
		}
	}
}

func TestPublishedOpinionBudgetWithoutSurveyCue(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.Meta.Updated < "2026-12-11" {
		t.Skip("édition antérieure au volet budget PrésiTrack")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	const sourceURL = "https://www.commission-des-sondages.fr/files/notices/2026/decembre/10424-pres-presitrack-vague-5-opinionway-10-decembre.pdf#page=23"
	for _, question := range []string{
		"Dans le PrésiTrack OpinionWay des 8 et 9 décembre 2026, combien préfèrent adopter le projet de budget malgré des mesures désapprouvées ?",
		"Dans le PrésiTrack OpinionWay du 10 décembre 2026, combien veulent que le projet de budget du gouvernement soit adopté ?",
		"D’après OpinionWay et son PrésiTrack publié le 10 décembre 2026, combien choisissent de rejeter le projet de budget du gouvernement ?",
	} {
		t.Run(question, func(t *testing.T) {
			out := answerThroughTransports(t, h, question, c.commit)
			payload, err := json.Marshal(out.Data)
			if err != nil {
				t.Fatal(err)
			}
			var answer documentaryAnswer
			if err := json.Unmarshal(payload, &answer); err != nil {
				t.Fatal(err)
			}
			if answer.Intent != "opinion" || answer.State != "documente" || len(answer.Results) != 1 {
				t.Fatalf("réponse d’opinion attendue, obtenu %+v", answer)
			}
			labels := map[string]string{
				"61": "Adopter malgré des mesures désapprouvées",
				"37": "Rejeter pour qu’il soit revu, même sans budget adopté",
				"2":  "Ne se prononce pas",
			}
			for _, fact := range answer.Results[0].Facts {
				if labels[fact.Value] != fact.Label || fact.ValeurCitable != fact.Value+"\u00a0%" ||
					fact.URLSource != sourceURL || fact.Basis != "Les 944 inscrits interrogés, colonne publiée après redressement." ||
					fact.Period != "2026-12-08 – 2026-12-09" || fact.SourcePassage != "Page 23" {
					t.Fatalf("fait inattendu : %+v", fact)
				}
				delete(labels, fact.Value)
			}
			if len(labels) != 0 {
				t.Errorf("faits manquants : %v", labels)
			}
		})
	}
	for _, test := range []struct {
		question, intent, state string
	}{
		{"Dans le PrésiTrack OpinionWay des 8 et 9 décembre 2026, quelles intentions de vote mesure le premier tour ?", "sondage", "documente"},
		{"Dans le PrésiTrack OpinionWay des 8 et 9 novembre 2026, combien préfèrent adopter le projet de budget malgré des mesures désapprouvées ?", "opinion", "sans-resultat"},
		{"Selon OpinionWay du 10 décembre 2026, parmi les moins de 18 ans, combien veulent adopter le projet de budget ?", "opinion", "sans-resultat"},
	} {
		t.Run(test.question, func(t *testing.T) {
			out := answerThroughTransports(t, h, test.question, c.commit)
			expectComparisonFields(t, out.Data, map[string]any{"/intention": test.intent, "/etat": test.state})
		})
	}
}

func TestOpinionStudyTieIndependentOfOrder(t *testing.T) {
	c := opinionFixture()
	second := c.pollNotices.studies[0]
	second.Number, second.ID, second.URL = "11112", "notice-4444", site+"/sondages/enquetes/#notice-4444"
	c.pollNotices.studies = append(c.pollNotices.studies, second)
	question := "Quel pourcentage de l’enquête CSA est favorable à une aide publique aux trains de nuit ?"
	a, aOK := c.answerOpinion(question)
	slices.Reverse(c.pollNotices.studies)
	b, bOK := c.answerOpinion(question)
	if !aOK || !bOK || a.State != "ambigu" || b.State != a.State ||
		len(a.Results) != 0 || len(b.Results) != 0 || len(a.Leads) != 2 || !slices.Equal(a.Leads, b.Leads) {
		t.Fatalf("l’ordre a déterminé la preuve ou les pistes : %+v / %+v", a, b)
	}
}

func TestOpinionAggregateRequiresPublishedNoteAndMatchingRows(t *testing.T) {
	table := opinionTable{
		Note:    "61 % déclarent les craindre beaucoup ou assez.",
		Results: []opinionResult{{"Beaucoup", json.Number("24")}, {"Assez", json.Number("37")}},
	}
	if got, ok := opinionAggregate(&table); !ok || got.Label != "Beaucoup ou assez" || got.Percentage != "61" {
		t.Fatalf("total publié non retrouvé : %+v", got)
	}
	for _, note := range []string{"", "60 % déclarent les craindre beaucoup ou assez.", "61 % pour l'ensemble des répondants."} {
		table.Note = note
		if got, ok := opinionAggregate(&table); ok {
			t.Fatalf("note %q : total non étayé : %+v", note, got)
		}
	}
	table.Note = "61 % déclarent les craindre beaucoup ou assez."
	table.Results = append(table.Results, opinionResult{"Assez", json.Number("37")})
	if got, ok := opinionAggregate(&table); ok {
		t.Fatalf("composante dupliquée : total non étayé : %+v", got)
	}
}

func TestPublishedOpinionHypertrucage(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition antérieure à l’enquête Odoxa")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	const sourceURL = "https://www.odoxa.fr/wp-content/uploads/2026/12/Barometre-securite-Odoxa-pour-Verisure-et-Le-Figaro.pdf#page=23"
	for _, question := range []string{
		"Quel pourcentage de Français craint d’être trompé par une vidéo truquée ou un deepfake pendant la campagne, selon le sondage Odoxa sur la sécurité quotidienne du 7 décembre ?",
		"Quelle proportion redoute beaucoup ou assez les hypertrucages pendant la présidentielle selon le baromètre Odoxa publié le 7 décembre 2026 ?",
		"Dans le sondage Odoxa du 7 décembre sur la sécurité du quotidien, quelle part des répondants redoute les vidéos truquées pendant la campagne ?",
		"D’après Odoxa, quel pourcentage craint les deepfakes ?",
	} {
		t.Run(question, func(t *testing.T) {
			out := answerThroughTransports(t, h, question, c.commit)
			expectComparisonFields(t, out.Data, map[string]any{
				"/etat":                                 "documente",
				"/resultats/0/titre":                    "Crainte des hypertrucages pendant la campagne présidentielle",
				"/resultats/0/date":                     "2026-12-07",
				"/resultats/0/chiffres/0/libelle":       "Beaucoup ou assez",
				"/resultats/0/chiffres/0/valeur":        "61",
				"/resultats/0/chiffres/0/valeurCitable": "61 %",
				"/resultats/0/chiffres/0/urlSource":     sourceURL,
				"/resultats/0/chiffres/0/base":          "Ensemble des 1 005 personnes interrogées.",
				"/resultats/0/chiffres/0/repereSource":  "Page 23",
				"/resultats/0/chiffres/1/valeur":        "24",
				"/resultats/0/chiffres/2/valeur":        "37",
			})
		})
	}
	for _, question := range []string{
		"Selon Odoxa le 7 décembre 2026, quel pourcentage des moins de 18 ans craint les deepfakes pendant la campagne présidentielle ?",
		"Pour le baromètre Odoxa publié le 8 décembre 2026, quelle part des répondants craint les deepfakes en campagne ?",
	} {
		t.Run(question, func(t *testing.T) {
			out := answerThroughTransports(t, h, question, c.commit)
			expectComparisonFields(t, out.Data, map[string]any{"/etat": "sans-resultat"})
			if result, ok := answerAt(out.Data, "/resultats/0"); ok {
				t.Fatalf("preuve hors périmètre : %+v", result)
			}
		})
	}
}
