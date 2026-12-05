package main

import (
	"fmt"
	"reflect"
	"slices"
	"strings"
	"testing"
)

var passageCandidate = candidate{ID: "exemple", Name: "Candidature exemple"}

func passageFixture(id, subject, label, value, basis string) reference {
	return reference{
		SourceID: id, Locator: "Passage vérifié", Fragment: "page=1",
		Fact: &sourceReferenceFact{
			Subject: subject, Label: label, Value: value, Basis: basis,
		},
	}
}

func TestDocumentedReferenceFactKeepsScope(t *testing.T) {
	ref := passageFixture("texte-exemple", "Aide municipale", "Aide mensuelle", "1250", "Part imposable")
	ref.Fact.Unit, ref.Fact.Period = "euros par mois", "2026-Q3"
	ref.Fact.Condition = "Uniquement après acceptation du dossier"
	const url = "https://example.org/programme.pdf#page=1"
	fact := ref.documentedFact(url)
	if fact == nil || fact.ValeurCitable != "1\u202f250 euros par mois" || fact.Period != "2026-Q3" ||
		fact.Condition != ref.Fact.Condition || fact.Basis != "Part imposable" || fact.URLSource != url {
		t.Fatalf("fait ou périmètre perdu : %+v", fact)
	}
}

func passageMeasure(id string, refs ...reference) measure {
	return measure{
		ID: id, Title: id, Description: "Le résumé complet dépasse le passage demandé.",
		Candidate: passageCandidate.ID, DisplayAuthor: passageCandidate.Name,
		Scope: "campagne", Edition: "Programme exemple", Revision: 1, SourceRefs: refs,
	}
}

func passageSnapshot(measures ...measure) *snapshot {
	c := &snapshot{bySource: map[string]source{}, history: map[string][]edition{}}
	c.Measures = measures
	c.searchIndex = newLexicalIndex()
	for i, m := range measures {
		c.searchIndex.candidates[m.Candidate] = append(c.searchIndex.candidates[m.Candidate], uint32(i))
		c.history[m.ID] = []edition{{ID: m.ID + "-v1", Number: 1}}
		for _, ref := range m.SourceRefs {
			c.bySource[ref.SourceID] = source{ID: ref.SourceID, Title: ref.SourceID, URL: "https://preuves.example/" + ref.SourceID}
		}
	}
	return c
}

func respondWithPassages(c *snapshot, topic string) documentaryAnswer {
	result := newDocumentaryAnswer("proposition")
	result.finish(0, "")
	c.answerProgrammePassage(&result, passageCandidate, normalize(topic))
	result.bindFactCitations()
	return result
}

func TestProgrammePassageConsolidationAndOrder(t *testing.T) {
	const subject = "bibliothèque rurale"
	a := passageFixture("doc-a", subject, "Droit au prêt", "gratuit", "Pour les résidents inscrits.")
	b := passageFixture("doc-b", "rurale bibliothèque", "Droit au prêt", "gratuit", "Pour les résidents inscrits.")
	c := passageFixture("doc-c", subject, "Point de retrait", "mairie", "Dans les communes sans bibliothèque.")
	borrow := passageMeasure("a-fiche", a, c, a)
	alternate := passageMeasure("b-fiche", b)
	outside := passageMeasure("c-hors-perimetre", passageFixture("doc-tierce", subject, "Droit au prêt", "payant", ""))
	outside.Scope = "parti"

	for _, question := range []string{
		"Comment le prêt dans les bibliothèques rurales fonctionnerait-il pour les habitants sans établissement ?",
		"En zone rurale, une bibliothèque peut-elle confier le service de prêt à la mairie ?",
	} {
		t.Run(question, func(t *testing.T) {
			got := respondWithPassages(passageSnapshot(borrow, alternate, outside), question)
			if got.State != "partiel" || got.Reason != "passage_pertinent" ||
				got.Coverage.Total == nil || *got.Coverage.Total != 1 || len(got.Results) != 1 {
				t.Fatalf("consolidation inattendue : %+v", got)
			}
			item := got.Results[0]
			if item.Version != "a-fiche-v1" || item.Summary != "" || len(item.Facts) != 2 ||
				item.Facts[0].Value != "gratuit" || item.Facts[0].Basis != "Pour les résidents inscrits." ||
				item.Facts[1].Value != "mairie" || item.Facts[1].Basis != "Dans les communes sans bibliothèque." {
				t.Fatalf("faits et conditions : %+v", item)
			}
			if len(item.Sources) != 3 || item.Sources[2].ID != "doc-b" ||
				item.Facts[0].URLSource != "https://preuves.example/doc-a#page=1" ||
				item.Facts[1].URLSource != "https://preuves.example/doc-c#page=1" {
				t.Fatalf("déduplication ou provenance : %+v", item)
			}
			reordered := borrow
			reordered.SourceRefs = slices.Clone(borrow.SourceRefs)
			slices.Reverse(reordered.SourceRefs)
			reverse := respondWithPassages(passageSnapshot(outside, alternate, reordered), question)
			if !reflect.DeepEqual(got, reverse) {
				t.Fatalf("le résultat dépend de l’ordre des fiches ou des références :\n%+v\n%+v", got, reverse)
			}
		})
	}
}

