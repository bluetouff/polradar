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

func TestRadarSignalDiff(t *testing.T) {
	root := fixture(t)
	data := &store{root: root}
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	dir := filepath.Join(root, "api", "radar")
	if err = os.Mkdir(dir, 0755); err != nil {
		t.Fatal(err)
	}
	save := func(name string, v any) {
		t.Helper()
		body, err := json.Marshal(v)
		if err != nil {
			t.Fatal(err)
		}
		if err = os.WriteFile(filepath.Join(dir, name+".json"), body, 0600); err != nil {
			t.Fatal(err)
		}
	}
	row := func(id string, day string) explorerRow {
		return explorerRow{ID: id, Survey: id, Title: "Liste", Round: "second", Institute: "Institut", Start: day, End: day, Published: "2026-01-03", URL: "/sondages/#enquete=" + id, Source: "https://example.org/source", Notice: "https://example.org/notice", Results: []explorerScore{{ID: "a"}, {ID: "b"}}}
	}
	rows := []explorerRow{row("x", "2026-01-01"), row("y", "2026-01-02")}
	save("explorer", explorerFields{"version": 1, "methodVersion": "test", "sourceCommit": c.commit, "asOf": "2026-01-04", "people": []explorerFields{{"id": "a", "name": "Alice"}, {"id": "b", "name": "Bob"}}, "rows": rows})
	doc := signalDocument{SourceCommit: c.commit, Version: 1, AsOf: "2026-01-04"}
	for i, r := range rows {
		doc.Signals = append(doc.Signals, radarSignal{ID: strings.Repeat([]string{"a", "b"}[i], 24), Date: r.Published, Kind: "duel", Link: r.URL, Rows: []string{r.ID}, People: []string{"a", "b"}, Headline: "Duel", Detail: "Test"})
	}
	args := radarArgs{Mode: "signaux", Depuis: "2026-01-03", Limit: 1}
	call := func(a radarArgs) (explorerFields, bool) {
		t.Helper()
		v, empty, e := c.explore(radarWatch, a)
		if e != nil {
			t.Fatal(e)
		}
		return v.(explorerFields), empty
	}
	save("signaux", doc)
	first, empty := call(args)
	if empty || first["total"] != 2 || first["resume"].(explorerFields)["repere"] != nil {
		t.Fatal("repère avant fin de lecture")
	}
	args.Offset = *first["suivant"].(*int)
	if _, _, e := c.explore(radarWatch, args); !errors.Is(e, errFilter) {
		t.Fatal("pagination libre")
	}
	args.ExpectedRevision = c.commit
	last, _ := call(args)
	marker := last["resume"].(explorerFields)["repere"].(string)
	short, _ := call(radarArgs{Mode: "signaux", Depuis: args.Depuis, Format: "court"})
	filtered, _ := call(radarArgs{Mode: "signaux", Depuis: args.Depuis, Candidat: "a", Format: "court"})
	if filtered["url"] != site+"/radar/signaux/#vue=journal&depuis=2026-01-03&candidat=a&edition="+c.commit ||
		first["url"] != site+"/radar/signaux/#vue=journal" || !strings.Contains(filtered["resultats"].([]explorerFields)[0]["url"].(string), "#vue=journal&signal=") {
		t.Fatal("journal sans ses filtres ou lien de signal remplacé")
	}
	keys := map[string]string{}
	for _, item := range short["resultats"].([]explorerFields) {
		keys[item["id"].(string)] = item["cleSuivi"].(string)
		proof := item["preuves"].([]explorerFields)[0]
		if proof["source"] == nil || proof["resultats"] != nil {
			t.Fatal("preuve courte non sourcée ou non synthétisée")
		}
	}
	if short["resume"].(explorerFields)["repere"] != marker || len(keys) != 2 || keys[doc.Signals[0].ID] == keys[doc.Signals[1].ID] {
		t.Fatal("le format court modifie le repère ou confond deux observations")
	}
	next := radarArgs{Mode: "signaux", Repere: marker}
	v, empty := call(next)
	if !empty || v["total"] != 0 || v["resume"].(explorerFields)["repere"] != marker {
		t.Fatal("doublons sur reprise")
	}
	for _, bad := range []radarArgs{{Mode: "signaux"}, {Mode: "signaux", Repere: marker + "0"}, {Mode: "signaux", Repere: strings.Repeat("x", signalMarkerLimit+1)}, {Mode: "signaux", Repere: marker, Candidat: "a"}, {Mode: "signaux", Repere: marker, Depuis: "2026-01-04"}, {Mode: "signaux", Repere: marker, Tour: "premier"}, {Mode: "signaux", Repere: marker, Date: "2026-01-04"}, {Mode: "candidat", Repere: marker, Depuis: "2026-01-03", Candidat: "a"}, {Mode: "signaux", Repere: signalMarker("2026-01-01", "2026-02-01", "", nil)}} {
		if _, _, e := c.explore(radarWatch, bad); !errors.Is(e, errFilter) {
			t.Error("filtre incohérent accepté")
		}
	}
	doc.Signals[1].ID = strings.Repeat("c", 24)
	save("signaux", doc)
	delta, empty := call(next)
	items := delta["resultats"].([]explorerFields)
	if empty || len(items) != 2 || items[0]["action"] != "retrait" || items[0]["id"] != strings.Repeat("b", 24) || items[1]["action"] != "ajout" || items[1]["id"] != doc.Signals[1].ID || items[1]["preuves"] == nil {
		t.Fatal("correction non restituée")
	}
	replayed, _ := call(radarArgs{Mode: "signaux", Format: "dossier", Repere: marker})
	changes := replayed["resultats"].([]explorerFields)
	if replayed["url"] != short["url"] || changes[1]["cleSuivi"] != keys[changes[0]["id"].(string)] || changes[1]["id"] == changes[0]["id"] || replayed["resume"].(explorerFields)["repere"] != delta["resume"].(explorerFields)["repere"] {
		t.Fatal("la correction ne peut être rapprochée du retrait")
	}
	again := radarArgs{Mode: "signaux", Repere: delta["resume"].(explorerFields)["repere"].(string)}
	doc.Signals = doc.Signals[:1]
	save("signaux", doc)
	removed, empty := call(again)
	if empty || removed["total"] != 1 || removed["resume"].(explorerFields)["retraits"] != 1 {
		t.Fatal("retrait silencieux")
	}
	original := doc.Signals[0]
	for _, alter := range []func(e *radarSignal){
		func(e *radarSignal) { e.Link = "https://example.org/" },
		func(e *radarSignal) { e.Date = "2026-01-02" },
		func(e *radarSignal) { e.Rows = []string{"absent"} },
		func(e *radarSignal) { e.Kind = "inconnu" },
		func(e *radarSignal) { e.People = []string{"a", "inconnu"} },
		func(e *radarSignal) { e.ID = "invalid" },
	} {
		doc.Signals[0] = original
		alter(&doc.Signals[0])
		save("signaux", doc)
		if _, _, e := c.explore(radarWatch, next); !errors.Is(e, invalidCorpus) {
			t.Error("signal incohérent accepté")
		}
	}
	doc.Signals[0] = original
	doc.SourceCommit = "autre"
	save("signaux", doc)
	if _, _, e := c.explore(radarWatch, next); !errors.Is(e, invalidCorpus) {
		t.Fatal("révisions mélangées")
	}
}

