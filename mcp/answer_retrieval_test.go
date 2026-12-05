package main

import (
	"encoding/json"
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
	query := retrievalQuery{topic: "Quelle consigne pour le réemploi des bouteilles réemployables ?", people: []candidate{{ID: "exemple", Name: "Autrice Exemple"}}}
	items := index.find([]retrievalQuery{query})
	if len(items) != 1 || items[0].ID != "depot-actif" || len(items[0].Sources) != 1 || len(items[0].Facts) != 1 {
		t.Fatalf("périmètre et preuves attendus : %+v", items)
	}
	if items[0].Facts[0].Condition != "hors verre à usage unique" || items[0].Facts[0].URLSource != source.URL {
		t.Fatalf("fragment et condition doivent rester liés au fait : %+v", items[0].Facts[0])
	}
	archiveQuery := query
	archiveQuery.archive = true
	archived := index.find([]retrievalQuery{archiveQuery})
	if len(archived) != 2 {
		t.Fatalf("l’archive doit être accessible dans le périmètre historique : %+v", archived)
	}
	entries[0], entries[2] = entries[2], entries[0]
	reordered := build()
	if !reflect.DeepEqual(reordered.find([]retrievalQuery{archiveQuery}), archived) {
		t.Fatal("le classement dépend de l’ordre des collections")
	}
	items[0].Facts[0].URLSource = ""
	if fresh := index.find([]retrievalQuery{query}); fresh[0].Facts[0].URLSource != source.URL {
		t.Fatal("la liaison des citations doit rester propre à chaque réponse")
	}
	if found := index.find([]retrievalQuery{{topic: "Licences pour la navigation orbitale"}}); len(found) > 0 {
		t.Fatalf("texte sans rapport : %+v", found)
	}
}

func TestCrossCollectionRetrievalThroughRESTAndMCP(t *testing.T) {
	root := fixture(t)
	api := filepath.Join(root, "api")
	corpusPath := filepath.Join(api, "corpus.json")
	corpus, err := os.ReadFile(corpusPath)
	if err != nil {
		t.Fatal(err)
	}
	withRule := strings.Replace(string(corpus), `"sources":[`, `"sources":[{"id":"article-ports","title":"Texte des ports","url":"https://example.org/droit/ports","checked":"2026-01-02"},`, 1)
	if err := os.WriteFile(corpusPath, []byte(withRule), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(api, "documentation"), 0700); err != nil {
		t.Fatal(err)
	}
	for path, content := range map[string]string{
		"contrat-donnees.json": `{"version":1,"collections":{"corpus":1,"droit":1}}`,
		"documentation/droit.json": `{"items":[{"id":"ports-fluviaux","title":"Balisage des ports fluviaux","page":"/droit/ports/",
			"rules":[{"title":"Balisage des ports fluviaux","body":"Les chenaux des ports fluviaux sont balisés.","refs":[
				{"sourceId":"article-ports","label":"Article sur le balisage","url":"https://example.org/droit/ports#balisage"}]}]}]}`,
	} {
		if err := os.WriteFile(filepath.Join(api, path), []byte(content), 0600); err != nil {
			t.Fatal(err)
		}
	}
	h := handler(&store{root: root}, openUsage(t.TempDir(), time.Now()))
	result := answerThroughTransports(t, h, "Où est décrit le balisage des ports fluviaux ?", strings.Repeat("a", 40))
	expectComparisonFields(t, result.Data, map[string]any{
		"/etat": "documente", "/intention": "proposition",
		"/resultats/0/sources/0/url": "https://example.org/droit/ports#balisage",
	})
	if result.Empty {
		t.Fatal("la pièce retrouvée doit rester accessible par les deux transports")
	}
	question := "Le balisage des ports fluviaux nécessite-t-il une distance de 80 mètres ?"
	missing := answerThroughTransports(t, h, question, strings.Repeat("a", 40))
	expectComparisonFields(t, missing.Data, map[string]any{
		"/etat": "sans-resultat", "/resultats": []any{}, "/pistes/0/libelle": "Balisage des ports fluviaux",
	})
	if !missing.Empty {
		t.Fatal("une piste ne documente pas la distance demandée")
	}
	documents := answerArgsThroughTransports(t, h, answerArgs{
		Question: "balisage des ports fluviaux", Mode: "recherche", ExpectedRevision: strings.Repeat("a", 40),
	})
	if documents.Empty {
		t.Fatal("la recherche de documents doit retrouver la pièce")
	}
	batch := answerArgsThroughTransports(t, h, answerArgs{Requests: []answerRequest{
		{ID: "ou", Question: "Où est décrit le balisage des ports fluviaux ?"},
		{ID: "distance", Question: question},
	}, ExpectedRevision: strings.Repeat("a", 40)})
	expectComparisonFields(t, batch.Data, map[string]any{
		"/etat": "partiel", "/volets/0/etat": "documente", "/volets/1/etat": "sans-resultat", "/volets/1/indicesResultats": []any{},
		"/volets/1/pistes/0/libelle": "Balisage des ports fluviaux",
	})
}

