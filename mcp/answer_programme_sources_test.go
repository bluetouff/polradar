package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"reflect"
	"strconv"
	"testing"
	"time"
)

func TestPublishedProgrammeSourceFacts(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit || c.commit == "fd233c8106fcfc7db2cda33cfe6c7add308bb7d7" {
		t.Skip("édition antérieure aux faits qualitatifs structurés")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	throughTransports := func(t *testing.T, path, tool string, args any) any {
		t.Helper()
		rest := call(h, http.MethodGet, "/api/v1/"+path, "", nil)
		mcp := runTool(h, tool, args)
		var direct output
		var rpc struct {
			Result struct {
				IsError           bool
				StructuredContent output
			}
		}
		if rest.Code != http.StatusOK || mcp.Code != http.StatusOK ||
			json.Unmarshal(rest.Body.Bytes(), &direct) != nil || json.Unmarshal(mcp.Body.Bytes(), &rpc) != nil ||
			rpc.Result.IsError || direct.Commit != c.commit || !reflect.DeepEqual(direct, rpc.Result.StructuredContent) {
			t.Fatalf("parité de transport : REST %d %s, MCP %d %s", rest.Code, rest.Body, mcp.Code, mcp.Body)
		}
		return direct.Data
	}
	for _, tt := range []struct {
		id, candidate, query, question, value, source string
		oldVersion                                    int
	}{
		{
			"philippe-accorder-la-meme-aide-a-lachat-dune-voiture-electrique-neuve-ou-doccasion",
			"philippe", "voiture électrique occasion", "Édouard Philippe parle-t-il d’une aide au rabais pour les voitures électriques d’occasion ? Indique le niveau prévu face aux véhicules neufs.", "la même aide",
			"https://www.edouardphilippe.fr/programme/energie#:~:text=la%20m%C3%AAme%20aide%20pour%20l%E2%80%99achat%20d%E2%80%99une%20voiture%20%C3%A9lectrique%20d%E2%80%99occasion", 2,
		},
		{
			"lepen-preserver-carrieres-longues-plus-favorables",
			"lepen", "carrières longues favorable", "Marine Le Pen ferait-elle disparaître le dispositif des carrières longues ? Dans quelle situation subsisterait-il ?", "lorsqu’il est plus favorable",
			"https://www.marinelepen.com/actualites/marine-le-pen-presente-sa-reforme-pour-reparer-le-systeme-de-retraites#:~:text=lorsqu%E2%80%99il%20est%20plus%20favorable", 1,
		},
		{
			"lepen-rendre-adhesion-intercommunale-facultative",
			"lepen", "adhérer intercommunalité", "La lettre de Marine Le Pen aux maires supprime-t-elle les intercommunalités ? Quelle liberté figure dans le premier point ?", "adhésion facultative des communes",
			"https://marinelepen.com/materiel-de-campagne/01a21885-662a-79be-ade6-1a02188a90c7/telecharger#page=1", 1,
		},
	} {
		t.Run(tt.id, func(t *testing.T) {
			detail := throughTransports(t, "mesures/"+tt.id, "polradar_measure", measureArgs{ID: tt.id})
			expectComparisonFields(t, detail, map[string]any{
				"/sources/0/fait/valeurCitable": tt.value, "/sources/0/fait/urlSource": tt.source,
				"/sources/0/url": tt.source,
			})
			search := searchArgs{Query: tt.query, Candidate: tt.candidate, Mode: "preuves", Limit: 5}
			query := url.Values{"query": {search.Query}, "candidate": {search.Candidate}, "mode": {search.Mode}, "limit": {"5"}}
			results := throughTransports(t, "mesures?"+query.Encode(), "polradar_search", search)
			rows, _ := answerAt(results, "/resultats")
			found := false
			for _, row := range rows.([]any) {
				if id, _ := answerAt(row, "/id"); id == tt.id {
					expectComparisonFields(t, row, map[string]any{
						"/preuves/sources/0/fait/valeurCitable": tt.value,
						"/preuves/sources/0/fait/urlSource":     tt.source,
					})
					found = true
					break
				}
			}
			if !found {
				t.Fatal("fiche absente de la recherche avec passages sources")
			}
			answer := answerThroughTransports(t, h, "Que propose la fiche "+tt.id+" ?", c.commit)
			expectComparisonFields(t, answer.Data, map[string]any{
				"/resultats/0/id": tt.id, "/resultats/0/chiffres/0/valeurCitable": tt.value,
				"/resultats/0/chiffres/0/urlSource": tt.source,
			})
			related := answerThroughTransports(t, h, tt.question, c.commit)
			expectComparisonFields(t, related.Data, map[string]any{
				"/etat": "partiel", "/resultats/0/id": tt.id,
				"/resultats/0/chiffres/0/valeurCitable": tt.value,
				"/resultats/0/chiffres/0/urlSource":     tt.source,
			})
			old := throughTransports(t, "mesures/"+tt.id+"?version="+strconv.Itoa(tt.oldVersion),
				"polradar_measure", measureArgs{ID: tt.id, Version: tt.oldVersion})
			if _, found := answerAt(old, "/sources/0/fait"); found {
				t.Fatal("fait récent ajouté à une version précédente")
			}
		})
	}
	for _, question := range []string{
		"Combien d’euros coûterait l’aide à l’achat d’une voiture électrique d’occasion annoncée par Édouard Philippe ?",
		"Édouard Philippe proposait-il en 2022 la même aide aux voitures électriques d’occasion que pour le neuf ?",
		"Marine Le Pen proposait-elle en 2017 de supprimer les intercommunalités dans sa lettre aux maires ?",
		"Dans la lettre aux maires parue en janvier, Marine Le Pen prévoit-elle de supprimer les intercommunalités ?",
		"Dans sa lettre aux maires, Marine Le Pen prévoit-elle de supprimer les conseils municipaux des communes rurales ?",
	} {
		t.Run(question, func(t *testing.T) {
			people, topic := c.answerCandidates(normalize(question))
			if len(people) != 1 {
				t.Fatal("une candidature attendue")
			}
			result := newDocumentaryAnswer("proposition")
			c.answerProgrammePassage(&result, people[0], topic)
			if len(result.Results) != 0 {
				t.Fatal("passage présenté malgré un montant, une autre édition ou un sujet différent")
			}
		})
	}
}
