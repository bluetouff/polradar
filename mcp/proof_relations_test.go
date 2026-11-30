package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strconv"
	"testing"
	"time"
)

func TestProofRelationsReadLimit(t *testing.T) {
	const commit = "0123456789abcdef0123456789abcdef01234567"
	root := t.TempDir()
	dir := filepath.Join(root, "api")
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	file := collections["relations"].file
	path := filepath.Join(dir, file)
	body := []byte(`{"version":` + strconv.Itoa(dataMajor) + `,"sourceCommit":"` + commit + `","relations":[{"id":"lien-fiche","origin":{"id":"question","type":"question"},"target":{"id":"fiche-v1","type":"version"}}]}`)
	body = append(body, bytes.Repeat([]byte{' '}, relationsLimit-len(body))...)
	if err := os.WriteFile(path, body, 0600); err != nil {
		t.Fatal(err)
	}
	c := snapshot{root: root, commit: commit}
	graph, err := c.proofGraph(file)
	if err != nil || len(graph.byNode["fiche"]) != 1 {
		t.Fatalf("Relation illisible à la taille maximale : %v", err)
	}
	if err := os.WriteFile(path, append(body, ' '), 0600); err != nil {
		t.Fatal(err)
	}
	c = snapshot{root: root, commit: commit}
	if _, err := c.proofGraph(file); !errors.Is(err, invalidCorpus) {
		t.Fatalf("Le fichier trop volumineux doit rester indisponible : %v", err)
	}
}

func TestProofRelationsRejectInvalidGraph(t *testing.T) {
	const commit = "0123456789abcdef0123456789abcdef01234567"
	header := `{"version":` + strconv.Itoa(dataMajor) + `,"sourceCommit":"` + commit + `"`
	for _, tc := range []struct {
		name string
		body string
	}{
		{"wrong revision", `{"version":` + strconv.Itoa(dataMajor) + `,"sourceCommit":"other","relations":[]}`},
		{"missing relations", header + `}`},
		{"null relations", header + `,"relations":null}`},
		{"truncated relations", header + `,"relations":[`},
		{"duplicate relations", header + `,"relations":[],"relations":[]}`},
		{"trailing value", header + `,"relations":[]}true`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if graph, err := decodeProofGraph(json.NewDecoder(bytes.NewBufferString(tc.body)), commit); graph != nil || !errors.Is(err, invalidCorpus) {
				t.Fatalf("Document invalide accepté : %v", err)
			}
		})
	}
}

func TestProofRelationsNodeOrderAndAliases(t *testing.T) {
	const commit = "0123456789abcdef0123456789abcdef01234567"
	c := snapshot{commit: commit, root: t.TempDir()}
	def := collections["relations"]
	dir := filepath.Join(c.root, "api")
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	type edge struct {
		ID     string          `json:"id"`
		Origin documentaryNode `json:"origin"`
		Target documentaryNode `json:"target"`
	}
	var relations []edge
	for i := 0; i < publicationPageSize+1; i++ {
		relations = append(relations, edge{
			ID: "relation-" + strconv.Itoa(i), Origin: documentaryNode{ID: "fiche-v1", Type: "version"},
			Target: documentaryNode{ID: "fiche-v2", Type: "version"},
		})
	}
	relations = append(relations, edge{
		ID: "relation-question", Origin: documentaryNode{ID: "question", Type: "question"},
		Target: documentaryNode{ID: "fiche", Type: "mesure"},
	})
	body, err := json.Marshal(map[string]any{"version": dataMajor, "sourceCommit": commit, "relations": relations})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, def.file), body, 0600); err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct {
		query string
		total int
		last  []string
	}{
		{"", len(relations), []string{"relation-15", "relation-question"}},
		{"fiche", len(relations), []string{"relation-15", "relation-question"}},
		{"fiche-v1", len(relations) - 1, []string{"relation-15"}},
		{"fiche-v2", len(relations) - 1, []string{"relation-15"}},
		{"question", 1, []string{"relation-question"}},
		{"inconnue", 0, nil},
	} {
		offset := 0
		if test.total > publicationPageSize {
			offset = publicationPageSize
		}
		payload, empty, err := c.proofRelations(dataArgs{Collection: "relations", Query: test.query, Offset: offset}, def)
		if err != nil || empty != (test.total == 0) {
			t.Fatalf("Recherche de %q : vide=%v, erreur=%v", test.query, empty, err)
		}
		result := payload.(map[string]any)
		rows := result["publications"].([]record)
		ids := make([]string, 0, len(rows))
		for _, row := range rows {
			ids = append(ids, row.str("id"))
		}
		if rows == nil || result["total"] != test.total || !slices.Equal(ids, test.last) {
			t.Errorf("Dernière page de %q : total=%v, relations=%v", test.query, result["total"], ids)
		}
	}
}

