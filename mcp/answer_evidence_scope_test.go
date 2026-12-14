package main

import (
	"net/url"
	"slices"
	"strings"
	"testing"
)

func TestMinimumAgeKeepsPopulationAndCitation(t *testing.T) {
	source := answerSource{ID: "rapport", URL: "https://example.org/rapport#page=5", Passage: "Page 5"}
	facts := []answerFact{
		{Label: "Âge minimum requis pour les apprentis", Value: "22", Unit: "ans", Condition: "Sous réserve de résidence", SourceID: "rapport"},
		{Label: "Âge minimal pour les salariés", Value: "24", Unit: "ans", SourceID: "rapport"},
		{Label: "Durée minimale pour les salariés", Value: "4", Unit: "ans", SourceID: "rapport"},
	}
	for _, format := range []string{"court", "dossier"} {
		a := newDocumentaryAnswer("proposition")
		a.Results = []answerItem{{ID: "aide", Sources: []answerSource{source}, Facts: facts}}
		wire, _, err := finalizeAnswer(a, format)
		if err != nil {
			t.Fatal(err)
		}
		got := wire.(documentaryAnswer).Results[0].Facts
		for i, want := range []string{"Dès 22 ans pour les apprentis", "Dès 24 ans pour les salariés", "4 ans"} {
			if got[i].ValeurCitable != want || got[i].URLSource != source.URL || got[i].Value != facts[i].Value || got[i].Condition != facts[i].Condition {
				t.Fatalf("fait %d dans %s : %+v", i, format, got[i])
			}
		}
	}
	if facts[0].ValeurCitable != "" {
		t.Fatal("modification des faits du corpus partagé")
	}
}

func TestExplicitDocumentGapRequiresUniqueSubjectAndSource(t *testing.T) {
	a := passageMeasure("navette", reference{SourceID: "rapport", Locator: "Section 4"})
	a.Title = "Financer les navettes littorales"
	a.Description = "Le programme réserve une enveloppe aux navettes littorales. Il ne chiffre pas ce montant."
	const q = "Quel montant réserve le programme aux navettes littorales ?"
	run := func(ms ...measure) *answerAbsence {
		c := passageSnapshot(ms...)
		r := newDocumentaryAnswer("proposition")
		r.finish(0, "")
		c.documentedQuantityGap(&r, passageCandidate, q, normalize(q))
		return r.Absence
	}
	got := run(a)
	if got == nil || got.Scope != "document" || got.Value != "Montant non chiffré" || got.SourceURL != "https://preuves.example/rapport" {
		t.Fatalf("absence explicite non rattachée : %+v", got)
	}
	b := a
	b.ID = "reprise"
	b.Description = "Le programme réserve une enveloppe de 75 euros aux navettes littorales."
	if run(a, b) != nil || run(b, a) != nil || run(b) != nil {
		t.Fatal("absence déduite d’un manque ou d’un document concurrent")
	}
	b = a
	b.SourceRefs = slices.Clone(b.SourceRefs)
	b.SourceRefs = append(b.SourceRefs, reference{SourceID: "annexe", Locator: "Section 9"})
	if run(b) != nil {
		t.Fatal("absence attribuée à une source ambiguë")
	}
}

func TestRemunerationFactorRequiresAgreementWithOriginal(t *testing.T) {
	for _, tc := range []struct{ title, original, want string }{
		{"Rémunérer triple les astreintes", "en rémunérant triple les astreintes", "3"},
		{"Payer double les permanences", "payer triple les permanences", ""},
		{"Payer double les permanences", "ne jamais payer double les permanences", ""},
		{"Sans payer double les permanences", "payer double les permanences", ""},
	} {
		got := archivedPayFactor(tc.title, reference{Fragment: ":~:text=" + url.PathEscape(tc.original)})
		if got != tc.want {
			t.Errorf("%q, %q : %q", tc.title, tc.original, got)
		}
	}
}