func TestProgrammePassageDistinguishesConflictsFromConditions(t *testing.T) {
	const subject, label = "forêts communales", "Règle de récolte"
	for _, test := range []struct {
		name, secondBasis, secondEdition, reason string
	}{
		{"même condition sans période documentée", "Pour les adhérents.", "Programme exemple", "passages_a_verifier"},
		{"condition distincte", "Pour les non-adhérents.", "Programme exemple", "perimetres_a_preciser"},
		{"édition distincte", "Pour les adhérents.", "Document complémentaire", "perimetres_a_preciser"},
		{"édition inconnue", "Pour les adhérents.", "", "perimetres_a_preciser"},
	} {
		t.Run(test.name, func(t *testing.T) {
			// Retain the diverging pair even when extra facts would fill the response.
			var measures []measure
			for i := range answerLimit {
				id := fmt.Sprintf("a-autre-%d", i)
				measures = append(measures, passageMeasure(id, passageFixture(id, subject, "Autre précision "+id, "documentée", "")))
			}
			first := passageMeasure("z-a", passageFixture("doc-a", subject, label, "moins de 12", "Pour les adhérents."))
			second := passageMeasure("z-b", passageFixture("doc-b", subject, label, "plus de 12", test.secondBasis))
			second.Edition = test.secondEdition
			measures = append(measures, first, second)
			got := respondWithPassages(passageSnapshot(measures...), "Quel régime s’applique aux récoltes dans les forêts communales ?")
			if got.State != "ambigu" || got.Reason != test.reason ||
				got.Coverage.Total == nil || *got.Coverage.Total != answerLimit+2 ||
				len(got.Results) != answerLimit || !strings.Contains(got.Explanation, "limitée") {
				t.Fatalf("qualification ou limite inattendue : %+v", got)
			}
			var values []string
			for _, item := range got.Results[:2] {
				if len(item.Facts) != 1 || item.Facts[0].URLSource == "" {
					t.Fatalf("passage en divergence écarté : %+v", item)
				}
				values = append(values, item.Facts[0].Value)
			}
			slices.Sort(values)
			if !slices.Equal(values, []string{"moins de 12", "plus de 12"}) {
				t.Fatalf("les deux valeurs divergentes étaient attendues : %v", values)
			}
			slices.Reverse(measures)
			reverse := respondWithPassages(passageSnapshot(measures...), "Quel régime s’applique aux récoltes dans les forêts communales ?")
			if !reflect.DeepEqual(got, reverse) {
				t.Fatalf("la divergence dépend de l’ordre des documents :\n%+v\n%+v", got, reverse)
			}
		})
	}
}

func TestProgrammePassageConsolidatesSeveralFactsOnOneFiche(t *testing.T) {
	const subject = "cantine municipale"
	var refs []reference
	for i := range answerLimit + 1 {
		id := fmt.Sprintf("doc-%d", i)
		refs = append(refs, passageFixture(id, subject, "Précision "+id, "documentée", ""))
	}
	got := respondWithPassages(passageSnapshot(passageMeasure("fiche", refs...)), "Comment fonctionnerait la cantine municipale ?")
	if got.Coverage.Total == nil || *got.Coverage.Total != 1 || len(got.Results) != 1 ||
		len(got.Results[0].Facts) != len(refs) || strings.Contains(got.Explanation, "limitée") {
		t.Fatalf("les faits d’une seule fiche ont été limités au nombre de fiches : %+v", got)
	}
}

