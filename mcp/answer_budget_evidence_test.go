package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestBudgetVersionPeriodAndAttribution(t *testing.T) {
	const row = `{"id":"forets","label":"Plantation de haies rurales","status":"reliee","origin":"annonce","scope":"campagne","currency":"EUR","kind":"depense","period":"non-precise","horizon":"Non précisé","approximate":true,"euros":2300000,"estimator":"Candidature exemple","source":"dossier","locator":"Section 4","publicScope":"Territoires pilotes","targets":[{"measureId":"haies","versionId":"haies-v1","number":1,"author":"Candidature exemple"}]}`
	c := passageSnapshot(passageMeasure("haies", reference{SourceID: "dossier"}))
	c.root = t.TempDir()
	c.contract = &dataContract{Collections: map[string]int{"budgets": dataMajor}}
	c.byID = map[string]int{"haies": 0}
	c.Measures[0].Revision = 2
	c.history["haies"] = []edition{{ID: "haies-v2", Author: passageCandidate.Name, Number: 2}, {ID: "haies-v1", Author: passageCandidate.Name, Number: 1}}
	dir := filepath.Join(c.root, "api")
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	query := func(text, entry string) documentaryAnswer {
		t.Helper()
		if err := os.WriteFile(filepath.Join(dir, "budgets-programmes.json"), []byte(`{"entries":[`+entry+`]}`), 0600); err != nil {
			t.Fatal(err)
		}
		answer := newDocumentaryAnswer("proposition")
		if err := c.recoverBudgetEvidence(&answer, text, normalize(text), []candidate{passageCandidate}); err != nil {
			t.Fatal(err)
		}
		answer.bindFactCitations()
		return answer
	}
	const topic = "Quel budget pour la plantation de haies rurales ?"
	a := query(topic, row)
	if len(a.Results) != 1 || a.Results[0].Version != "haies-v1" || len(a.Results[0].Facts) != 1 {
		t.Fatalf("version du budget perdue : %+v", a)
	}
	f := a.Results[0].Facts[0]
	if f.Value != "2300000" || f.Unit != "€" || !strings.Contains(f.Period, "non-precise") || f.Condition != "Territoires pilotes" || !strings.Contains(f.Label, "approximative") || f.URLSource != "https://preuves.example/dossier" {
		t.Fatalf("montant sans périmètre : %+v", f)
	}
	for _, q := range []string{"Quel montant par an pour la plantation de haies rurales ?", "Quel montant pour la plantation de haies urbaines ?", "Quel budget par habitant pour la plantation de haies rurales ?"} {
		if len(query(q, row).Results) > 0 {
			t.Errorf("périmètre extrapolé %q", q)
		}
	}
	for _, bad := range []string{row + "," + row, strings.Replace(row, "EUR", "USD", 1), strings.Replace(row, "v1", "v5", 1), strings.Replace(row, "2300000", "null", 1), strings.Replace(row, "Candidature exemple", "Autre auteur", 1), strings.Replace(row, "dossier", "absent", 1)} {
		if len(query(topic, bad).Results) > 0 {
			t.Error("budget ambigu ou sans référence retenu")
		}
	}
}
