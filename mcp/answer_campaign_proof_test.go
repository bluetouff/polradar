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
