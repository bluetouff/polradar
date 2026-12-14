package main

import (
	"encoding/json"
	"testing"
)

func TestRecoverQuantitativeEvidence(t *testing.T) {
	ref := passageFixture("mairie", "ateliers ruraux", "Durée du prêt", "6", "Par dossier")
	ref.Fact.Unit, ref.Fact.Condition = "semaines", "Après inscription"
	m := passageMeasure("materiel", ref)
	m.Title = "Prêter du matériel aux ateliers ruraux"
	other := passageMeasure("bus", ref)
	other.Title = "Former les conducteurs de bus"
	answer := func(topic string, measures ...measure) documentaryAnswer {
		out := newDocumentaryAnswer("proposition")
		out.finish(0, "")
		passageSnapshot(measures...).recoverMetricEvidence(&out, topic, normalize(topic), []candidate{passageCandidate})
		out.bindFactCitations()
		return out
	}
	for _, rows := range [][]measure{{other, m}, {m, other}} {
		for _, q := range []string{"Pour combien de semaines les ateliers ruraux auraient-ils du matériel ?", "Quelle durée pour le matériel des ateliers ruraux ?"} {
			result := answer(q, rows...)
			if len(result.Results) != 1 || result.Results[0].ID != m.ID || len(result.Results[0].Facts) != 1 {
				t.Fatalf("%s : %+v", q, result)
			}
			fact := result.Results[0].Facts[0]
			if fact.Condition != ref.Fact.Condition || fact.Basis != ref.Fact.Basis || fact.ValeurCitable != "6 semaines" || fact.URLSource != "https://preuves.example/mairie#page=1" {
				t.Fatalf("preuve incomplète %+v", fact)
			}
		}
	}
	for _, q := range []string{"Combien de jours pour les ateliers ruraux ?", "Quel montant pour les ateliers ruraux ?", "Quelle durée pour les ateliers ruraux en 2008 ?", "Quelle durée pour les ateliers ruraux sans inscription ?", "Quel pourcentage pour les ateliers ruraux ?", "Quelle durée pour les ateliers urbains ?"} {
		if len(answer(q, m).Results) > 0 {
			t.Errorf("périmètre absent %s", q)
		}
	}
	conflict := m
	conflict.ID = "autre"
	conflictingRef := ref
	conflictingFact := *ref.Fact
	conflictingFact.Value = "7"
	conflictingRef.Fact = &conflictingFact
	conflict.SourceRefs = []reference{conflictingRef}
	collective := m
	collective.Scope = "parti"
	missing := m
	missing.SourceRefs = []reference{{SourceID: "mairie", Fact: ref.Fact}}
	question := "Quelle durée pour les ateliers ruraux ?"
	for _, rows := range [][]measure{{m, conflict}, {conflict, m}, {collective}, {missing}} {
		if len(answer(question, rows...).Results) > 0 {
			t.Fatal("preuve ambiguë ou non attribuable")
		}
	}
}

func TestObservationRequiresDefinitionAndFrequency(t *testing.T) {
	var series []record
	if err := json.Unmarshal([]byte(`[{"title":"Taux de chômage","description":"Population active, définition du BIT","frequency":"M","unit":"%"},{"title":"Chômage des jeunes","description":"Moins de 25 ans","frequency":"M","unit":"%"}]`), &series); err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct {
		q, period string
		count     int
	}{
		{"taux de chomage definition bit", "2025-02", 1},
		{"chomage des jeunes", "2025-02", 1},
		{"chomage des jeunes", "2025-Q2", 0},
		{"chomage des femmes", "2025-02", 0},
		{"chomage", "2025-02", 2},
		{"chomage des jeunes en euros", "2025-02", 0},
		{"chomage des jeunes", "", 0},
	} {
		if n := len(definedObservationSeries(series, test.q, test.period)); n != test.count {
			t.Errorf("%s %s : %d", test.q, test.period, n)
		}
	}
}

func TestJointScenarioAndResultDocument(t *testing.T) {
	people := []candidate{{ID: "a"}, {ID: "b"}}
	if !jointPollScenario("duel et part sans intention de vote", people) || jointPollScenario("avec ou sans", people) {
		t.Fatal("périmètre du duel")
	}
	var row record
	if err := json.Unmarshal([]byte(`{"noticeRole":"methodologie","resultSource":"rapport","resultPage":7,"results":[{"id":"a"}]}`), &row); err != nil {
		t.Fatal(err)
	}
	if retrievalPollScenarioIncludes(row, people) {
		t.Fatal("adversaire absent")
	}
	c := &snapshot{bySource: map[string]source{"rapport": {ID: "rapport", Title: "Rapport", URL: "https://example.org/rapport.pdf"}}}
	notice := answerSource{ID: "methode", URL: "https://example.org/methode.pdf"}
	if s := c.pollResultSource(row, notice); s.URL != "https://example.org/rapport.pdf#page=7" {
		t.Fatal(s)
	}
	delete(row, "resultPage")
	if s := c.pollResultSource(row, notice); s.URL != "" {
		t.Fatal("page de méthode utilisée pour un score")
	}
}

func TestCompareTwoMetricsKeepsSignaturesAndConditions(t *testing.T) {
	a := candidate{ID: "a", Name: "Exemple A", Party: "Collectif orange"}
	b := candidate{ID: "b", Name: "Exemple B", Party: "Collectif violet"}
	proposal := func(p candidate, value string) measure {
		ref := passageFixture(p.ID, "ajustement", "Hausse des primes", value, "En moyenne")
		ref.Fact.Unit, ref.Fact.Condition = "%", "Sous condition de présence"
		m := passageMeasure(p.ID, ref)
		m.Title = "Hausse des primes hospitalières"
		m.Candidate, m.Scope, m.DisplayAuthor = p.ID, "parti", "Document de parti"
		return m
	}
	one, two := proposal(a, "4"), proposal(b, "7")
	query := func(ms []measure, wrongAuthor bool) documentaryAnswer {
		c := passageSnapshot(ms...)
		c.Candidates = []candidate{b, a}
		c.DocumentAuthors = map[string]documentAuthor{"a": {Author: a.Party, Locator: "Préambule"}, "b": {Author: b.Party, Locator: "Couverture"}}
		if wrongAuthor {
			delete(c.DocumentAuthors, "b")
		}
		out := newDocumentaryAnswer("comparaison")
		q := "Pour les primes hospitalières, quels pourcentages de hausse chez Collectif orange et Collectif violet ?"
		c.recoverMetricComparison(&out, q, normalize(q), nil)
		out.bindFactCitations()
		return out
	}
	for _, ms := range [][]measure{{two, one}, {one, two}} {
		out := query(ms, false)
		if len(out.Results) != 2 || out.Results[0].Author != a.Party || out.Results[1].Author != b.Party || out.Results[0].Person != "" || out.Results[0].Facts[0].ValeurCitable != "4 %" || out.Results[1].Facts[0].Condition == "" || out.Results[1].Facts[0].URLSource != "https://preuves.example/b#page=1" {
			t.Fatalf("attribution incorrecte %+v", out)
		}
		if len(query(ms, true).Results) > 0 {
			t.Fatal("attribution de parti sans signature")
		}
	}
	if len(query([]measure{one, two, two}, false).Results) > 0 {
		t.Fatal("comparaison avec un côté ambigu")
	}
}