func TestPublishedRadarSignals(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition antérieure aux signaux")
	}
	d, err := c.radarExplorer()
	if err != nil {
		t.Fatal(err)
	}
	h := protocol(data, openUsage(t.TempDir(), time.Now()))
	run := func(args map[string]any) map[string]any {
		t.Helper()
		res := runTool(h, radarWatch, args)
		var reply struct {
			Result struct {
				IsError           bool
				StructuredContent output
			}
		}
		if res.Code != 200 || json.Unmarshal(res.Body.Bytes(), &reply) != nil || reply.Result.IsError || reply.Result.StructuredContent.Commit != c.commit {
			t.Fatalf("lecture des signaux impossible (%d)", res.Code)
		}
		return reply.Result.StructuredContent.Data.(map[string]any)
	}
	args := map[string]any{"mode": "signaux", "depuis": d.Rows[len(d.Rows)-1].Published, "limit": 12}
	seen := map[string]bool{}
	for {
		page := run(args)
		for _, item := range page["resultats"].([]any) {
			entry := item.(map[string]any)
			id := entry["id"].(string)
			if seen[id] || entry["preuves"] == nil || entry["url"] != site+"/radar/signaux/#vue=journal&signal="+id {
				t.Fatal("signal dupliqué ou sans preuves")
			}
			seen[id] = true
		}
		if page["suivant"] == nil {
			if len(seen) == 0 || int(page["total"].(float64)) != len(seen) {
				t.Fatal("journal incomplet")
			}
			repere := page["resume"].(map[string]any)["repere"].(string)
			if run(map[string]any{"mode": "signaux", "repere": repere})["total"] != float64(0) {
				t.Fatal("reprise non vide")
			}
			break
		}
		args["expectedRevision"] = c.commit
		args["offset"] = page["suivant"]
	}
	for _, base := range []string{"publication", "terrain"} {
		v, _, err := c.explore(radarQualification, radarArgs{Candidat: "philippe", Base: base, Depuis: "2026-11-12", Date: "2026-12-11"})
		if err != nil {
			t.Fatal(err)
		}
		s := v.(explorerFields)["resume"].(explorerFields)
		if s["base"] != base || s["enquetesTestees"].(int) < 1 || s["enquetesDeuxPremiers"].(int) > s["enquetesTestees"].(int) {
			t.Fatal("décompte des enquêtes incohérent")
		}
	}
}
