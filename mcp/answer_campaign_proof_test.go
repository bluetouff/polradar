package main

import (
	"strings"
	"testing"
)

func campaignVideoFixture() (*snapshot, debateQuery, answerItem) {
	person := candidate{ID: "test", Name: "Exemple"}
	src := source{ID: "entretien", Title: "Entretien", URL: "https://www.youtube.com/watch?v=abcdefghijk&t=90s", Checked: "2026-10-15"}
	ref := reference{SourceID: src.ID, Locator: "1:30 à 2:10 · Réseau scolaire"}
	m := measure{ID: "projet", Title: "Rénover les écoles", Description: "La rénovation concerne les écoles de la commune.", Revision: 1, Candidate: person.ID, DisplayAuthor: person.Name, Scope: "campagne", SourceRefs: []reference{ref}}
	v := edition{ID: m.ID + "-v1", MeasureID: m.ID, Number: 1, Author: m.DisplayAuthor, Snapshot: m}
	c := &snapshot{catalog: catalog{Measures: []measure{m}}, byID: map[string]int{m.ID: 0}, bySource: map[string]source{src.ID: src}, history: map[string][]edition{m.ID: {v}}}
	q := debateQuery{person: person, language: "fr", topic: "que propose pour la renovation des ecoles de la commune"}
	hit := c.measureAnswer(m)
	return c, q, hit
}

func TestCampaignVideoIdentity(t *testing.T) {
	c, q, hit := campaignVideoFixture()
	a := newDocumentaryAnswer("proposition")
	if !c.completeCampaignVideo(&a, q, hit) || a.State != "documente" || len(a.Results) != 1 || a.Results[0].Sources[0] != hit.Sources[0] {
		t.Fatalf("missing evidence: %v", a)
	}
	for name, change := range map[string]func(*snapshot, *debateQuery, *answerItem){
		"candidate": func(_ *snapshot, q *debateQuery, _ *answerItem) { q.person.ID = "other" },
		"author":    func(_ *snapshot, _ *debateQuery, h *answerItem) { h.Author = "Parti" },
		"edition":   func(_ *snapshot, _ *debateQuery, h *answerItem) { h.Version = "projet-v2" },
		"summary":   func(_ *snapshot, _ *debateQuery, h *answerItem) { h.Summary += " En septembre." },
		"cue": func(_ *snapshot, _ *debateQuery, h *answerItem) {
			h.Sources[0].URL = "https://www.youtube.com/watch?v=abcdefghijk&t=900s"
		},
		"video": func(_ *snapshot, _ *debateQuery, h *answerItem) {
			h.Sources[0].URL = "https://www.youtube.com/watch?v=aBCDEFGHIJK&t=90s"
		},
		"passage": func(_ *snapshot, _ *debateQuery, h *answerItem) { h.Sources[0].Passage = "1:30 à 2:10 · Autre objet" },
		"archive": func(_ *snapshot, q *debateQuery, _ *answerItem) { q.person.WithdrawnOn = "2026-11-01" },
		"missing source": func(c *snapshot, _ *debateQuery, _ *answerItem) {
			c.Measures[0].SourceRefs = append(c.Measures[0].SourceRefs, reference{SourceID: "absent", Locator: "p. 10"})
		},
		"superseded":  func(c *snapshot, _ *debateQuery, _ *answerItem) { c.Measures[0].Revision++ },
		"translation": func(_ *snapshot, q *debateQuery, _ *answerItem) { q.language = "en" },
	} {
		t.Run(name, func(t *testing.T) {
			c, q, h := campaignVideoFixture()
			change(c, &q, &h)
			a := newDocumentaryAnswer("proposition")
			if c.completeCampaignVideo(&a, q, h) || len(a.Results) > 0 {
				t.Fatal("promoted an unsupported answer")
			}
		})
	}
}

func TestCampaignVideoUnverifiedQualifiers(t *testing.T) {
	c, q, h := campaignVideoFixture()
	for _, suffix := range []string{" en martinique", " en 2030", " seulement", " sauf les ecoles privees", " avant les elections", " si les enseignants acceptent", " sans frais", " et a quel prix", " apres sa victoire", " uniquement en zone rurale"} {
		question := q
		question.topic += suffix
		if campaignQuestionCovered(question, h, englishItemPresentation{}, "") {
			t.Errorf("accepted %q", suffix)
		}
	}
	for _, reason := range []string{"passages_contradictoires", "passages_a_preciser", "financement_non_documente"} {
		a := newDocumentaryAnswer("proposition")
		a.describe("partiel", reason, "")
		if err := c.recoverDebatePassage(t.Context(), &a, q); err != nil || len(a.Results) > 0 || a.Reason != reason {
			t.Errorf("lost %q", reason)
		}
	}
}

func TestCampaignVideoRequiresDatedEvidence(t *testing.T) {
	_, q, h := campaignVideoFixture()
	q.topic = "quel changement pour la production d electricite a l horizon 2040"
	h.Title = "Doubler la production d’électricité d’ici à 2040"
	h.Summary = "Bilan et calendrier"
	h.Sources[0].Passage = "4:10 à 4:35 · Doublement d’ici à 2040"
	if !campaignQuestionCovered(q, h, englishItemPresentation{}, "") {
		t.Fatal("missing supported target")
	}
	h.Sources[0].Passage = "4:10 à 4:35 · Entretien en 2040"
	if campaignQuestionCovered(q, h, englishItemPresentation{}, "") {
		t.Fatal("interview date is not a deadline")
	}
	h.Sources[0].Passage = "4:10 à 4:35 · Doublement d’ici à 2040"
	h.Title = strings.Replace(h.Title, "2040", "2035", 1)
	if campaignQuestionCovered(q, h, englishItemPresentation{}, "") {
		t.Fatal("conflicting deadlines")
	}
}

