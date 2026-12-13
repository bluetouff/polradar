package main

import (
	"encoding/json"
	"errors"
	"maps"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
)

// Use the public short format. One result alone must be enough to find
// the examples on either side, the two extrema and both page references.
func checkPublishedReadingEvidence(t *testing.T, data *store, d *explorerData, doc *readingDocument) {
	t.Helper()
	h := protocol(data, openUsage(t.TempDir(), time.Now()))
	call := func(args map[string]any) map[string]any {
		t.Helper()
		args["limit"], args["expectedRevision"] = 1, d.SourceCommit
		res := runTool(h, radarWatch, args)
		var reply struct {
			Result struct {
				IsError           bool
				StructuredContent output
			}
		}
		if res.Code != 200 || json.Unmarshal(res.Body.Bytes(), &reply) != nil || reply.Result.IsError || reply.Result.StructuredContent.Commit != d.SourceCommit {
			t.Fatalf("lecture indisponible %v", args)
		}
		return reply.Result.StructuredContent.Data.(map[string]any)
	}
	for _, args := range []map[string]any{
		{"mode": "affirmation", "candidat": "lisnard", "frequence": "parfois", "jours": 7},
		{"mode": "affirmation", "candidat": "lepen", "adversaire": "melenchon", "frequence": "constat", "jours": 30},
		{"mode": "affirmation", "candidat": "melenchon", "frequence": "toujours", "jours": 90},
	} {
		response := call(args)
		cited := map[any]bool{}
		for _, raw := range response["aCiter"].([]any) {
			p := raw.(map[string]any)
			id := p["id"].(string)
			if cited[id] || p["source"] != d.rows[id].Source || !explorerSource(p["questionnaire"].(string)) {
				t.Fatal("témoin sans questionnaire ou mal attribué")
			}
			cited[id] = true
		}
		w := response["contradiction"].(map[string]any)
		s := response["resume"].(map[string]any)
		for state, key := range map[string]string{"oui": "oui", "non": "non", "indetermine": "indetermines"} {
			if (s[key].(float64) > 0) != cited[w[state]] {
				t.Fatal("témoin omis ou inventé", state)
			}
		}
		if gaps, ok := s["ecarts"].(map[string]any); ok && gaps["connus"].(float64) > 0 {
			for _, key := range []string{"minimum", "maximum"} {
				if !cited[gaps[key].(map[string]any)["id"]] {
					t.Fatal("borne non citée")
				}
			}
		}
	}
	response := call(map[string]any{"mode": "comprendre", "vue": "comparaisons"})
	s := response["resume"].(map[string]any)
	_, reported := s["basculeMinimale"]
	if reported != (doc.BasculeVersion == 1) {
		t.Fatal("capacité de l’édition ignorée")
	}
	if m, ok := s["basculeMinimale"].(map[string]any); ok {
		one := call(map[string]any{"mode": "comprendre", "vue": "comparaisons", "ref": m["id"]})
		if !reflect.DeepEqual(m, one["resultats"].([]any)[0].(map[string]any)["bascule"]) || m["permutation"] != true || len(one["aCiter"].([]any)) != 2 {
			t.Fatal("inversion non reproductible")
		}
		for _, side := range []string{"a", "b"} {
			id := m[side].(map[string]any)["id"].(string)
			if s["preuves"].(map[string]any)[id] == nil {
				t.Fatal("pièce de la bascule absente")
			}
		}
	}
	for _, movement := range doc.Mouvements {
		if doc.sources[movement.A].Questionnaire == doc.sources[movement.A].Source {
			continue
		}
		page := call(map[string]any{"mode": "comprendre", "vue": "mouvements", "ref": movement.ID})
		if len(page["aCiter"].([]any)) != 2 {
			t.Fatal("paire non sourcée")
		}
		for _, id := range movement.Preuves {
			proof := page["resume"].(map[string]any)["preuves"].(map[string]any)[id].(map[string]any)
			if proof["questionnaire"] != doc.sources[id].Questionnaire || proof["source"] != doc.sources[id].Source {
				t.Fatal("question et résultat confondus")
			}
		}
		break
	}
}

