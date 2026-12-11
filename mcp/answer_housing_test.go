package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func TestPublishedHousingScopes(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition de compatibilité antérieure aux périmètres relus du logement")
	}
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	const replay = "https://www.youtube.com/watch?v=IbGpIqlMfh0&t=530s"
	const philippe = "philippe-construire-quatre-millions-de-logements-en-dix-ans-v2"
	const roussel = "roussel-campagne-produire-200000-logements-sociaux-par-an-v2"
	comp := runTool(h, "polradar_comparer", compareArgs{Question: "logement-offre-bati", Candidates: []string{"roussel", "philippe"}})
	for _, value := range []string{philippe, roussel} {
		if !strings.Contains(comp.Body.String(), value) {
			t.Fatalf("version absente du comparateur : %s", value)
		}
	}
	for _, id := range []string{strings.TrimSuffix(philippe, "-v2"), strings.TrimSuffix(roussel, "-v2")} {
		history := runTool(h, "polradar_measure", measureArgs{ID: id, Version: 1, ExpectedRevision: c.commit})
		var envelope struct {
			Result struct {
				IsError           bool
				StructuredContent output
			}
		}
		if json.Unmarshal(history.Body.Bytes(), &envelope) != nil || envelope.Result.IsError ||
			envelope.Result.StructuredContent.Commit != c.commit {
			t.Fatal("ancienne version inaccessible", id)
		}
		v, ok := answerAt(envelope.Result.StructuredContent.Data, "/versionDemandee")
		if !ok || v != id+"-v1" {
			t.Fatalf("version historique de %s : %v", id, v)
		}
	}
	for _, tc := range []struct {
		question   string
		comparison bool
	}{
		{"Fabien Roussel et Édouard Philippe promettent-ils tous deux de construire 400 000 logements neufs par an ? Compare les périmètres et cite les sources.", true},
		{"Compare les objectifs de Fabien Roussel et Édouard Philippe sur la production de logements annoncés au congrès de la FNAIM du 8 décembre 2026.", true},
		{"Quel est le périmètre des quatre millions de logements proposés par Édouard Philippe au congrès de la FNAIM ?", false},
		{"Compare les engagements de Philippe et de Roussel concernant la construction de logements à la FNAIM.", true},
		{"Que comprennent les 4 millions de logements de Philippe ?", false},
	} {
		t.Run(tc.question, func(t *testing.T) {
			response := answerThroughTransports(t, h, tc.question, c.commit)
			raw, _ := json.Marshal(response.Data)
			var result documentaryAnswer
			if json.Unmarshal(raw, &result) != nil || result.State != "documente" {
				t.Fatalf("réponse : %s", raw)
			}
			want := 1
			if tc.comparison {
				want = 2
				if result.Intent != "comparaison" || !strings.Contains(string(raw), "moyenne calculée") {
					t.Fatalf("comparaison : %s", raw)
				}
			}
			if len(result.Results) != want {
				t.Fatalf("résultats : %s", raw)
			}
			for _, item := range result.Results {
				if item.Relation == nil || item.Relation.Status != "version-courante" {
					t.Fatalf("relation : %+v", item)
				}
				found := false
				for _, src := range item.Sources {
					if src.Passage != "" && (item.Version == philippe && src.URL == replay || item.Version == roussel && src.ID == "roussel-campagne-fiche-logement-20261209") {
						found = true
					}
				}
				if !found {
					t.Fatalf("preuve : %+v", item)
				}
			}
		})
	}
}

func TestHousingScopePreservesOtherQuestions(t *testing.T) {
	for _, q := range []string{
		"Quel objectif de 400 000 logements Roussel a-t-il annoncé au grand oral de la FFB ?",
		"Quel est le coût de 4 millions d’euros pour la rénovation des logements ?",
		"Quels objectifs pour les loyers au congrès de la FNAIM ?",
		"Quelle production de logements au congrès de la FNAIM du 8 décembre 2025 ?",
		"Quelle production de logements au congrès de la FNAIM le 2025-12-08 ?",
		"Quelle production de logements au congrès de la FNAIM le 2026-12-09 ?",
		"Compare les objectifs de production de logements à la FNAIM à condition que l’État reprenne les emprunts.",
	} {
		if housingSupplyScope(normalize(q), []candidate{{ID: "roussel"}, {ID: "philippe"}}) {
			t.Error(q)
		}
	}
}

func TestPublishedEnglishHousingScopes(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("edition predates the reviewed housing scopes")
	}
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	response := answerArgsThroughTransports(t, h, answerArgs{
		Question:         "Compare Fabien Roussel and Édouard Philippe on housing production at the FNAIM congress.",
		ExpectedRevision: c.commit,
		Language:         "en",
	})
	expectComparisonFields(t, response.Data, map[string]any{
		"/etat":                  "documente",
		"/presentation/language": "en",
	})
	raw, err := json.Marshal(response.Data)
	if err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{
		"/en/records/roussel-campagne-produire-200000-logements-sociaux-par-an/",
		"/en/records/philippe-construire-quatre-millions-de-logements-en-dix-ans/",
	} {
		if !strings.Contains(string(raw), path) {
			t.Errorf("missing reviewed source link %s", path)
		}
	}
}