func TestCrossCollectionRetrievalSeparatesSubjects(t *testing.T) {
	makeEntry := func(id, title, collection string) retrievalItem {
		item := newAnswerItem(id, title, site+"/recherche/")
		item.addSource(answerSource{ID: id, Document: title, URL: "https://example.org/" + id})
		return retrievalItem{collection: collection, item: item}
	}
	index := makeRetrievalIndex(func(emit func(retrievalItem)) {
		emit(makeEntry("voies", "Balisage des chenaux dans les ports fluviaux", "droit"))
		emit(makeEntry("tarif", "Fréquence de révision du barème du gaz", "economie"))
		emit(makeEntry("voies-maritimes", "Balisage dans les ports maritimes", "debats"))
	})
	question := "Quels textes régissent le balisage des chenaux dans les ports fluviaux ? À quelle fréquence est révisé le barème du gaz ?"
	c := &snapshot{}
	queries := c.retrievalQueries(question, retrievalQuery{topic: normalize(question)})
	items := index.find(queries)
	if len(items) < 2 || items[0].ID != "voies" || items[1].ID != "tarif" {
		t.Fatalf("le deuxième sujet a été noyé dans le premier : %+v", items)
	}
}

func TestCrossCollectionRetrievalKeepsClauseScope(t *testing.T) {
	c := &snapshot{catalog: catalog{Candidates: []candidate{
		{ID: "delorme", Name: "Sophie Delorme"},
		{ID: "martin", Name: "Paul Martin", WithdrawnOn: "2026-09-01"},
	}}}
	index := makeRetrievalIndex(func(emit func(retrievalItem)) {
		for i, person := range c.Candidates {
			item := newAnswerItem(person.ID, "Calendrier du balisage des ports fluviaux", site+"/recherche/")
			item.Person = person.ID
			item.addSource(answerSource{ID: person.ID, Document: item.Title, URL: "https://example.org/" + person.ID})
			item.Facts = []answerFact{{Value: "12", Label: "Ports balisés", Period: "2026-06-08", SourceID: person.ID}}
			collection := "mesures"
			if i == 1 {
				collection = "archives"
			}
			emit(retrievalItem{collection: collection, item: item})
		}
	})
	question := "Quel calendrier du balisage des ports fluviaux Sophie Delorme annonce-t-elle le 6 juin 2026 ? Quel calendrier du balisage des ports fluviaux Paul Martin annonce-t-il le 8 juin 2026 ?"
	people, topic := c.answerCandidates(normalize(question))
	items := index.find(c.retrievalQueries(question, retrievalQuery{topic: topic, people: people, dates: answerDates(question)}))
	if len(items) != 2 || items[0].Person != "delorme" || items[1].Person != "martin" ||
		len(items[0].Facts) != 0 || len(items[1].Facts) != 1 {
		t.Fatalf("candidature ou portée temporelle d’un volet modifiée : %+v", items)
	}
}

func TestRetrievalCombinesFactsAndTheirExactPassages(t *testing.T) {
	index := makeRetrievalIndex(func(emit func(retrievalItem)) {
		item := newAnswerItem("ports", "Rapport de balisage des ports fluviaux", site+"/recherche/")
		for i, date := range []string{"2026-03-03", "2026-06-08"} {
			url := []string{"https://example.org/ports#page=2", "https://example.org/ports#page=7"}[i]
			item.addSource(answerSource{ID: "registre", Document: item.Title, URL: url})
			item.Facts = append(item.Facts, answerFact{Value: "12", Unit: "ports", Label: "Ports balisés", Period: date, SourceID: "registre", URLSource: url})
		}
		emit(retrievalItem{collection: "droit", item: item})
	})
	topic := "balisage des ports fluviaux"
	items := index.find([]retrievalQuery{{topic: topic, dates: []string{"2026-03-03"}}, {topic: topic, dates: []string{"2026-06-08"}}})
	if len(items) != 1 || len(items[0].Facts) != 2 || items[0].Facts[0].URLSource != "https://example.org/ports#page=2" || items[0].Facts[1].URLSource != "https://example.org/ports#page=7" {
		t.Fatalf("les deux faits doivent rester distincts, avec leurs pages : %+v", items)
	}
}

func TestRetrievalSeriesProjectsTheRequestedObservation(t *testing.T) {
	decode := func(raw string) record {
		t.Helper()
		var value record
		if err := json.Unmarshal([]byte(raw), &value); err != nil {
			t.Fatal(err)
		}
		return value
	}
	index := makeRetrievalIndex(func(emit func(retrievalItem)) {
		appendRetrievalSeries(decode(`{"id":"ports-ratio","title":"Dépenses des ports en part du PIB","dataset":"test","unit":"% du PIB","frequency":"Q",
			"links":{"table":"https://example.org/ratio"},"observations":[["2026-Q2","1.2","v"]],"latest":["2026-Q3","1.8","v"]}`), emit)
		appendRetrievalSeries(decode(`{"id":"ports-valeur","title":"Dépenses des ports en valeur courante","dataset":"test","unit":"M€","frequency":"Q",
			"links":{"table":"https://example.org/valeur"},"observations":[["2026-Q2","102","v"],["2026-Q3","150","v"]],"latest":["2026-Q3","150","v"]}`), emit)
	})
	question := "Dépenses des ports en millions d’euros au 2026-Q2"
	items := index.find([]retrievalQuery{{question: question, topic: normalize(question)}})
	if len(items) != 1 || items[0].ID != "ports-valeur" || len(items[0].Facts) != 1 {
		t.Fatalf("une seule série du périmètre et une seule observation attendues : %+v", items)
	}
	fact := items[0].Facts[0]
	if fact.Value != "102" || fact.Unit != "M€" || fact.Period != "2026-Q2" || fact.URLSource != "https://example.org/valeur" {
		t.Fatalf("observation ou source incorrecte : %+v", fact)
	}
	question = strings.ReplaceAll(question, "2026-Q2", "2026-Q4")
	items = index.find([]retrievalQuery{{question: question, topic: normalize(question)}})
	if len(items) != 1 || len(items[0].Facts) != 0 {
		t.Fatalf("une période absente ne doit pas recevoir la dernière observation : %+v", items)
	}
}
