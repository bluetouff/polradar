package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestLeadOracle(t *testing.T) {
	raw, e := os.ReadFile("../tests/fixtures/radar-lead.json")
	if e != nil {
		t.Fatal(e)
	}
	var spec struct {
		Rows  map[string]json.RawMessage
		Cases []struct {
			ID, AsOf, State, Refs string
			Days                  int
			Reverse               bool
			Rows                  []string
			Counts                [][]int
		}
	}
	if err := json.Unmarshal(raw, &spec); err != nil {
		t.Fatal(err)
	}
	for _, tc := range spec.Cases {
		t.Run(tc.ID, func(t *testing.T) {
			root := fixture(t)
			data := &store{root: root}
			c, err := data.load()
			if err != nil {
				t.Fatal(err)
			}
			dir := filepath.Join(root, "api", "radar")
			if err = os.MkdirAll(dir, 0700); err != nil {
				t.Fatal(err)
			}
			docs := []json.RawMessage{}
			for _, id := range tc.Rows {
				docs = append(docs, spec.Rows[id])
			}
			save := func(name string, v explorerFields) {
				v["version"] = 1
				v["methodVersion"] = "test"
				v["sourceCommit"] = c.commit
				v["asOf"] = "2026-12-12"
				b, err := json.Marshal(v)
				if err != nil {
					t.Fatal(err)
				}
				if err = os.WriteFile(filepath.Join(dir, name+".json"), b, 0600); err != nil {
					t.Fatal(err)
				}
			}
			persons := []explorerFields{}
			for _, id := range []string{"a", "b", "c", "d"} {
				persons = append(persons, explorerFields{"id": id, "name": id})
			}
			save("explorer", explorerFields{"people": persons, "rows": docs})
			save("analyses", explorerFields{"methods": docs, "readings": []int{1}, "strength": explorerFields{}, "questions": explorerFields{}, "edges": []int{}})
			a, b := "a", "b"
			if tc.Reverse {
				a, b = b, a
			}
			h := protocol(data, openUsage(t.TempDir(), time.Now()))
			args := map[string]any{"mode": "analyses", "vue": "alertes", "regle": "lead", "candidat": a, "adversaire": b, "date": tc.AsOf, "jours": tc.Days, "minimum": 2}
			reply := runTool(h, radarWatch, args)
			var msg struct {
				Result struct {
					IsError           bool
					StructuredContent output
				}
			}
			if reply.Code != 200 || json.Unmarshal(reply.Body.Bytes(), &msg) != nil || msg.Result.IsError || msg.Result.StructuredContent.Data == nil {
				t.Fatalf("transport %.480s", reply.Body.String())
			}
			result := msg.Result.StructuredContent.Data.(map[string]any)
			summary := result["resume"].(map[string]any)
			v := summary["actuel"].(map[string]any)
			if v["etat"] != tc.State || v["arret"] != tc.AsOf || v["methode"] != "convergence-v2" {
				t.Fatalf("lecture %v", v)
			}
			if (len(v["horsPerimetre"].([]any)) > 0) != (tc.ID == "non-comparable") {
				t.Fatal("périmètre")
			}
			counts := [][]int{}
			refs := []string{}
			for _, g := range v["groupes"].([]any) {
				group := g.(map[string]any)
				items := group["instituts"].([]any)
				partition := []int{}
				sum := 0
				for _, k := range []string{"favorables", "contraires", "egalites", "indetermines"} {
					value := int(group[k].(float64))
					partition = append(partition, value)
					sum += value
				}
				counts = append(counts, partition)
				if sum != len(items) || sum != int(group["total"].(float64)) {
					t.Fatal("partition")
				}
				for _, item := range items {
					for _, ref := range item.(map[string]any)["preuves"].([]any) {
						row := ref.(map[string]any)
						id := row["id"].(string)
						n := "?"
						if row["ecart"] != nil {
							n = fmt.Sprint(row["ecart"])
						}
						if row["source"] != "https://example.org/"+id+"#page=2" {
							t.Error("source", row)
						}
						refs = append(refs, id+":"+n)
					}
				}
			}
			if !reflect.DeepEqual(counts, tc.Counts) || strings.Join(refs, " ") != tc.Refs {
				t.Fatal(counts, refs)
			}
			if tc.ID == "initial" || tc.ID == "retournement" {
				events := result["resultats"].([]any)
				if len(events) != 1 || summary["etat"] != "active" {
					t.Fatal(summary)
				}
				event := events[0].(map[string]any)
				ids := []string{}
				for _, proof := range event["preuves"].([]any) {
					ids = append(ids, proof.(map[string]any)["id"].(string))
				}
				if event["date"] != "2026-12-02" || !slices.Equal(ids, []string{"x1", "y1"}) {
					t.Fatal(event)
				}
			}
		})
	}
}