func TestRadarWitnesses(t *testing.T) {
	const day = "2026-01-21"
	row := func(id, survey string, value float64) explorerRow {
		other := 10.0
		return explorerRow{ID: id, Survey: survey, Round: "premier", End: day, Published: day,
			Source:  "https://example.org/" + id + "#page=5",
			Results: []explorerScore{{ID: "a", Value: &value}, {ID: "b", Value: &other}}}
	}
	d := explorerData{AsOf: day, Rows: []explorerRow{
		row("1", "x", 11), row("2", "x", 10), row("3", "x", 0), row("4", "y", 8), row("5", "z", 17), row("6", "z", 0),
	}}
	bound := 1.0
	for _, i := range []int{2, 5} {
		d.Rows[i].Results[0] = explorerScore{ID: "a", Below: &bound}
	}
	d.Rows[3].Results = append(d.Rows[3].Results, explorerScore{ID: "c"})
	doc := analysisDocument{questionnaires: map[string]string{}}
	for _, r := range d.Rows {
		doc.questionnaires[r.ID] = "https://example.org/" + r.ID + "#page=2"
	}
	days := 7
	a := radarArgs{Mode: "affirmation", Candidat: "a", Adversaire: "b", Frequence: "parfois", Jours: &days, Limit: 1}
	var last []explorerFields
	for i := range d.Rows {
		a.Offset = i
		body, empty, err := d.affirmation(a, &doc)
		if err != nil || empty {
			t.Fatal("affirmation absente", err)
		}
		page := body.(explorerFields)
		w := page["contradiction"].(explorerFields)
		if w["oui"] != "1" || w["non"] != "2" || w["indetermine"] != "3" || w["listesDistinctes"] != 2 || page["resume"].(explorerFields)["verdict"] != "verifie" {
			t.Fatalf("témoins ou quantificateur incorrects %v", w)
		}
		if !maps.Equal(w["parEnquete"].(map[string]int), map[string]int{"total": 3, "toujours": 0, "jamais": 1, "variable": 1, "indetermine": 1}) ||
			!maps.Equal(w["parListe"].(map[string]int), map[string]int{"total": 2, "toujours": 0, "jamais": 1, "variable": 1, "indetermine": 0}) {
			t.Fatalf("mélange des dénominateurs %v", w)
		}
		cited := page["aCiter"].([]explorerFields)
		if len(cited) != 5 || i > 0 && !reflect.DeepEqual(cited, last) {
			t.Fatal("témoins ou bornes tronqués")
		}
		for j, p := range cited {
			r := d.Rows[j]
			if p["id"] != r.ID || p["source"] != r.Source || p["questionnaire"] != doc.questionnaires[r.ID] {
				t.Fatal("pièce incorrecte")
			}
		}
		if cited[1]["etat"] != "non" || cited[2]["ecart"].(*float64) != nil || cited[2]["score"].(*explorerScore).Below == nil {
			t.Fatal("égalité ou valeur censurée mal interprétée")
		}
		last = cited
	}
	delete(doc.questionnaires, "1")
	if _, _, err := d.affirmation(a, &doc); !errors.Is(err, invalidCorpus) {
		t.Fatal("questionnaire absent hors page")
	}
}

