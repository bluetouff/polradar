package main

import (
	"encoding/json"
	"fmt"
	"reflect"
	"testing"
)

func TestMeasureKeepsFactPassagesWhenSourcesAreLimited(t *testing.T) {
	m := measure{ID: "reseau-bibliotheques", Title: "Développer les bibliothèques rurales"}
	s := &snapshot{bySource: map[string]source{}}
	for i := 0; i < answerSourceLimit+2; i++ {
		id := fmt.Sprintf("publication-%d", i)
		s.bySource[id] = source{ID: id, Title: id, URL: "https://example.org/" + id}
		m.SourceRefs = append(m.SourceRefs, reference{SourceID: id, Locator: "Introduction"})
	}
	witness := passageFixture("programme", "bibliothèques rurales", "Condition d’accès", "sur inscription", "")
	s.bySource["programme"] = source{ID: "programme", Title: "Programme", URL: "https://example.org/programme"}
	m.SourceRefs = append(m.SourceRefs, witness, witness)
	s.bySource["annexe"] = source{ID: "annexe", Title: "Annexe", URL: "https://example.org/annexe"}
	m.SourceRefs = append(m.SourceRefs, reference{SourceID: "annexe", Locator: "Page 7", Fragment: "page=7"})
	m.Metrics = []json.RawMessage{json.RawMessage(`{"label":"Nombre de points de retrait","value":12,"unit":"points","condition":"Communes sans bibliothèque","sourceId":"annexe"}`)}

	buildAnswer := func(fiche measure) documentaryAnswer {
		answer := documentaryAnswer{Results: []answerItem{s.measureAnswer(fiche)}}
		answer.bindFactCitations()
		return answer
	}
	got := buildAnswer(m).Results[0]
	if len(got.Sources) != answerSourceLimit || len(got.Facts) != 2 || got.Facts[0].ValeurCitable != "sur inscription" ||
		got.Facts[1].URLSource != "https://example.org/annexe#page=7" || got.Facts[1].Condition != "Communes sans bibliothèque" {
		t.Fatalf("les preuves des faits doivent rester accessibles : %+v", got)
	}
	m.SourceRefs = append(m.SourceRefs, reference{SourceID: "annexe", Locator: "Page 10", Fragment: "page=10"})
	got = buildAnswer(m).Results[0]
	if len(got.Facts) != 2 || got.Facts[1].URLSource != "https://example.org/annexe" {
		t.Fatalf("la limite ne doit pas masquer l’ambiguïté du passage : %+v", got)
	}
}

func TestRelatedCollectivePassagesKeepSignatoryAndDocument(t *testing.T) {
	const author = "Place publique"
	cited := func(id, title, sourceID, edition string) measure {
		m := measure{ID: id, Title: title, Scope: "parti", DisplayAuthor: author, Edition: edition,
			SourceRefs: []reference{{SourceID: sourceID, Locator: "Page 27 · accès des villages isolés", Fragment: "page=27"}}}
		return m
	}
	first := cited("bibliotheques", "Desservir les bibliothèques par une navette publique", "acte-1", "Acte I")
	wrongAuthor := cited("programme-tiers", "Navette des bibliothèques pour desservir les villages isolés", "parti-tiers", "Acte I")
	wrongEdition := cited("programme-futur", wrongAuthor.Title, "acte-2", "Acte II")
	// The qualifying passage comes after the normal response source limit.
	winning := first.SourceRefs[0]
	first.SourceRefs = nil
	for i := 1; i <= answerSourceLimit+1; i++ {
		first.SourceRefs = append(first.SourceRefs, reference{
			SourceID: "acte-1", Locator: "Politique culturelle", Fragment: fmt.Sprintf("page=%d", i),
		})
	}
	first.SourceRefs = append(first.SourceRefs, winning)
	buildAnswer := func(measures ...measure) documentaryAnswer {
		s := passageSnapshot(measures...)
		for i := range measures {
			s.searchIndex.scopes["parti"] = append(s.searchIndex.scopes["parti"], uint32(i))
		}
		s.DocumentAuthors = map[string]documentAuthor{
			"acte-1": {Author: author, Locator: "Couverture"}, "acte-2": {Author: author, Locator: "Couverture"},
			"parti-tiers": {Author: "Autre parti", Locator: "Couverture"},
		}
		for id, title := range map[string]string{"acte-1": "Acte I", "acte-2": "Acte II", "parti-tiers": "Acte I"} {
			s.bySource[id] = source{ID: id, Title: title, URL: "https://example.org/" + id}
		}
		q := collectiveProgramme{author: author, document: "acte i", subject: "navette bibliotheque village isole fonctionnement"}
		result := newDocumentaryAnswer("proposition")
		s.answerRelatedCollectivePassages(&result, q)
		return result
	}
	got := buildAnswer(wrongAuthor, first, wrongEdition)
	if got.State != "partiel" || len(got.Results) != 1 || got.Results[0].ID != first.ID || got.Results[0].Person != "" ||
		got.Results[0].Sources[0].URL != "https://example.org/acte-1#page=27" {
		t.Fatalf("le passage cité doit rester dans le document demandé : %+v", got)
	}
	if reverse := buildAnswer(wrongEdition, first, wrongAuthor); !reflect.DeepEqual(got, reverse) {
		t.Fatalf("la récupération varie selon l’ordre des fiches : %+v, %+v", got, reverse)
	}
	mixed := cited("synthese", first.Title, "acte-2", "Acte II")
	mixed.Description = "La navette dessert les villages isolés."
	mixed.SourceRefs = append(mixed.SourceRefs, first.SourceRefs[0])
	if invalid := buildAnswer(mixed); len(invalid.Results) != 0 {
		t.Fatalf("le résumé mélange plusieurs documents et ne peut pas justifier ce passage : %+v", invalid)
	}
}