func TestTransitionalCeilingRequiresExplicitBoundary(t *testing.T) {
	ref := lawReference{SourceID: "reglement", Fact: &lawFact{Kind: "date-effet", Label: "Application du nouveau tarif", Value: "2029-03-01", Basis: "Redevance portuaire", Condition: "Jusqu’au 28 février 2029, les tarifs sont plafonnés aux frais de manutention. Les traversées gratuites sont exclues."}}
	f, ok := transitionalCeiling(ref, "2029-02-28")
	if !ok || f.Value != "frais de manutention" || f.Condition != ref.Fact.Condition || f.Period != "2029-02-28" {
		t.Fatalf("plafond et exceptions : %+v", f)
	}
	for _, day := range []string{"2028-02-28", "2029-03-01", "2029-02-31"} {
		if _, ok := transitionalCeiling(ref, day); ok {
			t.Errorf("validité extrapolée au %s", day)
		}
	}
	valid := ref.Fact.Condition
	ref.Fact.Condition = "Jusqu’au 28 février 2029, les tarifs ne sont pas plafonnés aux frais de manutention."
	if _, ok := transitionalCeiling(ref, "2029-02-28"); ok {
		t.Fatal("plafond issu d’une négation")
	}
	ref.Fact.Condition = valid
	ref.Fact.Value = "2028-03-01"
	if _, ok := transitionalCeiling(ref, "2029-02-28"); ok {
		t.Fatal("calendrier incohérent accepté")
	}
}

func TestDeclaredPercentageKeepsQuotedBasis(t *testing.T) {
	row := record{"id": []byte(`"essai"`), "unit": []byte(`"% des inscrits"`), "quote": []byte(`"la fréquentation représente 31,2 % des adhérents"`), "period": []byte(`"Exercice cité non précisé · comparaison disponible pour 2022"`)}
	f := declaredVerificationFact(row, "31.2")
	if f.ValeurCitable != "31,2 % des adhérents" || f.Period != "Exercice cité non précisé" || f.SourceID != "essai-statement" || f.Unit != "% des adhérents" {
		t.Fatalf("déclaration ou source transformée : %+v", f)
	}
	other := declaredVerificationFact(row, "41.2")
	if other.ValeurCitable != "" {
		t.Fatal("pourcentage d’une autre déclaration attribué")
	}
}

func TestCandidacyAndArchiveKeepSeparateScopes(t *testing.T) {
	person := passageCandidate
	person.WithdrawnOn = "2028-04-04"
	person.Status = "Candidature retirée"
	person.StatusSource = "retrait"
	m := passageMeasure("astreintes", reference{SourceID: "salaires", Locator: "Passage relatif aux gardes", Fragment: ":~:text=payer%20triple%20les%20astreintes"})
	m.Title = "Payer triple les astreintes nocturnes"
	m.Description = "La mesure concerne les astreintes nocturnes."
	c := passageSnapshot(m)
	c.Candidates = []candidate{person, {ID: "autre", Name: "Marie Duval"}}
	c.Meta.Edition = "2028-04-22"
	c.bySource["retrait"] = source{ID: "retrait", Title: "Communiqué", URL: "https://example.org/retrait"}
	second := "Dans sa proposition archivée, quel coefficient de rémunération vise les astreintes nocturnes ?"
	question := "Selon l’édition du 22 avril 2028, " + person.Name + " est-il toujours candidat ? "
	a, ok, err := c.scopedProgrammeParts(t.Context(), answerArgs{Question: question + second})
	if err != nil || !ok || len(a.Parts) != 2 || len(a.Results) != 2 {
		t.Fatalf("volets : %+v, %v", a, err)
	}
	if a.Parts[0].Kind != "candidature" || a.Results[0].Sources[0].ID != "retrait" || a.Parts[1].Kind != "proposition" || a.Results[1].Facts[0].SourceID != "salaires" || a.Results[1].Facts[0].Value != "3" {
		t.Fatal("mélange des personnes ou des pièces", a)
	}
	include, exclude := true, false
	constraints := &answerConstraints{Edition: c.Meta.Edition, Archives: &include}
	value, _, err := c.answer(answerArgs{Question: question + second, Constraints: constraints})
	if err != nil {
		t.Fatal(err)
	}
	dossier := value.(documentaryAnswer)
	if dossier.State != "documente" || dossier.Constraints != constraints || len(dossier.Parts) != 2 {
		t.Fatalf("l’édition et l’inclusion des archives doivent préserver le dossier : %+v", dossier)
	}
	factor := dossier.Results[1].Facts[0]
	if factor.ValeurCitable != "×3" || !strings.Contains(factor.Condition, "astreintes nocturnes") ||
		factor.URLSource != "https://preuves.example/salaires#:~:text=payer%20triple%20les%20astreintes" {
		t.Fatalf("multiplicateur, périmètre et preuve séparés : %+v", factor)
	}
	for _, bad := range []answerArgs{
		{Question: question + "Dans la proposition archivée de Marie Duval, quel coefficient de rémunération vise les astreintes nocturnes ?"},
		{Question: question + second, Constraints: &answerConstraints{Scope: "parti"}},
		{Question: question + second, Constraints: &answerConstraints{Edition: "2028-04-21", Archives: &include}},
		{Question: question + second, Constraints: &answerConstraints{Edition: c.Meta.Edition, Archives: &exclude}},
	} {
		if _, ok, _ := c.scopedProgrammeParts(t.Context(), bad); ok {
			t.Errorf("périmètre modifié : %q", bad.Question)
		}
	}
}

