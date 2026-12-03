package main

import (
	"encoding/json"
	"testing"
	"time"
)

func TestLawEvidenceKeepsOfficialEditionAndFragment(t *testing.T) {
	const base = "https://example.org/code?version=1"
	const id = "code"
	c := snapshot{bySource: map[string]source{id: {ID: id, URL: base, Title: "Code de l’administration"}}}
	row := record{"id": json.RawMessage(`"cas"`), "page": json.RawMessage(`"https://polradar.fr/numerique/ce-qui-changerait/cas/"`),
		"section": json.RawMessage(`"administration"`), "title": json.RawMessage(`"Démarches"`), "checked": json.RawMessage(`"2026-11-23"`)}
	deadline := &lawFact{Kind: "delai", Label: "Délai de transmission", Value: "14", Unit: "jours", Basis: "Sous réserve d’une demande complète."}
	rule := lawRule{Title: "Transmission de la demande", Body: "La transmission dépend de la procédure indiquée.", Refs: []lawReference{
		{SourceID: id, Label: "Article 1", URL: base + "#article-1", Fact: deadline},
		{SourceID: id, Label: "Article 2", URL: base + "#article-2", Fact: &lawFact{Kind: "option", Label: "Mode de réponse", Value: "courrier", Basis: "Sur demande de la personne."}},
		{SourceID: id, Label: "Autre édition", URL: "https://example.org/code?version=2#article-1", Fact: deadline},
	}}
	item := c.lawRuleEvidence("cas-1", row, rule, lawReference.structuredFact, true)
	answer := documentaryAnswer{Results: []answerItem{item}}
	answer.bindFactCitations()
	item = answer.Results[0]
	if len(item.Sources) != 2 || len(item.Facts) != 2 || item.Date != "2026-11-23" || item.Kind != "consultation" {
		t.Fatalf("preuves ou édition inattendues : %+v", item)
	}
	for i, want := range []string{base + "#article-1", base + "#article-2"} {
		if fact := item.Facts[i]; fact.URLSource != want || fact.ValeurCitable == "" {
			t.Errorf("fait mal relié à son passage : %+v", fact)
		}
	}
	if item.Facts[0].Basis != deadline.Basis || item.Facts[0].ValeurCitable != "14 jours" {
		t.Fatalf("délai ou condition altérés : %+v", item.Facts[0])
	}
	invalid := rule
	invalid.Refs = rule.Refs[2:]
	if item := c.lawRuleEvidence("cas-1", row, invalid, lawReference.structuredFact, true); len(item.Sources) != 0 || len(item.Facts) != 0 {
		t.Fatalf("une autre édition a donné lieu à une citation : %+v", item)
	}
}

func TestPublishedLawEvidenceEditorialAndPrimarySources(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.contract.major("droit") != dataMajor || c.commit == answerLegacyCommit {
		t.Skip("édition sans dossier juridique compatible")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	out := answerThroughTransports(t, h, "Quel est le droit en vigueur sur le chiffrement ?", c.commit)
	const page = site + "/numerique/ce-qui-changerait/#law-current"
	expectComparisonFields(t, out.Data, map[string]any{
		"/etat":                             "documente",
		"/resultats/0/chiffres/0/libelle":   "Synthèse publiée par Polradar",
		"/resultats/0/chiffres/0/urlSource": page,
		"/resultats/0/typeDate":             "consultation",
		"/resultats/0/sources/0/url":        "https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000006421577/",
	})
	excerpt, _ := answerAt(out.Data, "/resultats/0/chiffres/0/valeurCitable")
	summary, _ := answerAt(out.Data, "/resultats/0/resume")
	if excerpt == nil || excerpt != summary {
		t.Fatal("le passage doit reprendre exactement la synthèse publiée")
	}
	ref := answerThroughTransports(t, h, "Quel article de la LCEN Polradar cite-t-il en premier dans la fiche du droit d’utiliser le chiffrement ?", c.commit)
	expectComparisonFields(t, ref.Data, map[string]any{
		"/resultats/0/chiffres/0/valeurCitable": "LCEN, art. 30 I",
		"/resultats/0/chiffres/0/urlSource":     "https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000006421577/",
	})
}

func TestPublishedLawEvidenceSharesStructuredFacts(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	if c.contract.major("droit") != dataMajor || c.commit == answerLegacyCommit {
		t.Skip("édition sans dossier juridique compatible")
	}
	rows, err := c.answerRecords("droit")
	if err != nil {
		t.Fatal(err)
	}
	for _, row := range rows {
		if row.str("id") != "signalement-cyber" {
			continue
		}
		answer := newDocumentaryAnswer("juridique")
		if err := c.answerLaw(&answer, normalize(row.str("title"))); err != nil || answer.State != "documente" {
			t.Fatalf("dossier juridique non résolu : %v, %s", err, answer.State)
		}
		var indexed []answerItem
		c.appendRetrievalLaw(row, func(_ string, item answerItem, _ ...string) { indexed = append(indexed, item) })
		for i, item := range answer.Results {
			for j, fact := range item.Facts {
				if fact.Label != "Délai visé à compter de la prise de connaissance" {
					continue
				}
				if i >= len(indexed) || j >= len(indexed[i].Facts) || indexed[i].ID != item.ID || indexed[i].Facts[j] != fact || fact.URLSource == "" {
					t.Fatalf("le fait du dossier et son entrée de recherche divergent : %+v", fact)
				}
				return
			}
		}
		break
	}
	t.Fatal("le fait structuré attendu manque dans l’édition")
}