func TestPublishedProofRelations(t *testing.T) {
	s := &store{root: publishedSite(t)}
	c, err := s.load()
	if err != nil {
		t.Fatal(err)
	}
	h := handler(s, openUsage(t.TempDir(), time.Now()))
	const path = "/api/v1/donnees/relations"
	const measure = "melenchon-education-2"
	if c.contract.major("relations") == 0 {
		args := dataArgs{Collection: "relations", Query: measure, ExpectedRevision: c.commit}
		if _, _, err := c.publicData(args); !errors.Is(err, invalidCorpus) {
			t.Fatalf("La collection absente doit produire une erreur de contrat: %v", err)
		}
		rest := call(h, http.MethodGet, path+"?query="+url.QueryEscape(measure), "", nil)
		if rest.Code != http.StatusServiceUnavailable {
			t.Fatalf("Statut de la collection absente: %d", rest.Code)
		}
		var rpc struct {
			Result struct{ IsError bool }
		}
		remote := runTool(h, "polradar_donnees", map[string]string{
			"collection": "relations", "query": measure, "expectedRevision": c.commit,
		})
		if json.Unmarshal(remote.Body.Bytes(), &rpc) != nil || !rpc.Result.IsError {
			t.Fatal("Le MCP doit signaler l’absence de la collection dans cette édition")
		}
		return
	}
	for _, query := range []string{measure, measure + "-v3"} {
		a := dataArgs{Collection: "relations", Query: query, ExpectedRevision: c.commit}
		value, empty, err := c.publicData(a)
		if err != nil || empty {
			t.Fatalf("Relations de %s indisponibles: %v", query, err)
		}
		rows := value.(map[string]any)["publications"].([]record)
		valid := false
		for _, row := range rows {
			if row.str("qualification") == "reponse" && row.str("versionCitee") == measure+"-v3" {
				valid = len(row["sources"]) > 2
			}
		}
		if !valid {
			t.Fatal("La réponse, sa version ou le passage manque")
		}
		rest := call(h, http.MethodGet, path+"?query="+url.QueryEscape(query), "", nil)
		var api output
		if rest.Code != http.StatusOK || json.Unmarshal(rest.Body.Bytes(), &api) != nil || api.Commit != c.commit {
			t.Fatalf("Réponse REST inexploitable: %d", rest.Code)
		}
		remote := runTool(h, "polradar_donnees", map[string]string{
			"collection": "relations", "query": query, "expectedRevision": c.commit,
		})
		var rpc struct {
			Result struct {
				IsError           bool
				StructuredContent output
			}
		}
		if json.Unmarshal(remote.Body.Bytes(), &rpc) != nil || rpc.Result.IsError ||
			!reflect.DeepEqual(rpc.Result.StructuredContent, api) {
			t.Fatal("Le dossier REST diffère du relevé MCP")
		}
	}
	if _, empty, err := c.publicData(dataArgs{Collection: "relations", Query: "question-sans-relation"}); err != nil || !empty {
		t.Fatalf("Le dossier absent doit rester vide: %v", err)
	}
}
