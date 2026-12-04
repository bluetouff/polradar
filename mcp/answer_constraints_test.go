package main

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func constrainedAnswerFixture(t *testing.T) string {
	t.Helper()
	root := fixture(t)
	const data = `{
	  "meta":{"edition":"2026-01-02","corpusUpdated":"2026-01-02"},
	  "candidates":[
	    {"id":"exemple","name":"Camille Exemple","party":"Collectif de test","status":"Déclarée","statusSource":"avant"},
	    {"id":"autre","name":"Dominique Autre","party":"Autre formation","status":"Déclarée","statusSource":"apres"}
	  ],
	  "themes":[{"id":"travail","label":"Travail"}],
	  "searchThemes":[{"id":"services-publics","label":"Services publics"}],
	  "sources":[
	    {"id":"avant","title":"Document 2025","url":"https://example.org/programme","published":"2025-03-02","checked":"2026-01-02"},
	    {"id":"apres","title":"Document 2026","url":"https://example.org/actualise","published":"2026-01-01","checked":"2026-01-02"},
	    {"id":"annee","title":"Document sans date complète","url":"https://example.org/annee","publishedYear":"2025","checked":"2026-01-02"}
	  ],
	  "measures":[
	    {"id":"mesure-exemple","title":"Renforcer le service public","description":"Moyens du service public.","displayAuthor":"Collectif de test","candidate":"exemple","theme":"travail","secondaryThemes":["services-publics"],"scope":"parti","revision":2,"checked":"2026-01-02","sourceRefs":[{"sourceId":"avant","fragment":"section","locator":"Section publique"}],"metrics":[{"label":"Effectifs","value":12,"unit":"personnes","sourceId":"avant"}]},
	    {"id":"mesure-mixte","title":"Service public","description":"Deux sources pour le service public.","displayAuthor":"Collectif de test","candidate":"exemple","theme":"travail","secondaryThemes":["services-publics"],"scope":"parti","checked":"2026-01-02","sourceRefs":[{"sourceId":"avant"},{"sourceId":"apres"}]},
	    {"id":"mesure-date-partielle","title":"Service public et qualité","description":"Orientation générale.","displayAuthor":"Collectif de test","candidate":"exemple","theme":"travail","secondaryThemes":["services-publics"],"scope":"parti","checked":"2026-01-02","sourceRefs":[{"sourceId":"annee"}]},
	    {"id":"mesure-autre","title":"Service public","description":"Dossier d’une autre candidature.","displayAuthor":"Collectif de test","candidate":"autre","theme":"travail","secondaryThemes":["services-publics"],"scope":"parti","checked":"2026-01-02","sourceRefs":[{"sourceId":"avant"}]},
	    {"id":"mesure-archive","title":"Soutenir le service public","description":"Déclaration archivée.","displayAuthor":"Collectif de test","candidate":"exemple","theme":"travail","secondaryThemes":["services-publics"],"scope":"archive","checked":"2026-01-02","sourceRefs":[{"sourceId":"avant"}]}
	  ],
	  "versions":[
	    {"id":"mesure-exemple-v1","measureId":"mesure-exemple","number":1,"displayAuthor":"Camille Exemple","snapshot":{"title":"Améliorer le service public","description":"Premier texte.","scope":"orientation","checked":"2026-01-02","sourceRefs":[{"sourceId":"avant"}]}},
	    {"id":"mesure-exemple-v2","measureId":"mesure-exemple","number":2,"displayAuthor":"Collectif de test","snapshot":{"title":"Renforcer le service public","description":"Moyens du service public.","scope":"parti","checked":"2026-01-02","sourceRefs":[{"sourceId":"avant"}]}}
	  ],
	  "polls":[
	    {"id":"test-sondage-1","institute":"Ifop","scenario":"Un scénario","noticeSource":"avant","published":"2025-03-02","noticePage":13,"results":[{"id":"exemple","percentage":10},{"id":"autre","percentage":20}]},
	    {"id":"test-sondage-2","surveyId":"ifop-2025-12-30","institute":"Ifop","scenario":"Un autre scénario","noticeSource":"apres","published":"2026-01-01","fieldworkStart":"2025-12-30","fieldworkEnd":"2026-01-01","results":[{"id":"exemple","percentage":11}]},
	    {"id":"test-sondage-3","surveyId":"ifop-2025-12-30","institute":"Ifop","scenario":"Un second scénario de la même enquête","noticeSource":"apres","published":"2026-01-01","fieldworkStart":"2025-12-30","fieldworkEnd":"2026-01-01","results":[{"id":"exemple","percentage":9}]}
	  ]
	}`
	if err := os.WriteFile(filepath.Join(root, "api/corpus.json"), []byte(data), 0644); err != nil {
		t.Fatal(err)
	}
	return root
}

