package main

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestRetrievalKeepsAttributionAndPassages(t *testing.T) {
	source := answerSource{ID: "registre", Document: "Registre des bénéficiaires", URL: "https://example.org/registre#page=8"}
	row := func(id, owner string) answerItem {
		item := newAnswerItem(id, "Dépôts et consignes pour les bouteilles réemployables", "https://polradar.fr/recherche/")
		item.Person = owner
		item.Sources = []answerSource{source, {ID: "non-valide", Document: "Invalide", URL: "http://example.org"}}
		item.Facts = []answerFact{
			{Value: "2", Unit: "euros", Label: "Consigne des bouteilles", SourceID: source.ID, URLSource: source.URL, Condition: "hors verre à usage unique"},
			{Value: "200", Unit: "euros", Label: "Consigne sans référence", SourceID: source.ID, URLSource: "https://example.org/registre#page=7"},
		}
		return item
	}
	entries := []retrievalItem{
		{collection: "mesures", item: row("depot-actif", "exemple")},
		{collection: "mesures", item: row("autre-auteur", "tiers")},
		{collection: "archives", item: row("depot-archive", "exemple")},
	}
	build := func() retrievalIndex {
		return makeRetrievalIndex(func(emit func(retrievalItem)) {
			for _, entry := range entries {
				emit(entry)
			}
		})
	}
	index := build()
	question := "Quelle consigne pour le réemploi des bouteilles réemployables ?"
	people := []candidate{{ID: "exemple", Name: "Autrice Exemple"}}
	items := index.find(question, people, false, false)
	if len(items) != 1 || items[0].ID != "depot-actif" || len(items[0].Sources) != 1 || len(items[0].Facts) != 1 {
		t.Fatalf("périmètre et preuves attendus : %+v", items)
	}
	if items[0].Facts[0].Condition != "hors verre à usage unique" || items[0].Facts[0].URLSource != source.URL {
		t.Fatalf("fragment et condition doivent rester liés au fait : %+v", items[0].Facts[0])
	}
	archived := index.find(question, people, true, false)
	if len(archived) != 2 {
		t.Fatalf("l’archive doit être accessible dans le périmètre historique : %+v", archived)
	}
	entries[0], entries[2] = entries[2], entries[0]
	reordered := build()
	if !reflect.DeepEqual(reordered.find(question, people, true, false), archived) {
		t.Fatal("le classement dépend de l’ordre des collections")
	}
	items[0].Facts[0].URLSource = ""
	if fresh := index.find(question, people, false, false); fresh[0].Facts[0].URLSource != source.URL {
		t.Fatal("la liaison des citations doit rester propre à chaque réponse")
	}
	if found := index.find("Licences pour la navigation orbitale", nil, false, false); len(found) > 0 {
		t.Fatalf("texte sans rapport : %+v", found)
	}
}

func TestCrossCollectionRetrievalThroughRESTAndMCP(t *testing.T) {
	root := fixture(t)
	api := filepath.Join(root, "api")
	if err := os.Mkdir(filepath.Join(api, "documentation"), 0700); err != nil {
		t.Fatal(err)
	}
	for path, content := range map[string]string{
		"contrat-donnees.json": `{"version":1,"collections":{"corpus":1,"droit":1}}`,
		"documentation/droit.json": `{"items":[{"id":"ports-fluviaux","title":"Balisage des ports fluviaux","page":"/droit/ports/",
			"rules":[{"title":"Balisage des ports fluviaux","body":"Les chenaux des ports fluviaux sont balisés.","refs":[
				{"sourceId":"source","label":"Article sur le balisage","url":"https://example.org/droit/ports#balisage"}]}]}]}`,
	} {
		if err := os.WriteFile(filepath.Join(api, path), []byte(content), 0600); err != nil {
			t.Fatal(err)
		}
	}
	h := handler(&store{root: root}, openUsage(t.TempDir(), time.Now()))
	result := answerThroughTransports(t, h, "Où est décrit le balisage des ports fluviaux ?", strings.Repeat("a", 40))
	expectComparisonFields(t, result.Data, map[string]any{
		"/etat": "partiel", "/intention": "recherche", "/motif": "pieces_connexes",
		"/resultats/0/sources/0/url": "https://example.org/droit/ports#balisage",
	})
	if result.Empty {
		t.Fatal("la pièce retrouvée doit rester accessible par les deux transports")
	}
}