func TestRadarQuestionnaireReferences(t *testing.T) {
	const raw = `{"id":"a","surveyId":"s","noticeSource":"n","resultSource":"r","question":{"sourceId":"n","status":"verifiee","wording":"Choix ?","base":"Exprimés","page":2}}`
	d := explorerData{rows: map[string]*explorerRow{"a": {Round: "premier", Survey: "s", Source: "https://example.org/r#page=5", Notice: "https://example.org/n#page=1"}}}
	m := map[string]explorerFields{"a": {"wording": "Choix ?", "base": "Exprimés"}}
	c := snapshot{bySource: map[string]source{"n": {URL: "https://example.org/n"}, "r": {URL: "https://example.org/r"}, "x": {URL: "https://example.org/x"}}}
	for _, tc := range []struct{ from, to, want string }{
		{"", "", "https://example.org/n#page=2"},
		{`"sourceId":"n"`, `"sourceId":"r"`, "https://example.org/r#page=2"},
		{`"sourceId":"n"`, `"sourceId":"x"`, ""},
		{"verifiee", "inconnue", ""},
		{"Exprimés", "Inscrits", ""},
		{"Choix ?", "Autre ?", ""},
		{`"page":2`, `"page":0`, ""},
	} {
		var poll record
		if err := json.Unmarshal([]byte(strings.Replace(raw, tc.from, tc.to, 1)), &poll); err != nil {
			t.Fatal(err)
		}
		c.Polls = []record{poll}
		if got := c.questionnairePages(&d, m)["a"]; got != tc.want {
			t.Errorf("%+v, reçu %s", tc, got)
		}
	}
}

func TestRadarSharedRank(t *testing.T) {
	value, rank := 18.0, 2
	r := explorerRow{ID: "xy", Survey: "s", Results: []explorerScore{
		{ID: "x", Value: &value, Rank: &rank}, {ID: "y", Value: &value, Rank: &rank},
	}}
	d := explorerData{names: map[string]string{"x": "X", "y": "Y"}}
	w, p := d.assertionEvidence([]*explorerRow{&r}, radarArgs{Candidat: "x"}, nil, nil)
	if w["indetermine"] != r.ID || w["oui"] != nil || w["non"] != nil || p[0]["exAequo"].(map[string]string)["y"] != "Y" {
		t.Fatal("égalité à la deuxième place non explicitée")
	}
	r.Results[0].Rank = nil
	_, p = d.assertionEvidence([]*explorerRow{&r}, radarArgs{Candidat: "x"}, nil, nil)
	if p[0]["exAequo"] != nil {
		t.Fatal("égalité à la frontière déduite sans connaître le rang")
	}
}

func TestRadarReadingCoverage(t *testing.T) {
	doc := readingDocument{
		Preuves: []readingSource{{ID: "prior"}, {ID: "a", DansFenetre: true}, {ID: "b", DansFenetre: true}, {ID: "c", DansFenetre: true}},
		Comparaisons: []readingRow{
			{Mode: "vagues", Etat: "etablie", Candidats: []string{"x"}},
			{Mode: "sansSerie", Etat: "impossible", Candidats: []string{"y"}},
			{Mode: "instituts", Etat: "partielle", Candidats: []string{"x", "y"}},
		},
	}
	d := explorerData{rows: map[string]*explorerRow{
		"prior": {Survey: "s0", Institute: "Ifop", Results: []explorerScore{{ID: "x"}}},
		"a":     {Survey: "s1", Institute: "Ifop", Results: []explorerScore{{ID: "x"}, {ID: "y"}}},
		"b":     {Survey: "s2", Institute: "Ifop-Fiducial", Results: []explorerScore{{ID: "y"}, {ID: "x"}}},
		"c":     {Survey: "s2", Institute: "Ifop-Fiducial", Results: []explorerScore{{ID: "y"}}},
	}}
	got := doc.coverage(&d, "")
	if !maps.Equal(got, map[string]int{"observations": 3, "listes": 2, "uniques": 1, "enquetes": 2, "unInstitut": 2, "rapprochements": 1, "partielles": 1, "pairesInternes": 2, "vagues": 1, "sansSerie": 1}) {
		t.Fatalf("mélange des champs de couverture %v", got)
	}
	if x := doc.coverage(&d, "x"); x["observations"] != 2 || x["uniques"] != 0 || x["sansSerie"] != 0 {
		t.Fatal("filtre de candidature ignoré", x)
	}
}

