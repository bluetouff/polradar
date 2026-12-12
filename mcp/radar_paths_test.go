package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func TestRadarPathFilters(t *testing.T) {
	d := &explorerData{AsOf: "2026-12-11", Rows: []explorerRow{{Published: "2026-12-10"}}, names: map[string]string{"a": "A", "b": "B"}, rows: map[string]*explorerRow{"x": {Round: "premier", Results: []explorerScore{{ID: "a"}}}}}
	a := radarArgs{Mode: "parcours", Vue: "verifier", Candidat: "a", Frequence: "toujours"}
	if !d.filters(radarWatch, &a) || a.Base != "terrain" || a.Depuis != "2026-11-12" {
		t.Fatal(a)
	}
	over := 42
	for _, bad := range []radarArgs{
		{Vue: "verifier", Frequence: "jamais"}, {Vue: "verifier", Candidat: "a"}, {Vue: "suivi", Ref: "bad"}, {Vue: "integrer", Ref: "x"}, {Vue: "reports", Ref: "x"}, {Vue: "chemins", Jours: &over}, {Vue: "ecarts", Jours: &over}, {Vue: "ecarts", Base: "invalide"}, {Vue: "retrait", Sans: []string{"a"}}, {Vue: "retrait", Ref: "x", Sans: []string{"b"}}, {Vue: "reports", Depuis: "2026-12-10"}, {Vue: "inconnue"}, {Vue: "suivi", Repere: "foo"},
	} {
		bad.Mode = "parcours"
		if d.filters(radarWatch, &bad) {
			t.Fatalf("filtre incohérent accepté %+v", bad)
		}
	}
	mixed := radarArgs{Mode: "signaux", Depuis: "2026-12-10", Vue: "reports"}
	if d.filters(radarWatch, &mixed) {
		t.Fatal("mélange des modes")
	}
	if pathVerdict("toujours", map[string]int{"oui": 1, "indetermine": 1}) != "indetermine" || pathVerdict("parfois", map[string]int{"oui": 1, "indetermine": 1}) != "verifie" || pathVerdict("jamais", map[string]int{"absent": 2}) != "indetermine" || pathVerdict("toujours", map[string]int{"non": 1, "indetermine": 1}) != "contredit" {
		t.Fatal("décompte des listes")
	}
}
func TestPublishedRadarPaths(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition antérieure aux parcours")
	}
	h := protocol(data, openUsage(t.TempDir(), time.Now()))
	run := func(view string, args map[string]any) map[string]any {
		t.Helper()
		args["mode"] = "parcours"
		args["vue"] = view
		reply := runTool(h, radarWatch, args)
		var result struct {
			Result struct {
				IsError           bool
				StructuredContent output
			}
		}
		if reply.Code != 200 || json.Unmarshal(reply.Body.Bytes(), &result) != nil || result.Result.IsError || result.Result.StructuredContent.Commit != c.commit {
			t.Fatalf("vue %s, réponse invalide (%d) : %.320s", view, reply.Code, reply.Body.String())
		}
		return result.Result.StructuredContent.Data.(map[string]any)
	}
	first := func(view string, args map[string]any) map[string]any {
		t.Helper()
		data := run(view, args)
		rows := data["resultats"].([]any)
		if len(rows) == 0 {
			t.Fatalf("vue %s vide", view)
		}
		return rows[0].(map[string]any)
	}
	paths := first("chemins", map[string]any{})
	if paths["liste"] == nil || paths["duels"] == nil {
		t.Fatal("preuves absentes")
	}
	gaps := run("ecarts", map[string]any{"jours": 0, "limit": 1})
	if gaps["suivant"] != float64(1) || gaps["resume"].(map[string]any)["ecarts"] == nil {
		t.Fatal("pagination")
	}
	first("ecarts", map[string]any{"jours": 0, "limit": 1, "offset": 1, "expectedRevision": c.commit})
	verdict := run("verifier", map[string]any{"jours": 0, "candidat": "lisnard", "frequence": "toujours"})
	if verdict["resume"].(map[string]any)["verdict"] != "contredit" {
		t.Fatal("contre-exemple absent")
	}
	matrix := first("reports", map[string]any{"ref": "odoxa-commission-10167-p3-q4"})
	if !strings.HasSuffix(matrix["reports"].(map[string]any)["source"].(string), "#page=30") {
		t.Fatal("page de reports")
	}
	withdrawal := first("retrait", map[string]any{"ref": "ifop-2026-12-10-10423-p3", "sans": []string{"retailleau", "attal"}})
	if withdrawal["apres"].(map[string]any)["id"] != "ifop-2026-12-10-10423-p4-philippe-lisnard" {
		t.Fatal("liste inattendue")
	}
	missing := run("retrait", map[string]any{"ref": "ifop-2026-12-10-10423-p3", "sans": []string{"lepen"}})
	if missing["total"] != float64(0) {
		t.Fatal("redistribution inventée")
	}
	follow := first("suivi", map[string]any{})
	if follow["preuves"] == nil || follow["suivi"] == nil {
		t.Fatal("suivi absent")
	}
	chart := first("integrer", map[string]any{})
	for want, params := range map[string]map[string]any{
		"identique": {"ref": chart["id"], "empreinte": chart["stamp"]},
		"modifie":   {"ref": chart["id"], "empreinte": strings.Repeat("0", 24)},
		"retire":    {"ref": "retire", "empreinte": chart["stamp"]},
	} {
		if first("integrer", params)["controle"] != want {
			t.Fatal(want)
		}
	}
}
