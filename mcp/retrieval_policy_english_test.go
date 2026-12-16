package main

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"testing/synctest"
)

func TestEnglishPolicyIndexUsesOnlyReviewedCurrentRecords(t *testing.T) {
	c := &snapshot{root: fixture(t), commit: strings.Repeat("a", 40), byID: map[string]int{"rail": 0}, Measures: []measure{{ID: "rail", Revision: 2}}}
	read := func(p englishItemPresentation) (englishEdition, error) {
		data, err := json.Marshal(map[string]any{
			"version": 1, "language": "en", "sourceCommit": c.commit,
			"policies":   []englishItemPresentation{p},
			"retirement": json.RawMessage(`[{"id":"age","versionId":"age-v1","url":"/en/","conditions":[{}],"method":{"url":"/en/method/#pension-criteria"}}]`),
		})
		if err != nil {
			t.Fatal(err)
		}
		writeCorpusFixtureFile(t, c.root, englishEditionPath, data)
		c.englishDigest = fmt.Sprintf("%x", sha256.Sum256(data))
		return c.readEnglishEdition()
	}
	p := englishItemPresentation{ID: "rail", Version: "rail-v2", Title: "Reopen stations", Summary: "Restore village trains", Review: "editorial", DetailURL: "/en/records/rail/"}
	ed, err := read(p)
	if err != nil || len(ed.policyTerms["station"]) != 1 || len(ed.policyTerms["village"]) != 1 || len(ed.terms) != 0 {
		t.Fatal("missing or mixed terms", err)
	}
	p.Version = "rail-v1"
	if _, err := read(p); err != invalidCorpus {
		t.Fatal("stale link accepted")
	}
	p.DetailURL = ""
	if ed, err := read(p); err != nil || len(ed.policies) != 1 || len(ed.policyTerms) != 0 {
		t.Fatal("historical display copy entered retrieval", err)
	}
	p.Version = "rail-v2"
	p.Review = "machine"
	if ed, err := read(p); err != nil || len(ed.policyTerms) != 0 {
		t.Fatal("machine translation entered retrieval", err)
	}
}

func TestEnglishDiscoveryRequiresSubjectBeyondName(t *testing.T) {
	ed := englishEdition{stories: map[string]englishStory{}, terms: storyIndex{}}
	story := englishStory{ID: "farm", Title: "Robin North-West on farming", Description: "Crop insurance", OriginalURL: "/breves/farm/"}
	ed.addStory(story)
	c := snapshot{Candidates: []candidate{{ID: "north-west", Name: "Robin North-West"}}}
	for q, want := range map[string]int{"North-West train stations": 0, "Robin North-West tram fares": 0, "North-West crop insurance": 1, "Robin North-West on farming": 1} {
		names, topic := c.answerCandidates(normalize(q))
		if got := ed.discover(q, topic, len(names) != 0); len(got.stories) != want {
			t.Errorf("%q: got %d articles", q, len(got.stories))
		}
	}
}

func TestEnglishPoliciesRespectScopeAndKeepEvidence(t *testing.T) {
	ed := englishEdition{policies: map[string]englishItemPresentation{}, policyTerms: storyIndex{}}
	idx := retrievalIndex{publicIDs: map[string]int{}}
	for i, id := range []string{"older", "newer", "elsewhere", "withdrawn", "history"} {
		v := id + "-v2"
		ed.policies[v] = englishItemPresentation{ID: id, Version: v, Title: "Restore tram routes", Summary: "Reopen village stations"}
		ed.policyTerms.addText(v, "Restore tram routes", "Reopen village stations", "")
		item := answerItem{ID: id, Version: v, Person: "a", Title: "Rétablir les lignes de tramway", Status: "campagne", Date: fmt.Sprintf("2026-02-%02d", i+1)}
		switch id {
		case "elsewhere":
			item.Person = "b"
		case "withdrawn":
			item.Status = "archive"
		case "history":
			item.Version = id + "-v3"
		}
		idx.appendRankItem(retrievalItem{recipe: "mesure", item: item, facets: &catalogueFacets{Type: "mesure", Candidate: item.Person, Scope: item.Status}})
	}
	q := retrievalQuery{people: []candidate{{ID: "a"}}}
	for _, topic := range []string{"tram routes", "village stations", "tram"} {
		d := ed.discover("Alpha "+topic, topic, true)
		for _, f := range []*answerConstraints{nil, {Type: "mesure", Candidates: []string{"a"}}} {
			if got := d.mergePolicies(&idx, []int{0}, q, f); !slices.Equal(got, []int{1, 0}) {
				t.Errorf("%s: ranking or duplicate %v", topic, got)
			}
		}
		for _, f := range []answerConstraints{{Type: "breve"}, {Candidates: []string{"b"}}, {Theme: "housing"}} {
			if got := d.mergePolicies(&idx, nil, q, &f); len(got) != 0 {
				t.Fatal("escaped filters", got)
			}
		}
		if got := d.mergePolicies(&idx, nil, q, &answerConstraints{Scope: "archive"}); !slices.Equal(got, []int{3}) {
			t.Fatal("incorrect archive selection", got)
		}
	}
	if got := ed.discover("village", "village", false).mergePolicies(&idx, nil, retrievalQuery{}, nil); len(got) > 0 {
		t.Fatal("one generic word promoted a summary")
	}
	if got := ed.discover("tram routes", "tram routes", false).mergePolicies(&idx, nil, retrievalQuery{}, nil); !slices.Equal(got, []int{2, 1, 0}) {
		t.Fatal("unstable ordering across candidates", got)
	}
	if idx.items[1].item.Title != "Rétablir les lignes de tramway" {
		t.Fatal("English text replaced original record")
	}
}

