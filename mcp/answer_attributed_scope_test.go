package main

import "testing"

func TestCitableInstitutionalScopeKeepsSourceAndQualification(t *testing.T) {
	interview := reference{SourceID: "entretien", Locator: "Dernier échange", Fact: &sourceReferenceFact{
		Label: "Périmètre du contrôle", Subject: "Indépendance des contrôleurs", Value: "Contrôleurs régionaux uniquement",
		Condition: "L’organisation des services nationaux reste indéterminée dans cet échange.",
	}}
	agreement := reference{SourceID: "accord", Locator: "Page 7. Organes de contrôle.", Fragment: "page=7"}
	c := &snapshot{bySource: map[string]source{
		"entretien": {ID: "entretien", Title: "Entretien", URL: "https://example.org/entretien"},
		"accord":    {ID: "accord", Title: "Projet commun", URL: "https://example.org/accord.pdf"},
	}}
	personal := measure{Title: "Réserver le contrôle aux contrôleurs régionaux", SourceRefs: []reference{interview}}
	collective := measure{Title: "Garantir l’indépendance du conseil de contrôle vis-à-vis du ministère et moderniser les services", SourceRefs: []reference{agreement}}
	left, right := c.measureAnswer(personal), c.measureAnswer(collective)
	c.projectInstitutionalScope(&left, personal)
	c.projectInstitutionalScope(&right, collective)
	result := newDocumentaryAnswer("dossier")
	result.Results = []answerItem{left, right}
	result.bindFactCitations()
	first, second := result.Results[0].Facts, result.Results[1].Facts
	if len(first) != 1 || first[0].Value != interview.Fact.Value || first[0].ValeurCitable != "Contrôleurs régionaux" ||
		first[0].Condition != interview.Fact.Condition || first[0].URLSource != "https://example.org/entretien" {
		t.Fatalf("Périmètre de la déclaration incorrectement restitué : %+v", first)
	}
	if len(second) != 1 || second[0].ValeurCitable != "conseil de contrôle" ||
		second[0].URLSource != "https://example.org/accord.pdf#page=7" || second[0].SourcePassage != agreement.Locator ||
		second[0].Condition != "Indépendance vis-à-vis du ministère." {
		t.Fatalf("Institution ou repère de la proposition mal attribué : %+v", second)
	}
	for name, unclear := range map[string]measure{
		"plusieurs documents": {Title: collective.Title, SourceRefs: []reference{agreement, interview}},
		"aucune page":         {Title: collective.Title, SourceRefs: []reference{{SourceID: "accord", Locator: "Organes de contrôle"}}},
		"plusieurs sujets":    {Title: "Garantir l’indépendance des conseils et commissions vis-à-vis du ministère", SourceRefs: []reference{agreement}},
		"simple évocation":    {Title: "Évaluer l’indépendance du conseil de contrôle vis-à-vis du ministère", SourceRefs: []reference{agreement}},
	} {
		t.Run(name, func(t *testing.T) {
			row := c.measureAnswer(unclear)
			c.projectInstitutionalScope(&row, unclear)
			facts := row.Facts
			for _, fact := range facts {
				if fact.SourceID == agreement.SourceID {
					t.Fatalf("L’intitulé ne permet pas de produire ce fait : %+v", fact)
				}
			}
		})
	}
}
