package main

import (
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestPublishedDataBatchVersionedEvidence(t *testing.T) {
	s := publishedStore(t)
	c, err := s.load()
	if err != nil {
		t.Fatal(err)
	}
	args := dataArgs{ExpectedRevision: c.commit, Reads: []dataRead{
		{Collection: "mesures", ID: "attal-retraites-1", Version: 1},
		{Collection: "relations", ID: "question-proposition:retraites-conditions-depart:attal-retraites-1-v1"},
		{Collection: "preuves", ID: "attal-retraites-1", Version: 1},
		{Collection: "catalogue", ID: "source-lci-restos-debat-16-novembre"},
		{Collection: "mesures", ID: "mesure-test-absente"},
	}}
	h := handler(s, openUsage(t.TempDir(), time.Now()))
	rpc := runTool(h, "polradar_donnees", args)
	var wire struct {
		Result struct {
			IsError bool   `json:"isError"`
			Output  output `json:"structuredContent"`
		}
	}
	if rpc.Code != 200 || json.Unmarshal(rpc.Body.Bytes(), &wire) != nil || wire.Result.IsError || wire.Result.Output.Commit != c.commit {
		t.Fatalf("invalid grouped response: %s", rpc.Body)
	}
	expected := map[string]string{
		"/lectures/0/etat": "documente", "/lectures/0/publication/versionDemandee": "attal-retraites-1-v1",
		"/lectures/1/etat": "documente", "/lectures/1/publication/publication/id": args.Reads[1].ID,
		"/lectures/2/publication/resultats/0/versionId": "attal-retraites-1-v1", "/lectures/3/etat": "documente",
		"/lectures/4/etat": "sans-resultat",
	}
	if c.commit == answerLegacyCommit {
		expected["/lectures/1/etat"] = "partiel"
		expected["/lectures/1/motif"] = "collection_indisponible"
		delete(expected, "/lectures/1/publication/publication/id")
		if got, _ := answerAt(wire.Result.Output.Data, "/lectures/1/publication"); got != nil {
			t.Fatalf("legacy read supplied a relation from an unavailable collection: %v", got)
		}
	}
	for path, want := range expected {
		if got, _ := answerAt(wire.Result.Output.Data, path); got != want {
			t.Errorf("%s: %v, want %v", path, got, want)
		}
	}
	args.ExpectedRevision = strings.Repeat("0", 40)
	if _, _, err := c.publicDataContext(t.Context(), args); !errors.Is(err, errRevision) {
		t.Errorf("a stale revision was accepted: %v", err)
	}
}

func TestGroupedReadRejectsMixedFilters(t *testing.T) {
	c := &snapshot{}
	first := dataRead{Collection: "mesures", ID: "exemple"}
	second := dataRead{Collection: "preuves", ID: "autre", Version: 1}
	for _, a := range []dataArgs{
		{Reads: []dataRead{first}}, {Reads: []dataRead{first, first}},
		{Reads: []dataRead{first, second}, Query: "attribué"},
		{Reads: []dataRead{first, {Collection: "sources", ID: "notice", Version: 1}}},
		{Reads: []dataRead{first, {Collection: "catalogue", ID: "../../prive"}}},
	} {
		if _, _, err := c.publicDataContext(t.Context(), a); !errors.Is(err, errFilter) {
			t.Errorf("unsupported batch accepted: %v", err)
		}
	}
}

func TestGroupedReadSelectsOnlyTheExactEvidence(t *testing.T) {
	source := answerSource{ID: "document", URL: "https://example.org/corpus#p1", Passage: "Section 1"}
	passage := documentPassage{ID: "passage-01", Source: source, Text: "12 personnes", ClaimIDs: []string{"affirmation-01"}}
	item := newAnswerItem("measure", "Une mesure", "https://polradar.fr/mesures/measure/")
	item.Passage = &passage
	item.Passages = []documentPassage{{ID: "passage-02", Source: answerSource{ID: "document", URL: "https://example.org/corpus#p2", Passage: "Section 2"}}}
	item.Facts = []answerFact{
		{ClaimID: "affirmation-01", Value: "12", SourceID: "document", URLSource: source.URL, SourcePassage: source.Passage},
		{ClaimID: "affirmation-02", Value: "42", SourceID: "document", URLSource: source.URL + "3", SourcePassage: "Section 2"},
	}
	for _, key := range []string{"affirmation-01", "passage-01"} {
		selected, ok := selectReadEvidence(item, key)
		if !ok || selected.Passage.ID != passage.ID || len(selected.Facts) != 1 || selected.Facts[0].Value != "12" || len(selected.Passages) != 0 {
			t.Errorf("unexpected evidence for %s: %+v", key, selected)
		}
	}
	if _, ok := selectReadEvidence(item, "affirmation-02"); ok {
		t.Fatal("an unrelated source passage was returned as evidence")
	}
}

func TestPublishedGroupedReadReopensOriginalPassage(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition historique antérieure aux citations rattachées")
	}
	const id = "melenchon-travaux-infrastructures-culturelles"
	const version = 1
	index, ok := c.byID[id]
	if !ok || c.passagesDigest == "" {
		t.Fatal("Fiche publiée ou catalogue de passages absent")
	}
	m := c.Measures[index]
	pos := slices.IndexFunc(c.history[id], func(v edition) bool { return v.Number == version })
	if pos < 0 {
		t.Fatal("Version publiée absente")
	}
	m = c.versionMeasure(m, c.history[id][pos])
	answer := newDocumentaryAnswer("proposition")
	answer.Results = []answerItem{c.measureAnswer(m)}
	answer.finish(1, "Pièce documentaire")
	if err := c.answerLocatedPassages(t.Context(), &answer, "Reprendre les grands travaux culturels pour remédier"); err != nil {
		t.Fatal(err)
	}
	if passage := answer.Results[0].Passage; passage == nil || passage.Nature != "citation-originale" {
		t.Fatalf("Citation originale introuvable : %+v", passage)
	}
	issued, _, err := finalizeAnswer(answer, "dossier")
	if err != nil {
		t.Fatal(err)
	}
	passage := issued.(documentaryAnswer).Results[0].Passage
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	request := dataArgs{ExpectedRevision: c.commit, Reads: []dataRead{
		{Collection: "preuves", ID: id, Version: version, EvidenceID: passage.ID},
		{Collection: "preuves", ID: "attal-retraites-1", Version: 1, EvidenceID: passage.ID},
	}}
	wire := runTool(h, "polradar_donnees", request)
	var rpc struct {
		Result struct {
			IsError bool   `json:"isError"`
			Output  output `json:"structuredContent"`
		} `json:"result"`
	}
	if json.Unmarshal(wire.Body.Bytes(), &rpc) != nil || wire.Code != 200 || rpc.Result.IsError || rpc.Result.Output.Commit != c.commit {
		t.Fatalf("Lecture groupée : %s", wire.Body)
	}
	for key, want := range map[string]string{
		"/lectures/0/etat": "documente", "/lectures/0/publication/resultats/0/versionId": id + "-v1",
		"/lectures/0/publication/resultats/0/passageIndexe/id":     passage.ID,
		"/lectures/0/publication/resultats/0/passageIndexe/nature": "citation-originale",
		"/lectures/0/publication/resultats/0/sources/0/passage":    passage.Source.Passage,
		"/lectures/1/motif": "preuve_non_localisee",
	} {
		if got, _ := answerAt(rpc.Result.Output.Data, key); got != want {
			t.Errorf("%s = %v, attendu %s", key, got, want)
		}
	}
}