func TestEnglishPolicyMatchesKeepCalculatorInView(t *testing.T) {
	ed := englishEdition{policies: map[string]englishItemPresentation{}, policyTerms: storyIndex{}}
	idx := retrievalIndex{publicIDs: map[string]int{}}
	idx.appendRankItem(retrievalItem{item: answerItem{ID: "calculator", Status: "simulateur"}})
	for _, id := range []string{"a", "b", "c", "d"} {
		version := id + "-v1"
		ed.policies[version] = englishItemPresentation{ID: id, Version: version, Title: "Freeze rents", Summary: "Cap rent increases"}
		ed.policyTerms.addText(version, "Freeze rents", "Cap rent increases", "")
		idx.appendRankItem(retrievalItem{recipe: "mesure", item: answerItem{ID: id, Version: version, Person: id}})
	}
	d := ed.discover("rent increases", "rent increases", false)
	if got := d.mergePolicies(&idx, []int{1, 0, 2}, retrievalQuery{}, nil); !slices.Equal(got, []int{0, 1, 2, 3, 4}) {
		t.Fatalf("tool lost or duplicated: %v", got)
	}
}

func TestServingStorePreloadsReviewedEnglishRecords(t *testing.T) {
	rev := strings.Repeat("a", 40)
	root := compiledFixture(t, rev)
	manifest, err := os.ReadFile(filepath.Join(root, "build.json"))
	if err != nil {
		t.Fatal(err)
	}
	var marker map[string]any
	if err := json.Unmarshal(manifest, &marker); err != nil {
		t.Fatal(err)
	}
	edition := []byte(fmt.Sprintf(`{"version":1,"language":"en","sourceCommit":%q,
	"policies":[{"id":"mesure","versionId":"mesure-v0","title":"Rail stations","summary":"Reopen stations","review":"editorial","detailUrl":"/en/records/mesure/"}],
	"retirement":[{"id":"age","versionId":"age-v1","url":"/en/","conditions":[{}],"method":{"url":"/en/method/#pension-criteria"}}]}`, rev))
	marker["english"] = map[string]string{englishEditionPath: fmt.Sprintf("%x", sha256.Sum256(edition))}
	data, err := json.Marshal(marker)
	if err != nil {
		t.Fatal(err)
	}
	writeCorpusFixtureFile(t, root, "build.json", data)
	writeCorpusFixtureFile(t, root, "api/contrat-donnees.json", []byte(`{"version":1,"collections":{"corpus":1,"presentations-en":1}}`))
	writeCorpusFixtureFile(t, root, englishEditionPath, edition)
	synctest.Test(t, func(t *testing.T) {
		s := servingStore(t.Context(), root, nil)
		synctest.Wait()
		if s.current == nil {
			t.Fatal("missing snapshot")
		}
		cache := &s.current.english
		if cache.err != nil || len(cache.data.policyTerms["station"]) != 1 {
			t.Fatalf("English terms unavailable before first query: %v", cache.err)
		}
	})
}