func TestCampaignVideoSupplementRequiresConsistentEdition(t *testing.T) {
	c, q, hit := campaignVideoFixture()
	m := &c.Measures[0]
	m.Revision = 2
	m.Checked = "2026-10-22"
	m.Description += " Les écoles maternelles sont incluses."
	complement := source{ID: "precision", Title: "Précisions", Checked: m.Checked, URL: site + "/sources/"}
	c.bySource[complement.ID] = complement
	m.SourceRefs = append(m.SourceRefs, reference{SourceID: complement.ID, Locator: "Page 5"})
	v := edition{ID: m.ID + "-v2", MeasureID: m.ID, Number: 2, Author: m.DisplayAuthor, Snapshot: *m}
	c.history[m.ID] = append(c.history[m.ID], v)
	if item, ok := c.campaignVideoRecord(q, hit); !ok || item.Version != v.ID || item.Summary != m.Description || len(item.Sources) != 2 || item.Sources[0].ID != hit.Sources[0].ID {
		t.Fatal("missing source or update")
	}
	for _, change := range []func(*edition){
		func(e *edition) { e.ID = "wrong-v2" },
		func(e *edition) { e.Author = "Autre auteur" },
		func(e *edition) { e.Snapshot.Description = "Autre description" },
		func(e *edition) { e.Snapshot.SourceRefs = e.Snapshot.SourceRefs[:1] },
		func(e *edition) { e.Snapshot.Scope = "parti" },
	} {
		bad := v
		change(&bad)
		c.history[m.ID][1] = bad
		if _, ok := c.campaignVideoRecord(q, hit); ok {
			t.Errorf("inconsistent revision %s", bad.ID)
		}
	}
}

func TestCampaignVideoKeepsDistinctRoles(t *testing.T) {
	for _, tc := range []struct{ q, text string }{
		{"quelle ecole veut elle ouvrir pour soigner les enfants malades", "creer un hopital pediatrique pour les enfants dans le futur etablissement"},
		{"how would he repurpose empty military barracks to house pupils", "convert empty barracks into student housing"},
		{"a qui confierait il les travaux de renovation des ecoles", "les travaux de renovation des ecoles sont annonces"},
		{"what would the government do without a confidence vote", "a confidence vote for the government"},
		{"how much would a minimum wage rise cost", "minimum wage rise and its cost"},
		{"quel regime remplacerait la republique en espagne", "remplacer la republique par une monarchie"},
	} {
		item := answerItem{Title: tc.text, Sources: []answerSource{{Passage: "1:10 à 1:55"}}}
		if campaignQuestionCovered(debateQuery{topic: tc.q}, item, englishItemPresentation{}, "") {
			t.Errorf("unsupported: %s", tc.q)
		}
	}
}

func TestCampaignVideoCaveatsAreNotEvidence(t *testing.T) {
	item := answerItem{Title: "Rénover les bâtiments scolaires", Summary: "Elle ne précise pas les critères de sélection. Les travaux dureraient trois ans."}
	en := englishItemPresentation{Title: "Renovate school buildings", Summary: "She gives no selection criteria. Work would take three years."}
	for _, tc := range []struct {
		translation     englishItemPresentation
		absent, present string
	}{
		{englishItemPresentation{}, "criteres", "trois ans"},
		{en, "criteria", "three years"},
	} {
		got := campaignAssertions(item, tc.translation)
		if answerHas(got, tc.absent) || !answerHas(got, tc.present) {
			t.Errorf("evidence: %s", got)
		}
	}
}

func TestCampaignVideoRequestedDetail(t *testing.T) {
	for _, tc := range []struct{ q, title, summary string }{
		{"quels criteres pour le concours", "Organiser un concours", "Il ne précise pas les critères."},
		{"which criteria for admission", "University admission", "She gives no criteria for admission."},
		{"quels ministres seraient nommes", "Nommer douze ministres", "Le calendrier est annoncé."},
		{"which ministers would he name", "Appoint fourteen ministers", "Composition of the cabinet."},
		{"quel salaire pour les cadres", "Relever le salaire", "La mesure vise les non-cadres."},
	} {
		item := answerItem{Title: tc.title, Summary: tc.summary}
		if !campaignUnsupportedDetail(tc.q, item, englishItemPresentation{}) {
			t.Errorf("certified: %s", tc.q)
		}
	}
}

func TestCampaignVideoNetPayNotMonthlyGain(t *testing.T) {
	item := answerItem{Title: "Cible de 1 800 euros nets par mois", Sources: []answerSource{{ID: "clip", Passage: "1:10 · Gain au SMIC"}}}
	en := englishItemPresentation{Title: "Target €1,800 a month", Summary: "After payroll deductions."}
	if campaignMonthlyPay(item, en) {
		t.Fatal("interview alone is not sufficient")
	}
	item.Sources = append(item.Sources, answerSource{ID: "plan", Passage: "Engagement salarial"})
	if !campaignMonthlyPay(item, en) {
		t.Fatal("missing salary target")
	}
	en.Title = "Target minimum wage"
	if campaignMonthlyPay(item, en) {
		t.Fatal("missing amount in translation")
	}
}
