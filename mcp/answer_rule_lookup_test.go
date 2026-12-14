package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDocumentedRuleNeedsUniqueReference(t *testing.T) {
	c := passageSnapshot(passageMeasure("local", reference{SourceID: "loi"}))
	c.root = t.TempDir()
	c.contract = &dataContract{Collections: map[string]int{"droit": dataMajor}}
	dir := filepath.Join(c.root, "api", "documentation")
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	const row = `{"id":"maritime","page":"/droit/ports/","rules":[{"title":"Registre maritime","body":"Le préfet désigne les gardiens du phare.","refs":[{"label":"Loi du 8 mars 2023, art. 6","sourceId":"loi","url":"https://preuves.example/loi#art6"}]}]}`
	lookup := func(question, entry string) bool {
		t.Helper()
		if err := os.WriteFile(filepath.Join(dir, "droit.json"), []byte(`{"items":[`+entry+`]}`), 0600); err != nil {
			t.Fatal(err)
		}
		a, ok, err := c.specificLawRule(question, normalize(question))
		if err != nil {
			t.Fatal(err)
		}
		if ok {
			if len(a.Results) != 1 || len(a.Results[0].Facts) != 1 {
				t.Fatalf("règle sans preuve : %+v", a)
			}
			f := a.Results[0].Facts[0]
			if f.Value != "Le préfet" || f.URLSource != "https://preuves.example/loi#art6" {
				t.Fatalf("preuve mal attribuée : %+v", f)
			}
		}
		return ok
	}
	q := "Qui désigne les gardiens du phare selon la loi du 8 mars 2023 ?"
	if !lookup(q, row) {
		t.Fatal("règle documentée non retrouvée")
	}
	for _, bad := range []string{strings.Replace(q, "2023", "2024", 1), strings.Replace(q, "phare", "port", 1), strings.Replace(q, "la loi", "l’article 8 de la loi", 1)} {
		if lookup(bad, row) {
			t.Errorf("périmètre inventé %s", bad)
		}
	}
	for _, bad := range []string{row + "," + row, strings.Replace(row, "/loi#", "/autre#", 1), strings.Replace(row, "désigne", "ne désigne pas", 1)} {
		if lookup(q, bad) {
			t.Error("référence ambiguë ou invalide")
		}
	}
}

func TestLawThresholdRejectsConflictingPassages(t *testing.T) {
	rule := lawRule{Title: "Installation", Body: "La déclaration est obligatoire à partir de 37 kW de puissance.", Refs: []lawReference{{SourceID: "texte"}}}
	f, ok := ruleLookupFact(rule, "a partir de quelle puissance")
	if !ok || f.Value != "37" || f.Unit != "kW" || f.Condition == "" {
		t.Fatal(f)
	}
	if f.Label != "Seuil de puissance" {
		t.Fatal(f.Label)
	}
	if _, ok := ruleLookupFact(rule, "quelle puissance installee"); ok {
		t.Fatal("portée technique absente de la règle")
	}
	installed := rule
	installed.Body = strings.Replace(rule.Body, "puissance.", "puissance installée.", 1)
	if x, ok := ruleLookupFact(installed, "quelle puissance installee"); !ok || x.Label != "Seuil de puissance installée" {
		t.Fatal("puissance installée explicite")
	}
	rule.Body += " L’autre régime intervient à partir de 95 kW de puissance."
	if _, ok := ruleLookupFact(rule, "a partir de quelle puissance"); ok {
		t.Fatal("seuil choisi malgré deux bases")
	}
}
