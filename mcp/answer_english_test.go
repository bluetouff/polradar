package main

import (
	"encoding/json"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestEnglishAliasesPreserveDocumentaryKeys(t *testing.T) {
	for question, want := range map[string]string{
		`Compare documents source-one and source-two on "public services"`: `compare les documents source-one et source-two sur "public services"`,
		`What changed as of April 1st, 2026?`:                              `qu’est-ce qui a changé au 1 avril 2026?`,
		`What changed as of 1 April 2026?`:                                 `qu’est-ce qui a changé au 1 avril 2026?`,
		`Dates of fieldwork on 2026-04-01`:                                 `Dates de fieldwork sur 2026-04-01`,
	} {
		if got := englishQuestion(question); got != want {
			t.Errorf("%q: %q, want %q", question, got, want)
		}
	}
}

func TestEnglishPresentationForDocumentaryConflict(t *testing.T) {
	for _, reason := range []string{"valeurs_documentaires_incompatibles", "passages_contradictoires"} {
		got := englishPresentation("source", "ambigu", reason)
		if !strings.Contains(got.Guidance, "Check both sources") {
			t.Errorf("the guidance for %s does not point to the source passages: %s", reason, got.Guidance)
		}
	}
}

func TestEnglishAnswerTransportsAndBatch(t *testing.T) {
	h := handler(&store{root: constrainedAnswerFixture(t)}, openUsage(t.TempDir(), time.Now()))
	args := answerArgs{Language: "en", Requests: []answerRequest{
		{ID: "version-citee", Question: "What is in mesure-exemple?", Constraints: &answerConstraints{Version: new(1)}},
		{ID: "sondage", Question: "Quel score dans le sondage Ifop ?", Language: "fr", Constraints: &answerConstraints{Type: "sondage", Year: "2025", Candidates: []string{"exemple"}}},
	}}
	raw, _ := json.Marshal(args)
	response := call(h, http.MethodPost, answerPath, string(raw), nil)
	rpc := runTool(h, answerTool, args)
	var rest output
	var tool struct {
		Result struct {
			IsError bool   `json:"isError"`
			Data    output `json:"structuredContent"`
		}
	}
	if response.Code != 200 || rpc.Code != 200 || json.Unmarshal(response.Body.Bytes(), &rest) != nil ||
		json.Unmarshal(rpc.Body.Bytes(), &tool) != nil || tool.Result.IsError || !reflect.DeepEqual(rest, tool.Result.Data) {
		t.Fatalf("REST and MCP differ: %s / %s", response.Body, rpc.Body)
	}
	for path, want := range map[string]string{
		"/presentation/language": "en", "/presentation/title": "Evidence dossier", "/volets/0/presentation/language": "en",
		"/resultats/0/versionId": "mesure-exemple-v1", "/resultats/0/titre": "Améliorer le service public",
		"/resultats/1/id": "test-sondage-1",
	} {
		if got, _ := answerAt(rest.Data, path); got != want {
			t.Errorf("%s: %v, want %v", path, got, want)
		}
	}
	if _, ok := answerAt(rest.Data, "/volets/1/presentation"); ok {
		t.Fatal("an explicitly French part returned English guidance")
	}
	if code := call(h, http.MethodPost, answerPath, `{"language":"es","question":"Pensions"}`, nil).Code; code != http.StatusBadRequest {
		t.Errorf("unknown language got %d", code)
	}
}

func TestPublishedEnglishDocumentaryQuestions(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct{ en, fr, intent string }{
		{"What is the legal retirement age under current law?", "Quel est l’âge légal de départ à la retraite selon le droit en vigueur ?", "juridique"},
		{"What is the latest OpinionWay poll?", "Quel est le dernier sondage OpinionWay ?", "sondage"},
		{"What does Gabriel Attal propose on pensions?", "Que propose Gabriel Attal sur les retraites ?", "proposition"},
		{"Compare Édouard Philippe and Gabriel Attal on pensions?", "Compare Édouard Philippe et Gabriel Attal sur les retraites ?", "comparaison"},
		{"Compare Gabriel Attal and David Lisnard on payroll CSG.", "Compare Gabriel Attal et David Lisnard sur la CSG des salaires.", "comparaison"},
		{"Compare documents lci-restos-debat-16-novembre and attal-programme-droit-au-brut.", "Compare les documents lci-restos-debat-16-novembre et attal-programme-droit-au-brut.", "source"},
	} {
		t.Run(test.intent, func(t *testing.T) {
			from, empty, err := c.answer(answerArgs{Question: test.fr})
			broad := strings.Contains(test.fr, "sur les retraites") && test.intent == "comparaison"
			if err != nil || (empty && c.commit != answerLegacyCommit && !broad) {
				t.Fatalf("French baseline unavailable: %v", err)
			}
			frEmpty := empty
			value, empty, err := c.answer(answerArgs{Question: test.en, Language: "en"})
			if err != nil || empty != frEmpty {
				t.Fatalf("English availability differs from French: %v", err)
			}
			fr, en := from.(documentaryAnswer), value.(documentaryAnswer)
			if (c.commit != answerLegacyCommit && en.Intent != test.intent) || fr.Intent != en.Intent || fr.State != en.State || en.Presentation == nil || en.Presentation.Language != "en" ||
				!reflect.DeepEqual(fr.Results, en.Results) || !reflect.DeepEqual(fr.Leads, en.Leads) {
				t.Fatalf("mismatched documentary evidence: %s (%s, %d) / %s (%s, %d)", fr.Intent, fr.State, len(fr.Results), en.Intent, en.State, len(en.Results))
			}
			if broad && c.commit != answerLegacyCommit && (!empty || en.State != "ambigu" || len(en.Links) < 2) {
				t.Fatal("an ambiguous comparison must present choices without claiming documentary evidence")
			}
		})
	}
	value, empty, err := c.answer(answerArgs{Question: "Who will win the presidential election?", Language: "en"})
	if err != nil || !empty || !strings.Contains(value.(documentaryAnswer).Presentation.Guidance, "do not support") {
		t.Fatalf("expected the same refusal to predict a winner: %v", err)
	}
	value, empty, err = c.answer(answerArgs{Question: "What is the latest OpinionWay poll?"})
	if err != nil || empty || value.(documentaryAnswer).Presentation == nil {
		t.Fatalf("common English question not recognised: %v", err)
	}
}
