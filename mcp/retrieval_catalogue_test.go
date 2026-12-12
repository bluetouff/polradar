package main

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestDiscoverySpreadsDocumentsWithoutDroppingEvidence(t *testing.T) {
	first := sampleRetrievedPassage("balisage-v1", "citation-originale", "Page 1", "Le balisage des ports fluviaux est financé.")
	first.item.ID = "mesure-balisage"
	condition := sampleRetrievedPassage("balisage-v1", "texte-editorial", "Page 3", "Le balisage des ports fluviaux dépend de la saison.")
	source := first
	source.item.ID, source.item.URL = "source-registre", first.item.Passage.Source.URL
	brief, dossier := condition, condition
	brief.item.ID, brief.item.URL = "breve-bassins", site+"/breves/bassins/"
	dossier.item.ID, dossier.item.URL = "dossier-ports", site+"/dossiers/ports/"
	edition := first
	edition.item.URL, edition.item.Version = measureURL("balisage", 2), "balisage-v2"
	index := retrievalIndex{items: []retrievalItem{first, condition, source, brief, dossier, edition}}
	rows := []int{0, 1, 2, 3, 4, 5}
	index.spreadDocuments(rows)
	if !slices.Equal(rows, []int{0, 3, 4, 1, 2, 5}) {
		t.Fatalf("les alias ou la citation publiée à deux endroits masquent un autre document : %v", rows)
	}
	// Crossed URL/quote matches can fill the second page before the first.
	for i, pair := range []string{"ax", "by", "aw", "cx", "bz", "dy", "ez"} {
		row := sampleRetrievedPassage("v1", "citation-originale", "Page 1", pair[1:])
		row.item.URL = site + "/" + pair[:1] + "/"
		index.items = append(index.items, row)
		rows = append(rows, i+6)
	}
	rows = rows[6:]
	index.spreadDocuments(rows)
	slices.Sort(rows)
	if !slices.Equal(rows, []int{6, 7, 8, 9, 10, 11, 12}) {
		t.Fatalf("un passage a disparu : %v", rows)
	}
}

