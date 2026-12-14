package main

import (
	"encoding/json"
	"slices"
	"testing"
)

func TestRetrievalFactMatchesDocumentedDays(t *testing.T) {
	for _, test := range []struct {
		name, date, period, itemDate, kind string
		want                               bool
	}{
		{"inside", "2025-11-18", "2025-11-16 – 2025-11-20", "", "", true},
		{"first day", "2025-11-16", "2025-11-16 – 2025-11-20", "", "", true},
		{"last day", "2025-11-20", "2025-11-16 – 2025-11-20", "", "", true},
		{"outside", "2025-11-21", "2025-11-16 – 2025-11-20", "", "", false},
		{"across months", "2025-03-01", "2025-02-27 – 2025-03-02", "", "", true},
		{"across years", "2026-01-01", "2025-12-29 – 2026-01-02", "", "", true},
		{"invalid interval", "2025-11-16", "2025-11-20 – 2025-11-16", "", "", false},
		{"invalid day", "2025-11-31", "2025-11-31", "", "", false},
		{"unstructured duration", "2025-11-16", "À compter d’environ 2025-11-16", "", "", false},
		{"quarter is not a daily reading", "2025-11-16", "2025-Q4", "", "", false},
		{"consultation is not evidence time", "2025-11-16", "", "2025-11-16", "consultation", false},
		{"publication is not the measured period", "2025-11-22", "2025-11-16 – 2025-11-20", "2025-11-22", "publication", false},
	} {
		t.Run(test.name, func(t *testing.T) {
			query := retrievalQuery{dates: []string{test.date}}
			item := answerItem{Date: test.itemDate, Kind: test.kind}
			fact := answerFact{Value: "12", Unit: "personnes", Period: test.period}
			if got := query.matchesFactDate(item, fact); got != test.want {
				t.Fatalf("matchesFactDate = %t, want %t", got, test.want)
			}
		})
	}
}

func TestPollDateCanFallInsideFieldwork(t *testing.T) {
	row := record{
		"fieldworkStart": json.RawMessage(`"2025-11-16"`),
		"fieldworkEnd":   json.RawMessage(`"2025-11-20"`),
		"published":      json.RawMessage(`"2025-11-22"`),
	}
	for _, date := range []string{"2025-11-16", "2025-11-18", "2025-11-20", "2025-11-22"} {
		if !pollDate(row, date) {
			t.Errorf("survey was not found on %s", date)
		}
	}
	for _, date := range []string{"2025-11-21", "2025-11-31", "2025-12-01"} {
		if pollDate(row, date) {
			t.Errorf("survey was incorrectly found on %s", date)
		}
	}
}

func TestPollDatesKeepPublicationSeparateFromFieldwork(t *testing.T) {
	row := record{
		"fieldworkStart": json.RawMessage(`"2025-11-29"`),
		"fieldworkEnd":   json.RawMessage(`"2025-12-02"`),
		"published":      json.RawMessage(`"2025-12-03"`),
	}
	for _, test := range []struct {
		name, question string
		count          int
		valid, match   bool
	}{
		{"each date in scope", "Terrain le 30 novembre 2025, publié le 3 décembre 2025", 2, true, true},
		{"ISO alternative", "Terrain le 2025-11-30, publié le 2025-12-03", 2, true, true},
		{"different semantics same day", "Terrain le 3 décembre 2025, publié le 3 décembre 2025", 2, true, false},
		{"terrain day is not publication", "Enquête publiée le 2 décembre 2025", 1, true, false},
		{"invalid calendar date", "Sondage publié le 31 novembre 2025", 0, false, false},
		{"future out of range", "Terrain le 5 janvier 2030", 1, true, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			dates, valid := pollDateConstraints(test.question, pollDateUnqualified)
			match := valid && !slices.ContainsFunc(dates, func(date pollDateConstraint) bool { return !date.matches(row) })
			if valid != test.valid || len(dates) != test.count || match != test.match {
				t.Fatalf("got dates=%+v valid=%t match=%t", dates, valid, match)
			}
		})
	}
	row["published"] = json.RawMessage(`"2025-12-02"`)
	if !(pollDateConstraint{"2025-12-02", pollDatePublication}).matches(row) ||
		!(pollDateConstraint{"2025-12-02", pollDateFieldwork}).matches(row) {
		t.Fatal("both conditions should hold when publication really was on the last survey day")
	}
	if !pollPeriodMatches(row, "2025-11", true) || !pollPeriodMatches(row, "2025-12", true) ||
		pollPeriodMatches(row, "2025-11", false) || !pollPeriodMatches(row, "2025-Q4", false) ||
		pollPeriodMatches(row, "2026-Q1", true) {
		t.Fatal("survey overlap or publication granularity was lost")
	}
}

