package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestRadarExplorerTransport(t *testing.T) {
	root := fixture(t)
	data := &store{root: root}
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if _, _, e := c.explore(radarFind, radarArgs{}); !errors.Is(e, invalidCorpus) {
		t.Fatal("export absent accepté")
	}
	dir := filepath.Join(root, "api", "radar")
	if err = os.Mkdir(dir, 0755); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, "explorer.json")
	doc := `{"version":1,"methodVersion":"test","sourceCommit":"REVISION","asOf":"2026-01-03","people":[{"id":"a","name":"Alice"},{"id":"b","name":"Bruno"},{"id":"c","name":"Camille"}],"rows":[{"id":"x","survey":"s","title":"Test","institute":"Test","published":"2026-01-02","start":"2026-01-01","end":"2026-01-01","sample":null,"round":"premier","source":"https://example.org/result#page=2","notice":"https://example.org/notice","url":"/sondages/#enquete=x","results":[{"id":"a","value":35,"rank":1,"topTwo":true,"gap":10},{"id":"b","value":25,"rank":2,"topTwo":null,"gap":0},{"id":"c","value":25,"rank":2,"topTwo":null,"gap":0}]}]}`
	save := func(raw string) {
		t.Helper()
		if err := os.WriteFile(path, []byte(raw), 0600); err != nil {
			t.Fatal(err)
		}
	}
	save(doc)
	if _, e := c.radarExplorer(); !errors.Is(e, invalidCorpus) {
		t.Fatal("mauvaise révision")
	}
	doc = strings.ReplaceAll(doc, "REVISION", c.commit)
	save(strings.Replace(doc, "https://example.org/notice", "javascript:void(0)", 1))
	if _, e := c.radarExplorer(); !errors.Is(e, invalidCorpus) {
		t.Fatal("notice invalide")
	}
	save(doc)
	h := protocol(data, openUsage(t.TempDir(), time.Now()))
	for _, tc := range []struct {
		name string
		args map[string]any
		want string
	}{
		{radarFind, map[string]any{"sans": []string{"a"}}, "proches"},
		{radarQualification, map[string]any{"candidat": "Bruno"}, "indecis"},
		{radarWatch, map[string]any{"mode": "candidat", "candidat": "a", "depuis": "2026-01-02"}, "total"},
		{radarReplay, map[string]any{"date": "2026-01-02"}, "edition"},
		{radarSensitivity, map[string]any{"type": "multiple"}, "maximumAbsoluPoints"},
		{radarCompare, map[string]any{"paire": "inconnue"}, ""},
		{radarFind, map[string]any{"avec": []string{"a"}, "sans": []string{"Alice"}}, ""},
		{radarFind, map[string]any{"offset": 2}, ""},
		{radarFind, map[string]any{"limit": 13}, ""},
		{radarQualification, map[string]any{"candidat": "a", "tour": "second"}, ""},
		{radarReplay, map[string]any{"date": "2026-02-31"}, ""},
		{radarWatch, map[string]any{"depuis": "2026-01-01", "mode": "variation"}, ""},
		{radarFind, map[string]any{"expectedRevision": strings.Repeat("b", 40)}, ""},
	} {
		res := runTool(h, tc.name, tc.args)
		var reply struct {
			Result struct {
				IsError           bool
				StructuredContent output
			}
			Error json.RawMessage
		}
		if res.Code != 200 || json.Unmarshal(res.Body.Bytes(), &reply) != nil {
			t.Fatalf("transport %s : %d", tc.name, res.Code)
		}
		failed := reply.Error != nil || reply.Result.IsError
		if failed != (tc.want == "") {
			t.Errorf("%s %v : %s", tc.name, tc.args, res.Body.String())
			continue
		}
		if failed {
			continue
		}
		value := reply.Result.StructuredContent.Data.(map[string]any)
		summary := value["resume"].(map[string]any)
		if _, ok := summary[tc.want]; !ok && value[tc.want] == nil {
			t.Error("champ absent", tc.want)
		}
		if tc.name == radarFind && value["proches"] != true {
			t.Error("liste inexacte donnée comme exacte")
		}
		if tc.name == radarQualification && summary["indecis"] != float64(1) {
			t.Error("égalité départagée")
		}
	}
}
