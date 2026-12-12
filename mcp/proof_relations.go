package main

import (
	"encoding/json"
	"io"
	"path/filepath"
	"regexp"
	"slices"
)

var documentaryNodeID = regexp.MustCompile("^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*$")
var snapshotID = regexp.MustCompile("-v[1-9][0-9]*$")

// Match the deployment's per-file limit for the public relations export.
const relationsLimit = 12 << 20

type documentaryNode struct {
	ID   string `json:"id"`
	Type string `json:"type"`
}

type documentaryGraph struct {
	relations       []jsonSpan
	path            string
	byID            map[string]int
	byNode          map[string][]int
	byType          map[string][]int
	kinds           []string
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
	path := filepath.Join(c.root, "api", file)
	input, err := openJSONInput(path, relationsLimit)
	if err != nil {
		return nil, err
	}
	defer input.Close()
	bounded := &io.LimitedReader{R: input, N: relationsLimit + 1}
	graph, err := decodeProofGraph(json.NewDecoder(bounded), c.commit)
	if err != nil || bounded.N == 0 {
		return nil, invalidCorpus
	}
	graph.path = path
	c.proofs = graph
	return graph, nil
}

func decodeProofGraph(decoder *json.Decoder, commit string) (*documentaryGraph, error) {
	graph := &documentaryGraph{
		byID:   map[string]int{},
		byNode: map[string][]int{},
		byType: map[string][]int{},
	}
	var version int
	var revision string
	var relations bool
	err := decodeJSONObject(decoder, func(key string) error {
		switch key {
		case "version":
			return decoder.Decode(&version)
		case "sourceCommit":
			return decoder.Decode(&revision)
		case "relations":
			relations = true
			return graph.decodeRelations(decoder)
		default:
			return skipCorpusField(decoder)
		}
	})
	if err != nil || version != dataMajor || revision != commit || !relations {
		return nil, invalidCorpus
	}
	return graph, nil
}

func (graph *documentaryGraph) decodeRelations(decoder *json.Decoder) error {
	if token, err := decoder.Token(); err != nil || token != json.Delim('[') {
		return invalidCorpus
	}
	var raw json.RawMessage
	for decoder.More() {
		var relation struct {
			ID     string          `json:"id"`
			Type   string          `json:"type"`
			Origin documentaryNode `json:"origin"`
			Target documentaryNode `json:"target"`
		}
		span, err := decodeJSONSpan(decoder, &raw)
		if err != nil || json.Unmarshal(raw, &relation) != nil {
			return invalidCorpus
		}
		id, origin, target := relation.ID, relation.Origin, relation.Target
		if _, duplicate := graph.byID[id]; duplicate || id == "" || len(id) > collectionIDLimit("relations") ||
			origin.ID == "" || target.ID == "" {
			return invalidCorpus
		}
		i := len(graph.relations)
		graph.relations = append(graph.relations, span)
		graph.byID[id] = i
		graph.kinds = append(graph.kinds, relation.Type)
		if allowedRelationType(relation.Type) {
			graph.byType[relation.Type] = append(graph.byType[relation.Type], i)
		}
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

func allowedRelationType(value string) bool {
	switch value {
	case "comparaison-versions", "version-precedente", "question-proposition", "rapprochement-scrutin", "comparaison-droit", "poste-budgetaire":
		return true
	}
	return false
}

func (c *snapshot) proofRelations(a dataArgs, def collection) (any, bool, error) {
	if a.Periode != "" || len(a.Query) > maxSearchQueryLength ||
		(a.RelationType != "" && (!allowedRelationType(a.RelationType) || a.ID != "")) ||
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
			input, err := openJSONInput(graph.path, relationsLimit)
			if err != nil {
				return nil, false, err
			}
			defer input.Close()
			var relation record
			if graph.relations[i].read(input, &relation) != nil {
				return nil, false, invalidCorpus
			}
			return map[string]any{"collection": a.Collection, "publication": relation, "rubrique": base}, false, nil
		}
		return map[string]any{"collection": a.Collection, "publication": nil}, true, nil
	}
	total := len(graph.relations)
	var matches []int
	filtered := a.Query != "" || a.RelationType != ""
	switch {
	case a.RelationType != "" && a.Query != "":
		for _, index := range graph.byNode[a.Query] {
			if graph.kinds[index] == a.RelationType {
				matches = append(matches, index)
			}
		}
	case a.RelationType != "":
		matches = graph.byType[a.RelationType]
	case a.Query != "":
		matches = graph.byNode[a.Query]
	}
	if filtered {
		total = len(matches)
	}
	start := min(a.Offset, total)
	end := min(start+publicationPageSize, total)
	rows := make([]record, end-start)
	if len(rows) != 0 {
		input, err := openJSONInput(graph.path, relationsLimit)
		if err != nil {
			return nil, false, err
		}
		defer input.Close()
		for i := start; i < end; i++ {
			row := i
			if filtered {
				row = matches[i]
			}
			if err := graph.relations[row].read(input, &rows[i-start]); err != nil {
				return nil, false, err
			}
		}
	}
	return map[string]any{
		"collection": a.Collection, "total": total, "offset": start,
		"suivant":      nextPageOffset(start, end-start, total),
		"publications": rows, "rubrique": base,
	}, start == end, nil
}
