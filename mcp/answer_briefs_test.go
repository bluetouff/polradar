package main

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"time"
)

func TestPublishedBriefAnswers(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition de compatibilité antérieure aux dates documentaires séparées")
	}
	const lilleQuestion = "La brève sur la réunion à Lille avec Selma Labib et Gaël Quirante a deux dates. Donne séparément celle de l’événement et celle de la publication sur Polradar."
	const lilleID = "veille-ff5018354e92a975326f"
	const eventSource = "ed-src-ff5018354e92a975326f"
	const eventURL = "https://npa-revolutionnaires.org/articles/reunion-publique-a-lille-avec-selma-labib-et-gael-quirante"
	publicationURL := site + "/breves/" + lilleID + "/"
	for _, tt := range []struct {
		name, question, state, id string
		facts                     []answerFact
	}{
		{
			"événement et publication", lilleQuestion,
			"documente", lilleID, []answerFact{
				{Label: "Date de l’événement", Value: "2026-12-11", SourceID: eventSource, ValeurCitable: "11 décembre 2026", URLSource: eventURL},
				{Label: "Date de publication sur Polradar", Value: "2026-11-24", SourceID: "polradar-breve:" + lilleID, ValeurCitable: "24 novembre 2026", URLSource: publicationURL},
			},
		},
		{
			"date originale", "Quelle est la date de la source de la brève sur la réunion publique à Lille de Selma Labib ?",
			"documente", lilleID, []answerFact{{Label: "Date de publication de la source", Value: "2026-11-23", SourceID: eventSource, ValeurCitable: "23 novembre 2026", URLSource: eventURL}},
		},
		{
			"publication sans date d’événement", "Quand a lieu le meeting de Jean-Luc Mélenchon à Montpellier dont parle la brève ?",
			"partiel", "veille-49663c5aac3a1205aed7", []answerFact{},
		},
		{
			"plusieurs réunions", "Quelle est la date de la brève sur le meeting de Selma Labib ?",
			"ambigu", "", nil,
		},
		{
			"lieu non documenté", "Quand est prévue la réunion publique de Selma Labib à Brest ?",
			"sans-resultat", "", nil,
		},
		{
			"date absente", "Quelle est la date de la brève sur la réunion de Selma Labib à Lille du 14 octobre 2025 ?",
			"sans-resultat", "", nil,
		},
		{
			"intervalle ambigu", "Quelle était la date de la réunion publique à Lille avant le 11 décembre 2026 ?",
			"ambigu", "", nil,
		},
	} {
		t.Run(tt.name, func(t *testing.T) {
			value, empty, err := c.answer(answerArgs{Question: tt.question, ExpectedRevision: c.commit})
			if err != nil {
				t.Fatal(err)
			}
			result := value.(documentaryAnswer)
			if result.Intent != "breve" || result.State != tt.state || (tt.id == "") != empty {
				t.Fatalf("réponse inattendue : %+v", result)
			}
			if tt.id == "" {
				return
			}
			if len(result.Results) != 1 {
				t.Fatalf("sélection : %d résultat(s)", len(result.Results))
			}
			item := result.Results[0]
			if item.ID != tt.id || item.Kind != "publication" || !reflect.DeepEqual(item.Facts, tt.facts) {
				t.Fatalf("résultat inattendu : %+v", item)
			}
			for _, fact := range item.Facts {
				found := false
				for _, source := range item.Sources {
					if source.ID != fact.SourceID {
						continue
					}
					wantURL := eventURL
					if fact.SourceID == "polradar-breve:"+lilleID {
						wantURL = publicationURL
					}
					if source.URL != wantURL {
						t.Fatalf("preuve incorrecte de %q : %+v", fact.Label, source)
					}
					found = true
				}
				if !found {
					t.Fatalf("preuve manquante pour %+v", fact)
				}
			}
		})
	}
	t.Run("question naturelle documentée dans l’agenda", func(t *testing.T) {
		h := handler(&store{root: c.root}, openUsage(t.TempDir(), time.Now()))
		result := answerThroughTransports(t, h, "Quand est prévue la réunion publique de Selma Labib à Lille ?", c.commit)
		expectComparisonFields(t, result.Data, map[string]any{
			"/etat":                             "documente",
			"/resultats/0/chiffres/0/valeur":    "2026-12-11",
			"/resultats/0/chiffres/0/urlSource": eventURL,
			"/resultats/0/chiffres/1/valeur":    "19:00",
			"/resultats/0/chiffres/1/urlSource": eventURL,
		})
	})
	t.Run("parité REST et MCP", func(t *testing.T) {
		h := handler(&store{root: c.root}, openUsage(t.TempDir(), time.Now()))
		evidence := answerThroughTransports(t, h, lilleQuestion, c.commit)
		expectComparisonFields(t, evidence.Data, map[string]any{
			"/etat":                          "documente",
			"/resultats/0/chiffres/0/valeur": "2026-12-11",
			"/resultats/0/chiffres/1/valeur": "2026-11-24",
			"/resultats/0/sources/0/url":     eventURL,
			"/resultats/0/sources/1/url":     publicationURL,
		})
	})
}

func TestBriefAnswerLegacyPublicationIsNotEvent(t *testing.T) {
	root := fixture(t)
	folder := filepath.Join(root, "api", "documentation")
	if err := os.Mkdir(folder, 0755); err != nil {
		t.Fatal(err)
	}
	// Older exports sometimes copied the original publication day into evenement.
	const raw = `{"items":[{"id":"reunion-test","title":"Réunion de test","date":"2026-01-02","evenement":"2026-01-01","sources":[{"id":"source"}],"page":"https://polradar.fr/breves/reunion-test/"}]}`
	if err := os.WriteFile(filepath.Join(folder, "breves.json"), []byte(raw), 0600); err != nil {
		t.Fatal(err)
	}
	c, err := (&store{root: root}).load()
	if err != nil {
		t.Fatal(err)
	}
	c.contract = &dataContract{Collections: map[string]int{"breves": dataMajor}}
	value, empty, err := c.answer(answerArgs{Question: "Pour la brève reunion-test, quelles sont les deux dates ?"})
	if err != nil || empty {
		t.Fatalf("réponse manquante : %v", err)
	}
	a := value.(documentaryAnswer)
	want := answerFact{Label: "Date de publication sur Polradar", Value: "2026-01-02", SourceID: "polradar-breve:reunion-test", ValeurCitable: "2 janvier 2026", URLSource: site + "/breves/reunion-test/"}
	if a.State != "partiel" || a.Reason != "date_non_etablie" || len(a.Results) != 1 ||
		!reflect.DeepEqual(a.Results[0].Facts, []answerFact{want}) {
		t.Fatalf("dates non justifiées dans cette édition : %+v", a)
	}
}