func TestOmissionRequiresExplicitLanguageInOneDocument(t *testing.T) {
	ref := reference{SourceID: "reunion", Locator: "Section 4", Fragment: "page=9"}
	m := passageMeasure("vergers", ref)
	m.Title = "Aide aux vergers municipaux"
	m.Description = "Le discours ne précise pas le taux de remboursement."
	const q = "Quel taux de remboursement annonce le discours pour les vergers municipaux ?"
	check := func(s string, ms ...measure) bool {
		a, ok := passageSnapshot(ms...).explicitFieldGap(s, normalize(s), passageCandidate)
		if ok && (a.Absence == nil || a.Absence.Value != "Taux non précisé" || a.Absence.SourceURL != "https://preuves.example/reunion#page=9" || a.State != "sans-resultat" || len(a.Results) > 0) {
			t.Fatalf("absence non qualifiée : %+v", a)
		}
		return ok
	}
	if !check(q, m) {
		t.Fatal("absence explicite non restituée")
	}
	if check(q, m, m) || check(strings.Replace(q, "taux", "taux et plafond", 1), m) || check(strings.Replace(q, "taux", "plafond", 1), m) || check(strings.Replace(q, "vergers", "parcs", 1), m) {
		t.Fatal("absence indûment étendue")
	}
	m.Description = "Le discours traite du remboursement."
	if check(q, m) {
		t.Fatal("le silence ne prouve pas une absence")
	}
}

func TestSinglePDFLocatorPreservesEvidence(t *testing.T) {
	const pdf = "https://preuves.example/dossier.pdf"
	for _, tc := range []struct{ locator, url, want string }{
		{"Conditions, p. 27", pdf, pdf + "#page=27"}, {"Page 15", pdf, pdf + "#page=15"},
		{"p. 7, p. 27", pdf, pdf}, {"pp. 7 et 27", pdf, pdf}, {"p. 7-10", pdf, pdf},
		{"p. 27", pdf + "#section", pdf + "#section"}, {"p. 27", "https://preuves.example/", "https://preuves.example/"},
	} {
		item := answerItem{Sources: []answerSource{{ID: "document", URL: tc.url, Passage: tc.locator}}, Facts: []answerFact{{SourceID: "document", URLSource: tc.url}}}
		saved := item
		projectMeasurePage(&item)
		if item.Facts[0].URLSource != tc.want || item.Sources[0].URL != tc.want || saved.Facts[0].URLSource != tc.url || saved.Sources[0].URL != tc.url {
			t.Errorf("%s : %+v", tc.locator, item)
		}
	}
}
