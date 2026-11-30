package main

import (
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"slices"
)

var documentaryNodeID = regexp.MustCompile("^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*$")
var snapshotID = regexp.MustCompile("-v[1-9][0-9]*$")

// Match the deployment's per-file limit for the public relations export.
const relationsLimit = 10 << 20

type documentaryNode struct {
	ID   string `json:"id"`
	Type string `json:"type"`
}

type documentaryGraph struct {
	relations       []json.RawMessage
	byID            map[string]int
	byNode          map[string][]int
	lawPublications []int
}

func collectionIDLimit(name string) int {
	if name == "relations" {
		return 300
	}
	return 160
}

func (n documentaryNode) measureAlias() string {
	if n.Type == "version" {
		return snapshotID.ReplaceAllString(n.ID, "")
	}
	return ""
}

func (c *snapshot) proofGraph(file string) (*documentaryGraph, error) {
	c.extraMu.Lock()
	defer c.extraMu.Unlock()
	if c.proofs != nil {
		return c.proofs, nil
	}
	input, err := os.Open(filepath.Join(c.root, "api", file))
	if err != nil {
		return nil, invalidCorpus
	}
	defer input.Close()
	info, err := input.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() > relationsLimit {
		return nil, invalidCorpus
	}

	// Decode one edge at a time so an edition switch does not allocate a
	// full input buffer while the previous edition can still serve readers.
	bounded := &io.LimitedReader{R: input, N: relationsLimit + 1}
	graph, err := decodeProofGraph(json.NewDecoder(bounded), c.commit)
	if err != nil || bounded.N == 0 {
		return nil, invalidCorpus
	}
	c.proofs = graph
	return graph, nil
}

func decodeProofGraph(decoder *json.Decoder, commit string) (*documentaryGraph, error) {
	if token, err := decoder.Token(); err != nil || token != json.Delim('{') {
		return nil, invalidCorpus
	}
	graph := &documentaryGraph{
		byID:   map[string]int{},
		byNode: map[string][]int{},
	}
	var version int
	var revision string
	seen := map[string]bool{}
	for decoder.More() {
		token, err := decoder.Token()
		key, ok := token.(string)
		if err != nil || !ok || seen[key] {
			return nil, invalidCorpus
		}
		seen[key] = true
		switch key {
		case "version":
			err = decoder.Decode(&version)
		case "sourceCommit":
			err = decoder.Decode(&revision)
		case "relations":
			err = graph.decodeRelations(decoder)
		default:
			err = skipCorpusField(decoder)
		}
		if err != nil {
			return nil, invalidCorpus
		}
	}
	if token, err := decoder.Token(); err != nil || token != json.Delim('}') {
		return nil, invalidCorpus
	}
	if _, err := decoder.Token(); err != io.EOF || version != dataMajor || revision != commit || !seen["relations"] {
		return nil, invalidCorpus
	}
	return graph, nil
}

func (graph *documentaryGraph) decodeRelations(decoder *json.Decoder) error {
	if token, err := decoder.Token(); err != nil || token != json.Delim('[') {
		return invalidCorpus
	}
	for decoder.More() {
		var raw json.RawMessage
		var relation struct {
			ID     string          `json:"id"`
			Type   string          `json:"type"`
			Origin documentaryNode `json:"origin"`
			Target documentaryNode `json:"target"`
		}
		if decoder.Decode(&raw) != nil || json.Unmarshal(raw, &relation) != nil {
			return invalidCorpus
		}
		id, origin, target := relation.ID, relation.Origin, relation.Target
		if _, duplicate := graph.byID[id]; duplicate || id == "" || len(id) > collectionIDLimit("relations") ||
			origin.ID == "" || target.ID == "" {
			return invalidCorpus
		}
		i := len(graph.relations)
		graph.relations = append(graph.relations, raw)
		graph.byID[id] = i
		if target.Type == "droit-en-vigueur" && relation.Type == "comparaison-droit" {
			graph.lawPublications = append(graph.lawPublications, i)
		}
		nodes := [4]string{origin.ID, target.ID, origin.measureAlias(), target.measureAlias()}
		for position, node := range nodes {
			if node != "" && !slices.Contains(nodes[:position], node) {
				graph.byNode[node] = append(graph.byNode[node], i)
			}
		}
	}
	if token, err := decoder.Token(); err != nil || token != json.Delim(']') {
		return invalidCorpus
	}
	return nil
}

func (c *snapshot) proofRelations(a dataArgs, def collection) (any, bool, error) {
	if a.Periode != "" || len(a.Query) > maxSearchQueryLength ||
		(a.Query != "" && (a.ID != "" || !documentaryNodeID.MatchString(a.Query))) {
		return nil, false, errFilter
	}
	graph, err := c.proofGraph(def.file)
	if err != nil {
		return nil, false, err
	}
	base := site + "/api/" + def.file
	if a.ID != "" {
		if i, exists := graph.byID[a.ID]; exists {
			var relation record
			if json.Unmarshal(graph.relations[i], &relation) != nil {
				return nil, false, invalidCorpus
			}
			return map[string]any{"collection": a.Collection, "publication": relation, "rubrique": base}, false, nil
		}
		return map[string]any{"collection": a.Collection, "publication": nil}, true, nil
	}
	total := len(graph.relations)
	var matches []int
	if a.Query != "" {
		matches = graph.byNode[a.Query]
		total = len(matches)
	}
	start := min(a.Offset, total)
	end := min(start+publicationPageSize, total)
	rows := make([]record, end-start)
	for i := start; i < end; i++ {
		row := i
		if a.Query != "" {
			row = matches[i]
		}
		if json.Unmarshal(graph.relations[row], &rows[i-start]) != nil {
			return nil, false, invalidCorpus
		}
	}
	return map[string]any{
		"collection": a.Collection, "total": total, "offset": start,
		"suivant":      nextPageOffset(start, end-start, total),
		"publications": rows, "rubrique": base,
	}, start == end, nil
}