func TestProgrammePassageDistinguishesNumericConflictFromFormatting(t *testing.T) {
	c := documentDivergenceFixture()
	const question = "Comment fonctionnerait la garantie de revenu ?"
	conflict := respondWithPassages(c, question)
	if conflict.Reason != "passages_contradictoires" || len(conflict.Results) != 1 ||
		len(conflict.Results[0].Facts) != 2 || len(conflict.Results[0].Sources) != 2 {
		t.Fatalf("Deux valeurs incompatibles avec leurs repères : %+v", conflict)
	}
	c.Measures[0].SourceRefs[1].Fact.Value = "100.00"
	equivalent := respondWithPassages(c, question)
	if equivalent.Reason != "passage_pertinent" || len(equivalent.Results) != 1 ||
		len(equivalent.Results[0].Facts) != 1 || len(equivalent.Results[0].Sources) != 2 {
		t.Fatalf("Deux écritures d’un même nombre : %+v", equivalent)
	}
}

func TestProgrammePassageDoesNotCollapseIdenticalValuesWithDifferentConditions(t *testing.T) {
	const subject, label = "cantine municipale", "Prix du repas"
	first := passageFixture("doc-a", subject, label, "3 €", "Tarif minimal.")
	second := passageFixture("doc-b", subject, label, "3 €", "Tarif maximal.")
	got := respondWithPassages(passageSnapshot(passageMeasure("fiche", first, second)), "Comment fonctionnerait la cantine municipale ?")
	if got.State != "ambigu" || got.Reason != "perimetres_a_preciser" || len(got.Results) != 1 ||
		len(got.Results[0].Facts) != 2 || got.Results[0].Facts[0].Basis == got.Results[0].Facts[1].Basis {
		t.Fatalf("les conditions distinctes changent le sens du montant : %+v", got)
	}
}

func TestProgrammePassagePreservesFactCitationsWithinSourceLimit(t *testing.T) {
	const subject = "cantine municipale"
	var refs []reference
	for i := range answerSourceLimit + 2 {
		id := fmt.Sprintf("doc-a-%02d", i)
		refs = append(refs, passageFixture(id, subject, "Accès", "sur réservation", "Pour les repas du midi."))
	}
	refs = append(refs, passageFixture("doc-z", subject, "Menu", "menu végétarien", "Le vendredi."))
	got := respondWithPassages(passageSnapshot(passageMeasure("fiche", refs...)), "Comment fonctionnerait la cantine municipale ?")
	if got.State != "partiel" || len(got.Results) != 1 || !strings.Contains(got.Explanation, "limitée") {
		t.Fatalf("la réponse ne signale pas la limite des sources : %+v", got)
	}
	item := got.Results[0]
	if len(item.Sources) != answerSourceLimit || len(item.Facts) != 2 || item.Facts[1].URLSource != "https://preuves.example/doc-z#page=1" {
		t.Fatalf("une corroboration a évincé la source d’un autre fait : %+v", item)
	}
}

func TestProgrammePassageKeepsExactQuestionGuards(t *testing.T) {
	c := passageSnapshot(passageMeasure("fiche", passageFixture(
		"doc", "bibliothèques rurales", "Condition d’accès", "sur inscription", "",
	)))
	for _, question := range []string{
		"Quel prix s’appliquerait aux bibliothèques rurales ?",
		"Dans le programme de 2022, comment accéder aux bibliothèques rurales ?",
		"Quand ouvriront les bibliothèques rurales ?",
		"Quel soutien pour les piscines rurales ?",
	} {
		t.Run(question, func(t *testing.T) {
			if got := respondWithPassages(c, question); got.State != "sans-resultat" || len(got.Results) > 0 {
				t.Fatalf("passage indûment présenté : %+v", got)
			}
		})
	}
}
