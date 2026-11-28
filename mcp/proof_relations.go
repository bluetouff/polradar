package main

import (
	"encoding/json"
	"path/filepath"
	"regexp"
	"slices"
)

var documentaryNodeID = regexp.MustCompile("^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*$")
var snapshotID = regexp.MustCompile("-v[1-9][0-9]*$")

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
	var export struct {
		Version   int               `json:"version"`
		Commit    string            `json:"sourceCommit"`
		Relations []json.RawMessage `json:"relations"`
	}
	if readData(filepath.Join(c.root, "api", file), 8<<20, &export) != nil ||
		export.Version != dataMajor || export.Commit != c.commit || export.Relations == nil {
		return nil, invalidCorpus
	}
	graph := &documentaryGraph{
		relations: export.Relations,
		byID:      make(map[string]int, len(export.Relations)),
		byNode:    map[string][]int{},
	}
	for i, raw := range export.Relations {
		var relation record
		var origin, target documentaryNode
		if json.Unmarshal(raw, &relation) != nil {
			return nil, invalidCorpus
		}
		id := relation.str("id")
		if _, duplicate := graph.byID[id]; duplicate || id == "" || len(id) > collectionIDLimit("relations") ||
			json.Unmarshal(relation["origin"], &origin) != nil || origin.ID == "" ||
			json.Unmarshal(relation["target"], &target) != nil || target.ID == "" {
			return nil, invalidCorpus
		}
		graph.byID[id] = i
		if target.Type == "droit-en-vigueur" && relation.str("type") == "comparaison-droit" {
			graph.lawPublications = append(graph.lawPublications, i)
		}
		nodes := [4]string{origin.ID, target.ID, origin.measureAlias(), target.measureAlias()}
		for position, node := range nodes {
			if node != "" && !slices.Contains(nodes[:position], node) {
				graph.byNode[node] = append(graph.byNode[node], i)
			}
		}
	}
	c.proofs = graph
	return graph, nil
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
