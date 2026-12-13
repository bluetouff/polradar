package main

import (
	"encoding/json"
	"net/url"
	"reflect"
	"testing"
	"time"
)

func TestAnalysisBounds(t *testing.T) {
	d := &explorerData{AsOf: "2026-12-11", Rows: []explorerRow{{Published: "2026-12-10"}}, names: map[string]string{"a": "A", "b": "B", collective: "Groupe"}}
	for _, a := range []radarArgs{
		{Vue: "face", Candidat: "a"}, {Vue: "face", Candidat: "a", Adversaire: "a"}, {Vue: "ecarts", Candidat: "a", Adversaire: collective},
		{Vue: "robustesse", Candidat: "a", Adversaire: "b", Ref: "missing"},
		{Vue: "lecture", Enquete: "missing"}, {Vue: "instituts", Institut: "X"}, {Vue: "origine", Scores: []string{"a=12", "a=12"}},
		{Vue: "origine", Scores: []string{"a=102"}}, {Vue: "origine", Scores: []string{"<2"}}, {Vue: "origine", Scores: []string{"unknown=1"}},
		{Vue: "questions", Jours: new(int)}, {Vue: "alertes", Regle: "gap", Seuil: -1}, {Vue: "alertes", Regle: "gap", Depuis: "2026-12-12"}, {Vue: "alertes", Regle: "claim", Candidat: "b", Minimum: 2},
		{Vue: "alertes", Regle: "lead", Candidat: "a", Adversaire: "b", Date: "2026-12-10", Depuis: "2026-12-11"},
		{Vue: "alertes", Regle: "lead", Candidat: "a", Adversaire: "b", Depuis: "2026-11-31"},
		{Vue: "alertes", Regle: "lead", Candidat: "a", Adversaire: "b", Minimum: 1}, {Vue: "solidite", Mesure: "bad"}, {Vue: "non"},
	} {
		a.Mode = "analyses"
		if d.filters(radarWatch, &a) {
			t.Fatalf("filtre incohérent accepté %+v", a)
		}
	}
	mixed := radarArgs{Mode: "parcours", Vue: "chemins", Regle: "lead"}
	if d.filters(radarWatch, &mixed) {
		t.Fatal("mélange des modes")
	}
	v := 10.0
	r := &explorerRow{Results: []explorerScore{{ID: "a", Value: &v}, {ID: "b", Value: &v}, {ID: "c", Below: &v}}}
	if !matchFigures(r, []string{"10", "a=10"}) || matchFigures(r, []string{"10", "10", "10"}) || matchFigures(r, []string{"c=10"}) {
		t.Fatal("multiplicité ou valeur censurée")
	}
	if gapLabel(-.5, 1) != "reversal" || gapLabel(-2, -1) != "closing" || gapLabel(1, 0) != "tie" || gapLabel(0, -1) != "separation" || windowStart("2026-12-11", 30) != "2026-11-12" {
		t.Fatal("écarts ou période")
	}
}
func TestAnalysisReplay(t *testing.T) {
	a, b := 20.5, 20.0
	yes, no := true, false
	poll := func(id, day, institute string, top *bool) explorerRow {
		return explorerRow{ID: id, Survey: id, Published: day, End: day, Institute: institute, Round: "premier", Results: []explorerScore{{ID: "a", Value: &a, TopTwo: top}, {ID: "b", Value: &b}}}
	}
	rows := []explorerRow{poll("one", "2026-11-30", "A", &yes), poll("again", "2026-12-01", "A", &yes), poll("other", "2026-12-02", "B", &yes)}
	d := &explorerData{Rows: rows, AsOf: "2026-12-01"}
	days := 7
	args := radarArgs{Candidat: "a", Adversaire: "b", Regle: "lead", Minimum: 2, Jours: &days}
	check := func(expected string, count int) {
		t.Helper()
		summary := explorerFields{}
		events, err := (&snapshot{}).analysisAlerts(d, args, summary, url.Values{})
		if err != nil || len(events) != count || summary["etat"] != expected {
			t.Fatalf("historique %v, %v, %v", events, summary, err)
		}
	}
	check("waiting", 0)
	d.AsOf = "2026-12-02"
	check("active", 1)
	d.AsOf = "2026-12-10"
	check("waiting", 1)
	args.Depuis = "2026-12-02"
	check("waiting", 1)
	args.Depuis = "2026-12-03"
	check("waiting", 0)
	args = radarArgs{Candidat: "a", Regle: "claim", Frequence: "toujours", Jours: &days}
	d.Rows = append(d.Rows, poll("four", "2026-12-03", "B", &no))
	d.AsOf = "2026-12-03"
	check("refuted", 1)
	d.Rows = []explorerRow{poll("one", "2026-12-03", "X", &yes), poll("two", "2026-12-03", "Y", &no)}
	check("refuted", 0)
}