func TestAnswerConstraintsTransport(t *testing.T) {
	h := handler(&store{root: constrainedAnswerFixture(t)}, openUsage(t.TempDir(), time.Now()))
	const question = "Que propose Camille Exemple pour le service public ?"
	args := answerArgs{Question: question, Constraints: &answerConstraints{
		Candidates: []string{"exemple"}, Party: "Collectif de test", Author: "collectif de test",
		Theme: "services-publics", Type: "mesure", Year: "2025", From: "2025-03-01", To: "2025-03-31",
		Scope: "parti", Archives: new(bool), Edition: "2026-01-02",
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
		t.Fatalf("parité des contraintes REST/MCP : %s / %s", response.Body, rpc.Body)
	}
	for path, want := range map[string]any{
		"/etat": "documente", "/couverture/total": float64(1), "/contraintes/archives": false,
		"/resultats/0/id": "mesure-exemple", "/resultats/0/versionId": "mesure-exemple-v2",
		"/resultats/0/chiffres/0/urlSource":  "https://example.org/programme#section",
		"/resultats/0/sources/0/publication": "2025-03-02",
	} {
		if got, _ := answerAt(rest.Data, path); got != want {
			t.Errorf("%s = %v, attendu %v", path, got, want)
		}
	}
	if _, found := answerAt(rest.Data, "/resultats/1"); found {
		t.Fatal("fiche hors périmètre")
	}
}

func TestAnswerConstraintLimitsAndContradictions(t *testing.T) {
	c, err := (&store{root: constrainedAnswerFixture(t)}).load()
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name, question string
		f              answerConstraints
		state, reason  string
	}{
		{"candidat", "Que propose Camille Exemple pour le service public ?", answerConstraints{Candidates: []string{"autre"}}, "ambigu", "contraintes_contradictoires"},
		{"date explicite", "Que propose Camille Exemple dans le document publié en 2025 ?", answerConstraints{Year: "2026"}, "ambigu", "contraintes_contradictoires"},
		{"année hors période", "Quelles propositions pour le service public ?", answerConstraints{Year: "2025", From: "2026-01-01"}, "ambigu", "contraintes_contradictoires"},
		{"version", "Que contient la version 1 de mesure-exemple ?", answerConstraints{Version: new(2)}, "ambigu", "contraintes_contradictoires"},
		{"statut archive", "Quelles propositions pour le service public ?", answerConstraints{Scope: "archive", Archives: new(bool)}, "ambigu", "contraintes_contradictoires"},
		{"type non pris en charge", "Que propose Camille Exemple pour le service public ?", answerConstraints{Type: "evenement"}, "partiel", "contrainte_non_applicable"},
		{"édition antérieure", "Que propose Camille Exemple pour le service public ?", answerConstraints{Edition: "2025-07-26"}, "partiel", "contrainte_non_applicable"},
		{"année sans preuve", "Que propose Camille Exemple sur le service public ?", answerConstraints{Year: "2024"}, "sans-resultat", "aucune_correspondance"},
		{"version sans fiche", "Que propose Camille Exemple pour le service public ?", answerConstraints{Version: new(1)}, "partiel", "contrainte_non_applicable"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			raw, empty, err := c.answer(answerArgs{Question: tc.question, Constraints: &tc.f})
			if err != nil {
				t.Fatal(err)
			}
			result := raw.(documentaryAnswer)
			if !empty || result.State != tc.state || result.Reason != tc.reason || result.Constraints == nil || len(result.Results) != 0 || result.Absence != nil {
				t.Fatalf("résultat hors périmètre ou motif incorrect : %+v", result)
			}
		})
	}
}

func TestAnswerConstraintsScopeVersionAndPolls(t *testing.T) {
	c, err := (&store{root: constrainedAnswerFixture(t)}).load()
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name, question string
		f              answerConstraints
		id, proof      string
	}{
		{"version antérieure", "Que contient mesure-exemple ?", answerConstraints{Version: new(1), Author: "Camille Exemple", Year: "2025"}, "mesure-exemple", "avant"},
		{"archives explicites", "Que contient mesure-archive ?", answerConstraints{Scope: "archive", Candidates: []string{"exemple"}}, "mesure-archive", "avant"},
		{"sondage", "Quel score dans le sondage Ifop ?", answerConstraints{Candidates: []string{"exemple"}, Type: "sondage", Year: "2025"}, "test-sondage-1", "avant"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			raw, empty, err := c.answer(answerArgs{Question: tc.question, Constraints: &tc.f})
			if err != nil {
				t.Fatal(err)
			}
			result := raw.(documentaryAnswer)
			if empty || len(result.Results) != 1 || result.Results[0].ID != tc.id || len(result.Results[0].Sources) == 0 || result.Results[0].Sources[0].ID != tc.proof {
				t.Fatalf("preuve attendue absente : %+v", result)
			}
			item := result.Results[0]
			if tc.f.Version != nil && (item.Version != "mesure-exemple-v1" || item.Summary != "Premier texte.") {
				t.Fatalf("version mêlée à l’édition courante : %+v", item)
			}
			if tc.f.Type == "sondage" && (len(item.Facts) != 1 || item.Facts[0].Label != "Camille Exemple" || item.Facts[0].ValeurCitable != "10 %") {
				t.Fatalf("scores hors périmètre : %+v", item.Facts)
			}
		})
	}
}

