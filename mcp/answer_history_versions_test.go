package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestAnswerHistoryVersionsKeepsEachVersionAndItsEvidence(t *testing.T) {
	c := historyTestSnapshot()
	const id = "teste-temps-travail"
	versions := c.history[id]
	versions[0].Recorded = nil
	for _, question := range []string{
		"Quelles différences entre les versions 1 et 3 de la fiche teste-temps-travail ?",
		"Compare la version 3 et la version 1 de la fiche « Réduire le temps de travail ».",
		"Compare v1 et v3 de la fiche teste-temps-travail.",
		"Compare teste-temps-travail-v3 et teste-temps-travail-v1.",
		"Compare la version 1 (teste-temps-travail-v1) à la version 3 (teste-temps-travail-v3).",
	} {
		out, empty, err := c.answer(answerArgs{Question: question, ExpectedRevision: c.commit})
		if err != nil || empty {
			t.Fatalf("%q : réponse vide %v, erreur %v", question, empty, err)
		}
		got := out.(documentaryAnswer)
		pair := got.HistoryVersions
		if got.State != "documente" || got.Intent != "historique" || got.HistoryAt != nil || pair == nil ||
			pair.ID != id || pair.Before.ID != id+"-v1" || pair.After.ID != id+"-v3" ||
			pair.Before.Observed != "2026-11-22" || pair.Before.Recorded != "" ||
			pair.After.Recorded != "2026-11-27T09:00:00+01:00" || pair.After.Kind != "programme" {
			t.Fatalf("%q : dates et versions %+v", question, got)
		}
		if index := slices.IndexFunc(pair.Changes, func(d answerHistoryAtChange) bool { return d.Field == "financement" }); index < 0 ||
			pair.Changes[index].Before != nil || pair.Changes[index].After == nil ||
			*pair.Changes[index].After != "Financement décrit dans le document." {
			t.Fatalf("Comparaison du financement : %+v", pair.Changes)
		}
		if len(got.Results) != 2 || got.Coverage.Total == nil || *got.Coverage.Total != 2 {
			t.Fatalf("Périmètre du résultat : %+v", got)
		}
		for i, want := range []struct{ slug, observation, publication, sourceURL string }{
			{"#version-1", "2026-11-22", "2026-11-20", "https://example.org/programme-a#page=3"},
			{"#version-3", "2026-11-27", "2026-11-26", "https://example.org/programme-b#page=5"},
		} {
			item := got.Results[i]
			if !strings.HasSuffix(item.URL, want.slug) || item.Date != want.observation || item.Kind != "observation" ||
				len(item.Sources) != 1 || item.Sources[0].Publication != want.publication || item.Sources[0].URL != want.sourceURL {
				t.Fatalf("Pièce et repère de la version : %+v", item)
			}
		}
		link, err := url.Parse(got.Coverage.URL)
		if err != nil || link.Path != "/historique/" || link.Fragment != "comparaison-historique" ||
			link.Query().Get("mesure") != id || link.Query().Get("avant") != "1" || link.Query().Get("apres") != "3" {
			t.Fatalf("Lien du comparateur : %q, %v", got.Coverage.URL, err)
		}
	}
}

func TestAnswerHistoryVersionsRejectsAmbiguousOrUnverifiedComparisons(t *testing.T) {
	c := historyTestSnapshot()
	const id = "teste-temps-travail"
	other := c.Measures[0]
	other.ID = "autre-temps-travail"
	c.byID[other.ID] = len(c.Measures)
	c.Measures = append(c.Measures, other)
	for _, tc := range []struct{ question, state, reason string }{
		{"Compare les versions 1, 2 et 3 de la fiche teste-temps-travail.", "ambigu", "versions_historique_a_preciser"},
		{"Compare les versions 1 et 1 de la fiche teste-temps-travail.", "ambigu", "versions_historique_a_preciser"},
		{"Compare teste-temps-travail-v1 et autre-temps-travail-v3.", "ambigu", "fiche_historique_a_preciser"},
		{"Compare les versions 1 et 8 de la fiche teste-temps-travail.", "sans-resultat", "version_historique_absente"},
		{"Compare les versions 1 et 3.", "ambigu", "fiche_historique_a_preciser"},
	} {
		got := callHistoryAt(t, c, tc.question, tc.state)
		if got.Reason != tc.reason || len(got.Results) != 0 || got.HistoryVersions != nil {
			t.Fatalf("%q : %+v", tc.question, got)
		}
	}
	const question = "Compare les versions 1 et 2 de la fiche teste-temps-travail."
	same := callHistoryAt(t, c, question, "documente")
	if pair := same.HistoryVersions; pair == nil || !pair.SharedSourceAddress || pair.Changes == nil || len(pair.Changes) != 0 ||
		pair.After.Kind != "correction" || !strings.Contains(same.Explanation, "adresse source est commune") {
		t.Fatalf("État inchangé ou adresse réutilisée : %+v", same)
	}
	versions := c.history[id]
	versions[1].Snapshot.SourceRefs = nil
	partial := callHistoryAt(t, c, question, "partiel")
	if partial.Reason != "source_version_historique_indisponible" || len(partial.Results) != 2 ||
		len(partial.Results[0].Sources) != 1 || len(partial.Results[1].Sources) != 0 {
		t.Fatalf("Les références de la première version ont été attribuées à la seconde : %+v", partial)
	}
}

func TestPublishedAnswerHistoryVersions(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	const id = "retailleau-institutions-assistant-ia-agents"
	if len(c.history[id]) < 2 {
		t.Skip("édition de compatibilité antérieure aux deux versions")
	}
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	args := map[string]string{
		"question":         "Compare " + id + "-v1 et " + id + "-v2.",
		"expectedRevision": c.commit,
	}
	mcp := runTool(h, answerTool, args)
	var rpc struct {
		Result struct {
			IsError           bool `json:"isError"`
			StructuredContent struct {
				Data documentaryAnswer `json:"donnees"`
			} `json:"structuredContent"`
		} `json:"result"`
	}
	if err := json.Unmarshal(mcp.Body.Bytes(), &rpc); err != nil || mcp.Code != http.StatusOK || rpc.Result.IsError {
		t.Fatalf("Comparaison MCP : statut %d, erreur %v, réponse %s", mcp.Code, err, mcp.Body)
	}
	got := rpc.Result.StructuredContent.Data
	if pair := got.HistoryVersions; pair == nil || !pair.SharedSourceAddress || pair.Before.ID != id+"-v1" || pair.After.ID != id+"-v2" ||
		got.State != "documente" || len(got.Results) != 2 || !strings.Contains(got.Results[1].Summary, "300 000") {
		t.Fatalf("Comparaison des deux versions publiées : %+v", got)
	}
	for _, item := range got.Results {
		if len(item.Sources) == 0 || item.Sources[0].ID != "retailleau-ia-services-publics" || item.Sources[0].Passage == "" {
			t.Fatalf("Repère de la version publiée manquant : %+v", item)
		}
	}
	body, err := json.Marshal(args)
	if err != nil {
		t.Fatal(err)
	}
	rest := call(h, http.MethodPost, answerPath, string(body), nil)
	var httpResult struct {
		Data documentaryAnswer `json:"donnees"`
	}
	if err := json.Unmarshal(rest.Body.Bytes(), &httpResult); err != nil || rest.Code != http.StatusOK ||
		!reflect.DeepEqual(httpResult.Data, got) {
		t.Fatalf("Contrat HTTP et MCP différents : statut %d, erreur %v, réponse %s", rest.Code, err, rest.Body)
	}
}