func TestRadarSwitch(t *testing.T) {
	score := func(id string, rank int, value float64) explorerScore {
		top := rank < 3
		return explorerScore{ID: id, Rank: &rank, Value: &value, TopTwo: &top}
	}
	low := 1.0
	x := explorerRow{ID: "x", Survey: "s", Institute: "P", Start: "2026-01-01", End: "2026-01-02", Published: "2026-01-03",
		Results: []explorerScore{score("a", 1, 35), score("b", 2, 22.5), score("c", 3, 22), {ID: "d", Below: &low}}}
	y := x
	y.ID = "y"
	y.Results = []explorerScore{score("a", 1, 36), score("c", 2, 23), score("b", 3, 21)}
	d := explorerData{SourceCommit: strings.Repeat("a", 40), names: map[string]string{"a": "Alice", "b": "Bob", "c": "Camille"}, rows: map[string]*explorerRow{"x": &x, "y": &y}}
	doc := readingDocument{sources: map[string]readingSource{"x": {DansFenetre: true}, "y": {DansFenetre: true}}}
	v := readingRow{ID: readingID("reg", "options", "x", "y"), Mode: "options", Etat: "partielle", A: "x", B: "y", Retires: []string{"d"}, Differences: []string{"base", "scenario"}}
	got := doc.rankSwitch(&d, v)
	if got == nil || !got.Permutation || got.Differences != 1 || !slices.Equal(got.ChampsDifferents, v.Differences) ||
		got.A["deuxieme"] != "b" || got.B["nom"] != "Camille" || got.A["ecart"] != 0.5 || got.B["ecart"] != 2.0 || got.URL != site+"/radar/#bascule="+v.ID+"&edition="+d.SourceCommit {
		t.Fatalf("inversion non reproduite %+v", got)
	}
	for _, change := range []func(*explorerRow){
		func(r *explorerRow) { r.Survey = "autre" },
		func(r *explorerRow) { r.Start = r.End },
		func(r *explorerRow) { r.Institute = "Z" },
		func(r *explorerRow) { r.Results[0].ID = "e" },
		func(r *explorerRow) { r.Results[1].ID = "e" },
		func(r *explorerRow) { r.Results[1].TopTwo = nil },
		func(r *explorerRow) { r.Results[1].Value = nil },
		func(r *explorerRow) { r.Results[2].Rank = nil },
		func(r *explorerRow) { r.Results[2] = score("b", 2, 23) },
		func(r *explorerRow) { r.Results = append(r.Results, score("e", 3, 21)) },
		func(r *explorerRow) { r.Results = append(r.Results, explorerScore{ID: "e"}) },
	} {
		bad := y
		bad.Results = slices.Clone(y.Results)
		change(&bad)
		d.rows["y"] = &bad
		if doc.rankSwitch(&d, v) != nil {
			t.Errorf("inversion injustifiée %+v", bad)
		}
	}
	d.rows["y"] = &y
	y.Results = slices.Clone(x.Results[:3])
	stable := doc.rankSwitch(&d, v)
	if stable == nil || stable.Permutation || stable.precedes(nil) {
		t.Fatal("classement stable non distingué")
	}
	for _, change := range []func(*readingSwitch){
		func(s *readingSwitch) { s.Differences++ },
		func(s *readingSwitch) { s.end = "2026-01-01" },
		func(s *readingSwitch) { s.published = "2026-01-02" },
		func(s *readingSwitch) { s.ID += "z" },
	} {
		after := *got
		change(&after)
		if after.precedes(got) || !got.precedes(&after) {
			t.Fatal("départage instable")
		}
	}
	doc.sources["x"] = readingSource{}
	if doc.rankSwitch(&d, v) != nil {
		t.Fatal("référence hors fenêtre")
	}
}
