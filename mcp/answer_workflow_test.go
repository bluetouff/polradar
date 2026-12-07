package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestStructuredAnswerWorkflow(t *testing.T) {
	h := handler(&store{root: constrainedAnswerFixture(t)}, openUsage(t.TempDir(), time.Now()))
	args := answerArgs{Requests: []answerRequest{
		{ID: "version-citee", Question: "Que contient mesure-exemple ?", Constraints: &answerConstraints{Version: new(1)}},
		{ID: "sondage", Question: "Quel score dans le sondage Ifop ?", Constraints: &answerConstraints{Type: "sondage", Year: "2025", Candidates: []string{"exemple"}}},
		{ID: "conflit", Question: "Que propose Camille Exemple pour le service public ?", Constraints: &answerConstraints{Candidates: []string{"autre"}}},
	}}
	raw, err := json.Marshal(args)
	if err != nil {
		t.Fatal(err)
	}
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
		t.Fatalf("REST et MCP divergent : %s / %s", response.Body, rpc.Body)
	}
	for path, want := range map[string]any{
		"/etat": "partiel", "/intention": "dossier", "/volets/0/id": "version-citee",
		"/volets/1/id": "sondage", "/volets/2/id": "conflit", "/volets/2/etat": "ambigu",
		"/resultats/0/versionId": "mesure-exemple-v1", "/resultats/1/id": "test-sondage-1",
	} {
		if got, _ := answerAt(rest.Data, path); got != want {
			t.Errorf("%s = %v, attendu %v", path, got, want)
		}
	}
}

func TestStructuredAnswerWorkflowBounds(t *testing.T) {
	c, err := (&store{root: constrainedAnswerFixture(t)}).load()
	if err != nil {
		t.Fatal(err)
	}
	requests := []answerRequest{{ID: "un", Question: "Que contient mesure-exemple ?"}, {ID: "deux", Question: "Que propose Camille Exemple pour le service public ?", Constraints: &answerConstraints{Candidates: []string{"autre"}}}}
	value, empty, err := c.answer(answerArgs{Requests: requests})
	if err != nil || empty {
		t.Fatalf("un volet invalide a annulé la réponse : %v", err)
	}
	result := value.(documentaryAnswer)
	if result.Parts[0].State != "documente" || result.Parts[1].Reason != "contraintes_contradictoires" {
		t.Fatalf("états de volets incorrects : %+v", result.Parts)
	}
	for _, a := range []answerArgs{
		{Requests: requests[:1]},
		{Requests: []answerRequest{requests[0], requests[0]}},
		{Question: "Question en double", Requests: requests},
		{Requests: requests, Constraints: &answerConstraints{Theme: "travail"}},
		{Requests: []answerRequest{requests[0], {ID: "invalide", Question: "Test", Constraints: &answerConstraints{Year: "invalide"}}}},
	} {
		if _, _, err := c.answer(a); !errors.Is(err, errFilter) {
			t.Errorf("paramètres incompatibles acceptés : %v", err)
		}
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, _, err := c.answerContext(ctx, answerArgs{Requests: requests}); !errors.Is(err, context.Canceled) {
		t.Errorf("annulation non propagée : %v", err)
	}
}

func TestDocumentaryCursor(t *testing.T) {
	c, err := (&store{root: constrainedAnswerFixture(t)}).load()
	if err != nil {
		t.Fatal(err)
	}
	a := answerArgs{Question: "service public", Mode: "recherche"}
	a.Cursor = c.encodeAnswerCursor(a, 3)
	if offset, err := c.answerCursorOffset(a); err != nil || offset != 3 {
		t.Fatalf("curseur impropre à la reprise : %d, %v", offset, err)
	}
	for _, mutate := range []func(*answerArgs){
		func(a *answerArgs) { a.Question += " ?" },
		func(a *answerArgs) { a.Constraints = &answerConstraints{Theme: "travail"} },
		func(a *answerArgs) { a.Format = "court" },
		func(a *answerArgs) { a.Cursor = a.Cursor[:20] + strings.Repeat("q", answerCursorLength-20) },
	} {
		changed := a
		mutate(&changed)
		if _, _, err := c.answer(changed); !errors.Is(err, errAnswerCursor) {
			t.Errorf("curseur incohérent accepté : %v", err)
		}
	}
	if _, _, err := (&snapshot{commit: strings.Repeat("2", 40)}).answer(a); !errors.Is(err, errAnswerCursor) {
		t.Errorf("curseur d’une autre révision accepté : %v", err)
	}

	h := handler(&store{root: c.root}, openUsage(t.TempDir(), time.Now()))
	a.Question += " ?"
	rejected := runTool(h, answerTool, a)
	var response struct {
		Result struct {
			IsError bool
			Meta    map[string]toolFailureMetadata `json:"_meta"`
		}
	}
	if rejected.Code != http.StatusOK || json.Unmarshal(rejected.Body.Bytes(), &response) != nil || !response.Result.IsError {
		t.Fatalf("Refus MCP du curseur non observable : %d %s", rejected.Code, rejected.Body.String())
	}
	failure := response.Result.Meta["polradar.fr/erreur"]
	if failure.Code != "curseur_invalide" || failure.Action != "reprendre_recherche" || failure.Revision != c.commit {
		t.Fatalf("Reprise du curseur sans changement d’édition mal indiquée : %+v", failure)
	}
	a.ExpectedRevision, a.Cursor = failure.Revision, "debut"
	restarted := runTool(h, answerTool, a)
	if restarted.Code != http.StatusOK || !strings.Contains(restarted.Body.String(), `"structuredContent":`) {
		t.Fatalf("Amorçage du curseur refusé : %d %s", restarted.Code, restarted.Body.String())
	}
}

func TestMeasureBatchMatchesIndividualReads(t *testing.T) {
	c, err := (&store{root: constrainedAnswerFixture(t)}).load()
	if err != nil {
		t.Fatal(err)
	}
	ids := []string{"mesure-autre", "mesure-absente", "mesure-exemple"}
	result, empty, err := c.detail(measureArgs{IDs: ids, ExpectedRevision: c.commit})
	if err != nil || empty {
		t.Fatalf("lecture groupée : %v", err)
	}
	rows := result.(map[string]any)["fiches"].([]measureBatchEntry)
	for i, id := range ids {
		individual, missing, err := c.detail(measureArgs{ID: id})
		if err != nil || rows[i].ID != id || !missing && !reflect.DeepEqual(rows[i].Fiche, individual) || missing && (rows[i].State != "sans-resultat" || rows[i].Fiche != nil) {
			t.Errorf("lecture différente au rang %d : %+v (%v)", i, rows[i], err)
		}
	}
	for _, a := range []measureArgs{{IDs: []string{}}, {IDs: ids, ID: ids[0]}, {IDs: []string{ids[0], ids[0]}}, {IDs: ids, Version: 1}} {
		if _, _, err := c.detail(a); !errors.Is(err, errFilter) {
			t.Errorf("lecture invalide acceptée : %v", err)
		}
	}
	h := handler(&store{root: constrainedAnswerFixture(t)}, openUsage(t.TempDir(), time.Now()))
	rpc := runTool(h, "polradar_measure", measureArgs{IDs: ids, ExpectedRevision: c.commit})
	if rpc.Code != 200 || strings.Contains(rpc.Body.String(), `"isError":true`) || !strings.Contains(rpc.Body.String(), `"fiches"`) {
		t.Fatalf("contrat MCP de lecture groupée : %s", rpc.Body)
	}
}
