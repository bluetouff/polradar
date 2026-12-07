package main

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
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