func TestDiscoveryOrderAcrossPagesAndTransports(t *testing.T) {
	data := &store{root: fixture(t)}
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	index := makeRetrievalIndex(func(emit func(retrievalItem)) {
		for _, kind := range []string{"breve", "dossier", "question"} {
			id := kind + "-chenaux"
			item := newAnswerItem(id, "Carnet "+kind, site+"/"+kind+"/chenaux/")
			item.addSource(answerSource{ID: id, Document: item.Title, URL: item.URL})
			emit(retrievalItem{collection: "pages", item: item, facets: &catalogueFacets{Type: kind}})
			for _, text := range []string{"Balisage des chenaux sauf en hiver", "Balisage des chenaux en été"} {
				item.Passage = &documentPassage{Nature: "texte-editorial", Text: text, Source: item.Sources[0]}
				emit(retrievalItem{collection: "passages", item: item})
			}
		}
	})
	c.retrieval.index = &index
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	get := func(a answerArgs) documentaryAnswer {
		t.Helper()
		out := answerArgsThroughTransports(t, h, a)
		raw, _ := json.Marshal(out.Data)
		var result documentaryAnswer
		if err := json.Unmarshal(raw, &result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	a := answerArgs{Question: "balisage chenaux", Mode: "recherche", ExpectedRevision: c.commit, Cursor: "debut"}
	seen := map[string]bool{}
	for page := 0; page < 2; page++ {
		result := get(a)
		if result.Coverage.Total == nil || *result.Coverage.Total != 6 || len(result.Results) != 3 {
			t.Fatalf("couverture %d : %+v", page, result.Coverage)
		}
		offset := a
		offset.Cursor, offset.Offset = "", page*answerLimit
		byOffset := get(offset)
		urls := map[string]bool{}
		for i, item := range result.Results {
			if item.Passage == nil || item.Passage.ID == "" || seen[item.Passage.ID] || urls[item.URL] ||
				byOffset.Results[i].Passage.ID != item.Passage.ID {
				t.Fatalf("passage répété ou pagination instable : %+v", item)
			}
			seen[item.Passage.ID], urls[item.URL] = true, true
		}
		a.Cursor = result.Coverage.NextCursor
		if (a.Cursor == "") != (page == 1) {
			t.Fatalf("fin de pagination inattendue, page %d", page)
		}
	}
	a.Question = "Analyse balisage chenaux"
	if got := get(a); got.Results[0].ID != "dossier-chenaux" || len(got.Results) != 3 {
		t.Fatalf("analyse demandée : %+v", got)
	}
	a.Constraints = &answerConstraints{Type: "breve"}
	if got := get(a); len(got.Results) != 2 || got.Results[0].ID != "breve-chenaux" || got.Results[1].ID != "breve-chenaux" {
		t.Fatalf("filtre explicite : %+v", got)
	}
}

func TestPublishedCatalogueResolvesEveryWebID(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	if c.publicSearchDigest == "" {
		t.Skip("édition sans empreinte de recherche Web")
	}
	var rows []struct{ ID, Type, URL string }
	if err := readData(filepath.Join(c.root, publicSearchPath), publicSearchLimit, &rows); err != nil {
		t.Fatal(err)
	}
	counts := map[string]int{}
	for _, row := range rows {
		result, empty, err := c.answer(answerArgs{Question: row.ID, Mode: "recherche", ExpectedRevision: c.commit})
		if err != nil || empty {
			t.Fatalf("%s : pièce introuvable (%v)", row.ID, err)
		}
		items := result.(documentaryAnswer).Results
		if len(items) != 1 {
			t.Fatalf("%s : %d pièces", row.ID, len(items))
		}
		href := row.URL
		if strings.HasPrefix(href, "/") {
			href = site + href
		}
		item := items[0]
		if item.URL != href && !(row.Type == "mesure" && strings.HasPrefix(item.URL, href+"#version-")) &&
			!slices.ContainsFunc(item.Sources, func(s answerSource) bool { return s.URL == href }) {
			t.Fatalf("%s : URL publique %s, pièce %s", row.ID, href, item.URL)
		}
		counts[row.Type]++
	}
	t.Logf("%d identifiants Web résolus dans %d catégories", len(rows), len(counts))
}

func TestCatalogueIntegrityAndDiscovery(t *testing.T) {
	root := fixture(t)
	body := `[{"id":"dossier-balisage","type":"dossier","url":"/dossiers/balisage/","title":"Balisage fluvial","text":"Repères dans les chenaux"}]`
	setCatalogue := func(raw, signed string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(root, publicSearchPath), []byte(raw), 0600); err != nil {
			t.Fatal(err)
		}
		marker := map[string]any{"sourceCommit": strings.Repeat("a", 40), "sha256": map[string]string{publicSearchPath: fmt.Sprintf("%x", sha256.Sum256([]byte(signed)))}}
		bytes, err := json.Marshal(marker)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(root, "build.json"), bytes, 0600); err != nil {
			t.Fatal(err)
		}
	}
	setCatalogue(body, body)
	h := handler(&store{root: root}, openUsage(t.TempDir(), time.Now()))
	for _, query := range []string{"dossier-balisage", "Où trouver le dossier Balisage fluvial ?", "Je cherche le document « Balisage fluvial »"} {
		out := answerThroughTransports(t, h, query, strings.Repeat("a", 40))
		expectComparisonFields(t, out.Data, map[string]any{"/resultats/0/url": site + "/dossiers/balisage/", "/resultats/0/sources/0/url": site + "/dossiers/balisage/"})
	}
	out := answerThroughTransports(t, h, "dossier-balisage-inexistant", strings.Repeat("a", 40))
	if !out.Empty {
		t.Fatal("un identifiant absent a renvoyé un autre document")
	}
	for _, invalid := range []string{"//example.org/page", "/../secrets", "/dossiers/%2E%2E/page", "/dossiers/%5Cpage", "https://example.org/page"} {
		other := strings.Replace(body, "/dossiers/balisage/", invalid, 1)
		setCatalogue(other, other)
		if err := precompileRetrieval(root); err == nil {
			t.Fatalf("destination invalide acceptée : %s", invalid)
		}
	}
	setCatalogue(body, body+" ")
	data := &store{root: root}
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := c.answer(answerArgs{Question: "Balisage fluvial", Mode: "recherche"}); err != invalidCorpus {
		t.Fatalf("catalogue altéré : %v", err)
	}
	if _, err := decodeAnswerArgs([]byte(`{"question":"Balisage","mode":"recherche","mode":"recherche"}`)); err == nil {
		t.Fatal("mode dupliqué accepté")
	}
	if _, err := decodeAnswerArgs([]byte(`{"question":"Balisage","mode":"inconnu"}`)); err == nil {
		t.Fatal("mode inconnu accepté")
	}
	rr := runTool(h, answerTool, map[string]any{"question": "Balisage", "mode": "inconnu"})
	var reply struct {
		Error  json.RawMessage
		Result struct{ IsError bool }
	}
	if rr.Code != http.StatusOK || json.Unmarshal(rr.Body.Bytes(), &reply) != nil || len(reply.Error) == 0 && !reply.Result.IsError {
		t.Fatal("mode MCP inconnu accepté")
	}
}