func TestCollectiveQuestionRecognisesAnExplicitPolicyAttribution(t *testing.T) {
	for _, question := range []string{
		"Quel établissement Place publique désigne-t-il pour gérer les bibliothèques mobiles ?",
		"Place publique veut-il développer des bibliothèques mobiles ?",
	} {
		got, ok := collectiveProgrammeQuestion(normalize(question))
		if !ok || got.author != "Place publique" || !answerHas(got.subject, "bibliotheques mobiles") {
			t.Fatalf("attribution ou sujet mal reconnus pour %q : %+v", question, got)
		}
	}
}

func TestRelatedPersonalPassageBoundaries(t *testing.T) {
	ref := reference{SourceID: "programme", Locator: "Ressourceries rurales, réservation du retrait en mairie", Fragment: "page=4"}
	m := passageMeasure("emprunt", ref)
	m.Title = "Ouvrir des ressourceries de proximité"
	m.Description = "Le retrait des objets réservés serait proposé directement en mairie."
	m.Metrics = []json.RawMessage{json.RawMessage(`{"label":"Nombre de permanences","value":15,"unit":"points","sourceId":"programme"}`)}
	party := passageMeasure("projet-du-parti", ref)
	party.Title, party.Description, party.Scope = m.Title, m.Description, "parti"
	other := m
	other.ID, other.DisplayAuthor = "autre-intervenant", "Un autre auteur"
	build := func(topic string, measures ...measure) documentaryAnswer {
		s := passageSnapshot(measures...)
		result := newDocumentaryAnswer("proposition")
		result.finish(0, "")
		s.answerRelatedPersonalPassages(&result, passageCandidate, normalize(topic))
		return result
	}
	const topic = "Quel relais des ressourceries rurales pour le retrait en mairie ?"
	got := build(topic, party, other, m)
	if got.State != "partiel" || len(got.Results) != 1 || got.Results[0].ID != m.ID ||
		got.Results[0].Sources[0].URL != "https://preuves.example/programme#page=4" || len(got.Results[0].Facts) != 0 {
		t.Fatalf("passage personnel mal attribué : %+v", got)
	}
	if got := build("Combien de permanences pour les ressourceries et le retrait en mairie ?", m); len(got.Results) != 0 {
		t.Fatalf("le fallback ne doit pas trancher une demande chiffrée : %+v", got)
	}
	if got := build("Quel relais des ressourceries rurales pour le retrait en mairie après une inondation ?", m); len(got.Results) != 0 {
		t.Fatalf("le fallback ne doit pas ignorer une condition : %+v", got)
	}
	mixed := m
	mixed.SourceRefs = append([]reference{ref}, reference{SourceID: "annexe", Locator: "Calendrier général", Fragment: "page=12"})
	got = build(topic, mixed)
	if len(got.Results) != 1 || got.Results[0].Summary != "" || len(got.Results[0].Sources) != 1 || got.Results[0].Sources[0].ID != "programme" {
		t.Fatalf("les références d’une synthèse ne doivent pas être mélangées : %+v", got)
	}
	second := m
	second.ID = "autre-edition"
	if got := build(topic, m, second); got.State != "ambigu" || len(got.Results) != 2 {
		t.Fatalf("deux passages équivalents nécessitent une précision : %+v", got)
	}
}

func TestCollectiveQuestionDoesNotConfuseMultipleOrNestedSignatories(t *testing.T) {
	for _, question := range []string{
		"Quel dispositif Place publique veut-elle et le Parti socialiste défend-il ?",
		"Place publique veut-elle et le Parti socialiste défend-il une bibliothèque mobile ?",
	} {
		q, matched := collectiveProgrammeQuestion(normalize(question))
		if !matched || q.author != "" {
			t.Fatalf("plusieurs signataires doivent donner une question ambiguë : %+v", q)
		}
	}
	question := "Quel texte du groupe Rassemblement national veut-il abroger ?"
	if q, matched := collectiveProgrammeQuestion(normalize(question)); matched {
		t.Fatalf("le nom d'un groupe ne peut pas être remplacé par le nom de son parti : %+v", q)
	}
}
