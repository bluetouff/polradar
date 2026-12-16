//go:build agentbenchmark

package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"
)

// Run only fixed, public cases. The benchmark driver compares these typed calls
// to the same requests sent through TestAgentBenchmarkListener.
func taskCall[I any](args []byte, fn func(I) (any, bool, error)) (any, bool, error) {
	var a I
	if err := json.Unmarshal(args, &a); err != nil {
		return nil, false, err
	}
	return fn(a)
}

func taskEngine(c *snapshot, name string, args []byte) (any, bool, error) {
	switch name {
	case changesTool:
		return taskCall(args, c.watchChanges)
	case briefingTool:
		return taskCall(args, c.watchBriefing)
	case verifyTool:
		return taskCall(args, c.watchVerify)
	case "polradar_measure":
		return taskCall(args, c.detail)
	case "polradar_comparer":
		return taskCall(args, c.compare)
	case "polradar_votes":
		return taskCall(args, c.votes)
	case "polradar_donnees":
		return taskCall(args, c.publicData)
	case answerTool:
		return taskCall(args, c.answer)
	}
	if !slices.Contains(radarNames, name) {
		return nil, false, errors.New("outil absent du banc")
	}
	return taskCall(args, func(a radarArgs) (any, bool, error) { return c.explore(name, a) })
}

// The four made-up waves are isolated in the temporary fixture. They never
// enter a release directory, even temporarily.
func taskFixture(t *testing.T) *store {
	t.Helper()
	root := fixture(t)
	data := &store{root: root}
	c, e := data.load()
	if e != nil {
		t.Fatal(e)
	}
	b, e := os.ReadFile("../tests/fixtures/radar-lead.json")
	if e != nil {
		t.Fatal(e)
	}
	var oracle struct{ Rows map[string]json.RawMessage }
	if e = json.Unmarshal(b, &oracle); e != nil {
		t.Fatal(e)
	}
	rows := []json.RawMessage{}
	for _, id := range []string{"x1", "y1", "x2", "y2"} {
		rows = append(rows, oracle.Rows[id])
	}
	dir := filepath.Join(root, "api", "radar")
	if e = os.MkdirAll(dir, 0700); e != nil {
		t.Fatal(e)
	}
	for name, doc := range map[string]explorerFields{
		"explorer": {"people": []explorerFields{{"id": "a", "name": "A"}, {"id": "b", "name": "B"}, {"id": "c", "name": "C"}}, "rows": rows},
		"analyses": {"methods": rows, "readings": []int{1}, "strength": explorerFields{}, "questions": explorerFields{}, "edges": []int{}},
	} {
		doc["sourceCommit"] = c.commit
		doc["version"] = 1
		doc["methodVersion"] = "test"
		doc["asOf"] = "2026-12-12"
		raw, err := json.Marshal(doc)
		if err != nil {
			t.Fatal(err)
		}
		if err = os.WriteFile(filepath.Join(dir, name+".json"), raw, 0600); err != nil {
			t.Fatal(err)
		}
	}
	return data
}

func TestAgentTaskEngine(t *testing.T) {
	runAgentTaskEngine(t, "testdata/taches-mcp-v1.json")
}

func TestAgentTaskEngineV2(t *testing.T) {
	runAgentTaskEngine(t, "testdata/taches-mcp-v1.json", "testdata/taches-radar-v2.json")
}

func runAgentTaskEngine(t *testing.T, paths ...string) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit != os.Getenv("POLRADAR_TEST_COMMIT") || serviceCommit != c.commit {
		t.Fatal("Révisions du banc différentes")
	}
	synthetic := taskFixture(t)
	syn, err := synthetic.load()
	if err != nil {
		t.Fatal(err)
	}
	h := protocol(synthetic, openUsage(t.TempDir(), time.Now()))
	type taskSpec struct {
		Questions []struct {
			ID          string
			Synthetique bool
			Appels      []struct {
				Outil     string
				Arguments map[string]any
			}
		}
	}
	var spec taskSpec
	for _, path := range paths {
		raw, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		var extension taskSpec
		if err = json.Unmarshal(raw, &extension); err != nil {
			t.Fatal(err)
		}
		spec.Questions = append(spec.Questions, extension.Questions...)
	}
	for _, q := range spec.Questions {
		source := c
		if q.Synthetique {
			source = syn
		}
		var previous explorerFields
		for i, op := range q.Appels {
			if op.Arguments["expectedRevision"] == "$revision" {
				op.Arguments["expectedRevision"] = source.commit
			}
			if op.Arguments["repere"] == "$repere" {
				summary, ok := previous["resume"].(explorerFields)
				if !ok || summary["repere"] == nil {
					t.Fatalf("%s : repère absent", q.ID)
				}
				op.Arguments["repere"] = summary["repere"]
			}
			if op.Arguments["offset"] == "$suivant" {
				next, found := previous["suivant"]
				if !found || next == nil {
					t.Fatalf("%s : suite absente", q.ID)
				}
				op.Arguments["offset"] = next
			}
			args, e := json.Marshal(op.Arguments)
			if e != nil {
				t.Fatal(e)
			}
			for _, phase := range []string{"premier", "chaud"} {
				start := time.Now()
				value, empty, err := taskEngine(source, op.Outil, args)
				elapsed := time.Since(start)
				row := map[string]any{"id": q.ID, "rang": i, "phase": phase, "ns": elapsed.Nanoseconds(), "erreur": ""}
				if err != nil {
					switch {
					case errors.Is(err, errRevision):
						row["erreur"] = "revision_changee"
					case errors.Is(err, errFilter):
						row["erreur"] = "parametre_invalide"
					default:
						t.Fatalf("%s erreur moteur non classée : %v", q.ID, err)
					}
				} else {
					row["enveloppe"] = source.envelope(value, empty)
					previous, _ = value.(explorerFields)
				}
				if q.Synthetique {
					start = time.Now()
					r := runTool(h, op.Outil, op.Arguments)
					row["nsProtocole"] = time.Since(start).Nanoseconds()
					if r.Code != 200 {
						t.Fatal("échec du transport synthétique")
					}
					row["protocole"] = r.Body.String()
				}
				line, e := json.Marshal(row)
				if e != nil {
					t.Fatal(e)
				}
				fmt.Println("TASK", string(line))
			}
		}
	}
}