func TestRequestedSeriesPeriodAndScale(t *testing.T) {
	for _, tc := range []struct{ question, period string }{
		{"troisième trimestre de 2010", "2010-Q3"}, {"2e trimestre 2018", "2018-Q2"}, {"2024-Q4", "2024-Q4"}, {"mars 2020", "2020-03"},
	} {
		if got := economyPeriod(tc.question); got != tc.period {
			t.Errorf("%s : %s", tc.question, got)
		}
	}
	for _, tc := range []struct{ value, unit, request, want string }{
		{"12345", "M€", "en milliards d euros", "12.345"},
		{"-1250", "M€", "en milliards d euros au dixieme", "-1.3"},
		{"10000", "M€", "en milliards d euros", "10"},
		{"0", "M€", "en milliards d euros", "0"},
		{"12340.03", "M€", "en milliards d euros", "12.34003"},
		{"12.50", "% du PIB", "en milliards d euros", "12.50"},
	} {
		item := answerItem{Facts: []answerFact{{Value: tc.value, Unit: tc.unit, Period: "2010-Q3", SourceID: "statistique"}}}
		presentSeriesObservation(&item, tc.request)
		if fact := item.Facts[0]; fact.Value != tc.want || fact.SourceID != "statistique" || fact.Period != "2010-Q3" {
			t.Errorf("%+v → %+v", tc, fact)
		}
	}
}

func TestEconomicMonetaryScope(t *testing.T) {
	var row record
	if err := json.Unmarshal([]byte(`{"id":"dette-locale","title":"Dette des communes","unit":"M€","frequency":"Q","observations":[["2010-Q3","12345","provisoire"]]}`), &row); err != nil {
		t.Fatal(err)
	}
	item := newAnswerItem("dette-locale", "Dette des communes", site+"/economie/")
	item.Sources = []answerSource{{ID: "table", Document: "Tableau trimestriel", URL: "https://example.org/dettes"}}
	for _, test := range []struct {
		query string
		found bool
	}{
		{"Dette des communes en milliards d’euros au troisième trimestre 2010", true},
		{"Dette des communes de Pologne en milliards d’euros au troisième trimestre 2010", false},
		{"Dette des communes hors hôpitaux en milliards d’euros au troisième trimestre 2010", false},
		{"Dette des communes en milliards d’euros au troisième trimestre 2012", false},
	} {
		result := selectRetrievalSeriesFacts(retrievalQuery{topic: normalize(test.query), question: test.query}, item, row)
		if got := len(result.Facts); (got == 1) != test.found {
			t.Fatalf("%s : %+v", test.query, result.Facts)
		}
	}
}

func TestReadersCanSearchTheSameEditionConcurrently(t *testing.T) {
	c := &snapshot{}
	entered, resume := make(chan struct{}, 2), make(chan struct{})
	defer close(resume)
	item := newAnswerItem("port", "Balisage des chenaux", site+"/questions/")
	item.Sources = []answerSource{{ID: "registre", Document: "Plan des chenaux", URL: "https://example.org/chenaux"}}
	index := makeRetrievalIndex(func(emit func(retrievalItem)) {
		emit(retrievalItem{collection: "droit", item: item, expand: func([]candidate, bool) []answerItem {
			entered <- struct{}{}
			<-resume
			return []answerItem{item}
		}})
	})
	c.retrieval.index = &index
	for range 2 {
		go func() { _, _ = c.retrieval.find(c, []retrievalQuery{{topic: "balisage des chenaux"}}) }()
	}
	for range 2 {
		select {
		case <-entered:
		case <-time.After(2 * time.Second):
			t.Fatal("les recherches sur l’édition chargée se bloquent mutuellement")
		}
	}
}