func TestExactDayNeverFallsBackToAggregate(t *testing.T) {
	row := record{
		"frequency":    json.RawMessage(`"M"`),
		"observations": json.RawMessage(`[["2025-11", "17", ""], ["2025-12", "21", ""]]`),
		"latest":       json.RawMessage(`["2025-12", "21", ""]`),
	}
	for _, test := range []struct {
		question, period string
		valid            bool
		observations     int
	}{
		{"Valeur en novembre 2025", "2025-11", true, 1},
		{"Valeur au 18 novembre 2025", "2025-11-18", true, 0},
		{"Valeur au 2025-11-18", "2025-11-18", true, 0},
		{"Valeur au 31 novembre 2025", "", false, 0},
		{"Valeur en 2025-13", "2025-13", false, 0},
		{"Valeur en 2025-Q5", "2025-Q5", false, 0},
		{"Valeurs en novembre 2025 et décembre 2025", "", false, 0},
		{"Valeurs en 2025-11 et 2025-12", "", false, 0},
		{"Valeurs en 2025-Q3 et 2025-Q4", "", false, 0},
		{"Valeurs en 2024 ou 2025", "", false, 0},
		{"Valeur en novembre 2025 (2025-11)", "2025-11", true, 1},
		{"Valeur en janvier 2026", "2026-01", true, 0},
		{"Valeur en 2025", "2025", true, 0},
	} {
		t.Run(test.question, func(t *testing.T) {
			period, valid := economicObservationPeriod(test.question)
			if period != test.period || valid != test.valid {
				t.Fatalf("got period=%q valid=%t", period, valid)
			}
			if !valid {
				return
			}
			item := answerItem{Sources: []answerSource{{ID: "registre"}}}
			if err := addSeriesObservation(&item, row, period); err != nil || len(item.Facts) != test.observations {
				t.Fatalf("observations=%+v err=%v", item.Facts, err)
			}
		})
	}
}

func TestDatedLawDoesNotPresentCurrentRules(t *testing.T) {
	c := &snapshot{}
	result, _, err := c.answer(answerArgs{Question: "Quel droit en vigueur pour les retraites au 1er janvier 2024 ?"})
	if err != nil {
		t.Fatal(err)
	}
	answer := result.(documentaryAnswer)
	if answer.Intent != "juridique" || answer.Reason != "date_droit_non_documentee" || len(answer.Results) != 0 {
		t.Fatalf("historical legal validity must be explicit, got %+v", answer)
	}
}

func TestConsecutiveQuarterChangeUsesPublishedSeries(t *testing.T) {
	for _, tc := range []struct{ q, period string }{
		{"Variation entre les premier et deuxième trimestres 2025", "2025-Q2"},
		{"Comment a évolué la production entre les 3e et 4e trimestres de 2024 ?", "2024-Q4"},
		{"Variation entre les premier et troisième trimestres 2025", ""},
		{"Variation entre les deuxième et deuxième trimestres 2025", ""},
		{"Variation sur un an entre les premier et deuxième trimestres 2025", ""},
		{"Évolution entre les premier et deuxième trimestres 2025 et 2026", ""},
		{"Niveaux entre les premier et deuxième trimestres 2025", ""},
	} {
		topic, period, ok := consecutiveQuarterChange(normalize(tc.q))
		if period != tc.period || ok != (period != "") {
			t.Errorf("%s : %s", tc.q, period)
		}
		if ok {
			row := record{"description": json.RawMessage(`"Variation sur un an"`)}
			if seriesMatchesRequestedScope(topic, row) {
				t.Error("glissement annuel retenu")
			}
			row["description"] = json.RawMessage(`"Variation par rapport au trimestre précédent"`)
			if !seriesMatchesRequestedScope(topic, row) {
				t.Error("variation trimestrielle écartée")
			}
		}
	}
}