func TestPublishedRadarAnalyses(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition antérieure aux analyses")
	}
	h := protocol(data, openUsage(t.TempDir(), time.Now()))
	run := func(view string, args map[string]any) map[string]any {
		t.Helper()
		args["mode"] = "analyses"
		args["vue"] = view
		reply := runTool(h, radarWatch, args)
		var result struct {
			Result struct {
				IsError           bool
				StructuredContent output
			}
		}
		if reply.Code != 200 || json.Unmarshal(reply.Body.Bytes(), &result) != nil || result.Result.IsError || result.Result.StructuredContent.Commit != c.commit {
			t.Fatalf("%s : %.360s", view, reply.Body.String())
		}
		return result.Result.StructuredContent.Data.(map[string]any)
	}
	first := func(view string, args map[string]any) map[string]any {
		t.Helper()
		data := run(view, args)
		items := data["resultats"].([]any)
		if len(items) == 0 {
			t.Fatal(view)
		}
		return items[0].(map[string]any)
	}
	pair := func() map[string]any {
		return map[string]any{"candidat": "melenchon", "adversaire": "lisnard", "jours": 0}
	}
	face := run("face", pair())
	if face["resume"].(map[string]any)["bilan"] == nil || face["suivant"] == nil {
		t.Fatal("comparaison ou pagination incomplète")
	}
	page := pair()
	page["offset"] = face["suivant"]
	page["expectedRevision"] = c.commit
	first("face", page)
	robust := pair()
	robust["institut"] = "Ifop"
	robust["repetee"] = true
	if run("robustesse", robust)["resume"].(map[string]any)["avant"] == nil {
		t.Fatal("bilan initial absent")
	}
	if first("ecarts", pair())["mouvement"] == nil {
		t.Fatal("écart absent")
	}
	origin := first("origine", map[string]any{"scores": []string{"lisnard=23", "melenchon=21"}})
	if origin["methode"] == nil || origin["liste"] == nil {
		t.Fatal("source incomplète")
	}
	briefing := first("lecture", map[string]any{"enquete": "ifop-2026-12-07"})
	if briefing["preuves"].([]any)[0].(map[string]any)["scores"] == nil {
		t.Fatal("scores absents de la note")
	}
	first("instituts", map[string]any{"jours": 0, "limit": 12})
	run("questions", map[string]any{"jours": 90, "limit": 12})
	for _, measure := range []string{"firm", "loyalty", "turnout", "abstention", "none", "preference"} {
		first("solidite", map[string]any{"mesure": measure})
	}
	for _, args := range []map[string]any{
		{"regle": "lead", "candidat": "melenchon", "adversaire": "lisnard", "minimum": 2}, {"regle": "claim", "candidat": "melenchon", "frequence": "toujours"}, {"regle": "gap", "seuil": .5, "depuis": "2026-12-01"}, {"regle": "duel", "candidat": "lepen", "adversaire": "lisnard"},
	} {
		r := run("alertes", args)
		if r["resume"].(map[string]any)["etat"] == nil {
			t.Fatal("état absent")
		}
		if args["depuis"] == nil {
			link, err := url.Parse(r["url"].(string))
			if err != nil {
				t.Fatal(err)
			}
			params, err := url.ParseQuery(link.Fragment)
			if err != nil || params.Has("depuis") {
				t.Fatal("filtre implicite")
			}
		}

		// The link must reproduce the history, including when every event
		// predates the filter. The current assessment stays unfiltered.
		const since = "2026-12-01"
		args["depuis"] = since
		if args["regle"] == "lead" {
			args["date"] = r["arret"]
		}
		filtered := run("alertes", args)
		link, err := url.Parse(filtered["url"].(string))
		if err != nil || link.RawQuery != "" {
			t.Fatal("les filtres appartiennent au fragment")
		}
		params, err := url.ParseQuery(link.Fragment)
		summary := filtered["resume"].(map[string]any)
		if err != nil || params.Get("regle") != args["regle"] || params.Get("depuis") != since || summary["depuis"] != since {
			t.Errorf("borne absente du lien pour %v", args["regle"])
		}
		for _, event := range filtered["resultats"].([]any) {
			if event.(map[string]any)["date"].(string) < since {
				t.Fatal("déclenchement antérieur à la borne")
			}
		}
		if args["regle"] == "lead" && (params.Get("date") != args["date"] || !reflect.DeepEqual(summary["actuel"], r["resume"].(map[string]any)["actuel"])) {
			t.Fatal("le filtre historique a modifié la convergence ou la date d’arrêt")
		}
	}
}
