package main

import (
	"encoding/json"
	"reflect"
	"slices"
	"testing"
)

func TestCompactDocumentaryAnswerKeepsCitationsAndVersion(t *testing.T) {
	first := answerSource{ID: "principal", URL: "https://example.org/programme.pdf#page=8", Passage: "Page 8", Document: "Programme"}
	factSource := answerSource{ID: "montant", URL: "https://example.org/programme.pdf#page=22", Passage: "Page 22, tableau de financement", Document: "Programme"}
	context := answerSource{ID: "annexe", URL: "https://example.org/budget.pdf#page=17", Passage: "Page 17, tableau des coûts et discussion", Document: "Chiffrage détaillé", Publication: "2026-03-19", Consultation: "2026-04-04"}
	item := newAnswerItem("proposition", "Une proposition", measureURL("proposition", 2))
	item.Version = "proposition-v2"
	item.Summary = "Sous condition de financement annuel, selon le périmètre défini."
	item.Sources = []answerSource{first, first, context, factSource}
	item.Facts = []answerFact{{
		SourceID: factSource.ID, URLSource: factSource.URL,
		Label: "Coût brut", Value: "760", Unit: "M€", Period: "2027", Condition: "périmètre du programme",
	}}
	answer := newDocumentaryAnswer("financement")
	answer.State, answer.Reason = "partiel", "cout_net_inconnu"
	answer.Results = []answerItem{item}
	answer.citeAbsence("document", "Coût net indisponible.", first.URL)
	before, err := json.Marshal(answer)
	if err != nil {
		t.Fatal(err)
	}
	compact := compactDocumentaryAnswer(answer)
	got := compact.Results[0]
	if got.Summary != item.Summary || got.Status != item.Status || got.URL != item.URL || got.Version != item.Version ||
		!slices.Equal(got.Facts, item.Facts) || !slices.Equal(got.Sources, []answerSource{first, factSource}) ||
		answerFactURL(got.Facts[0], got.Sources) != factSource.URL || !reflect.DeepEqual(answer.Absence, compact.Absence) ||
		!reflect.DeepEqual(answer.Coverage, compact.Coverage) || compact.State != answer.State || compact.Reason != answer.Reason {
		t.Fatalf("preuve ou condition perdue : %+v", compact)
	}
	if !slices.ContainsFunc(compact.Links, func(link answerLink) bool { return link.URL == item.URL }) {
		t.Fatal("le dossier complet doit rester accessible à sa version exacte")
	}
	after, err := json.Marshal(answer)
	if err != nil || string(after) != string(before) {
		t.Fatal("la réponse complète a été modifiée")
	}
	short, err := json.Marshal(compact)
	if err != nil || len(short) >= len(before) {
		t.Fatalf("le rendu court doit être plus petit : %d → %d", len(before), len(short))
	}
}

func TestCompactDocumentaryAnswerKeepsPassagesWithoutVersion(t *testing.T) {
	answer := newDocumentaryAnswer("source")
	item := newAnswerItem("debat", "Un débat", site+"/debats/parcours/")
	item.Sources = []answerSource{
		{ID: "debat", URL: "https://example.org/video#t=15", Passage: "0:15", Document: "Discussion"},
		{ID: "debat", URL: "https://example.org/video#t=240", Passage: "4:00", Document: "Discussion"},
	}
	item.Facts = []answerFact{{SourceID: "debat", URLSource: item.Sources[0].URL, Value: "Une date"}}
	answer.Results = []answerItem{item}
	compact := compactDocumentaryAnswer(answer)
	if !slices.Equal(compact.Results[0].Sources, item.Sources) {
		t.Fatal("les passages distincts du débat doivent rester accessibles")
	}
}