func TestAnswerConstraintsMultiplePeopleBeforeRanking(t *testing.T) {
	c, err := (&store{root: constrainedAnswerFixture(t)}).load()
	if err != nil {
		t.Fatal(err)
	}
	value, empty, err := c.answer(answerArgs{Question: "Quelles propositions pour le service public ?", Constraints: &answerConstraints{
		Candidates: []string{"autre", "exemple"}, Theme: "services-publics", From: "2025-03-01", To: "2025-03-31", Type: "mesure",
	}})
	if err != nil || empty {
		t.Fatalf("résultat absent : %v", err)
	}
	reply := value.(documentaryAnswer)
	seen := map[string]string{}
	for _, item := range reply.Results {
		seen[item.Person] = item.ID
	}
	if len(reply.Results) != 2 || !reflect.DeepEqual(seen, map[string]string{"exemple": "mesure-exemple", "autre": "mesure-autre"}) {
		t.Fatalf("filtre multi-candidatures ou pagination incorrecte : %+v", reply.Results)
	}
}

func TestAnswerConstraintsInvalid(t *testing.T) {
	h := handler(&store{root: constrainedAnswerFixture(t)}, openUsage(t.TempDir(), time.Now()))
	for _, constraints := range []string{
		`null`, `[]`, `{"unexpected":"2025"}`, `{"Year":"2025"}`, `{"year":"2025","year":"2026"}`, `{"year":null}`,
		`{"archives":"false"}`, `{"type":"inconnu"}`, `{"theme":"inconnu"}`, `{"year":""}`, `{"version":0}`, `{"from":"2026-02-30"}`,
		`{"from":"2026-03-01","to":"2025-12-01"}`, `{"candidates":["exemple","exemple"]}`, `{"candidates":["introuvable"]}`,
	} {
		raw := `{"question":"Que propose Camille Exemple ?","constraints":` + constraints + `}`
		reply := call(h, http.MethodPost, answerPath, raw, nil)
		if reply.Code != 400 || !strings.Contains(reply.Body.String(), "question_invalide") {
			t.Errorf("%s : %d %s", constraints, reply.Code, reply.Body)
		}
	}
	for _, constraints := range []any{nil, map[string]string{"unexpected": "2025"}, map[string]any{"archives": "false"}, map[string]any{"archives": nil}, map[string]any{"version": 0}} {
		reply := runTool(h, answerTool, map[string]any{"question": "Que propose Camille Exemple ?", "constraints": constraints})
		if reply.Code != 200 || (!strings.Contains(reply.Body.String(), `"isError":true`) && !strings.Contains(reply.Body.String(), `"error":`)) {
			t.Errorf("arguments MCP invalides acceptés : %v, %d %s", constraints, reply.Code, reply.Body)
		}
	}
}

func TestPassagesUsePublicCatalogueFacets(t *testing.T) {
	parent := retrievalItem{collection: "pages", item: answerItem{ID: "dossier-territoires", Status: "campagne"}, facets: &catalogueFacets{
		Type: "dossier", Candidates: []string{"alpha", "beta"}, Themes: []string{"climat", "logement"}, Year: "2022", Scope: "campagne", Author: "Parti cité",
	}}
	ix := retrievalIndex{items: []retrievalItem{parent, {collection: "passages", item: answerItem{ID: "dossier-territoires", Status: "campagne"}}, {collection: "passages", item: answerItem{ID: "dossier-territoires", Status: "archive"}}}, publicIDs: map[string]int{"dossier-territoires": 0}}
	allow := true
	constraints := answerConstraints{Candidates: []string{"beta"}, Theme: "logement", Type: "dossier", CatalogueYear: "2022", Author: "Parti cité"}
	if !ix.inScope(0, constraints) || !ix.inScope(1, constraints) || ix.inScope(2, constraints) {
		t.Fatal("périmètre du dossier et passages actifs/archivés")
	}
	constraints.Archives = &allow
	if !ix.inScope(2, constraints) {
		t.Fatal("passage archivé explicitement demandé")
	}
	constraints.CatalogueYear = "2025"
	if ix.inScope(1, constraints) {
		t.Fatal("année du catalogue ignorée")
	}
	constraints.CatalogueYear = "2022"
	constraints.Candidates = []string{"gamma"}
	if ix.inScope(1, constraints) {
		t.Fatal("attribution du dossier ignorée")
	}
}
