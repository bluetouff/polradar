package main

import (
	"slices"
	"testing"
)

func TestEnglishExplainerRanking(t *testing.T) {
	ed := englishEdition{stories: map[string]englishStory{}, terms: storyIndex{}}
	for _, doc := range []englishStory{
		{ID: "ports", Title: "Rules for ports", Description: "Shipping lanes", SearchTerms: "dredging estuaries tidal"},
		{ID: "water", Title: "Water supply", Description: "Water pipes", SearchTerms: "ports rules ports"},
		{ID: "bridges", Title: "Bridge repairs", Description: "Budget of 125,000 euros"},
		{ID: "fares", Title: "Train fares", Description: "Ticket prices", SearchTerms: "refund"},
		{ID: "seeds", Title: "Plant varieties", Description: "Plant breeding"},
		{ID: "cycling", Title: "Bicycle lanes", Description: "Cycle traffic"},
	} {
		ed.stories[doc.publicID()] = doc
		ed.terms.add(doc)
	}
	for q, id := range map[string]string{
		"How does dredging affect a tidal estuary?": "ports",
		"Rules for ports":        "ports",
		"125000 for the bridges": "bridges",
		"estuary estuary":        "",
		"What should one do?":    "",
		"dredging bananas":       "",
		"Cycle traffic":          "cycling",

		"fares refund":                           "fares",
		"fares refund opera hall weekend season": "",
	} {
		hits := ed.findStories(q)
		if (len(hits) == 0) != (id == "") || len(hits) > 0 && hits[0].ID != id {
			t.Errorf("%q: got %v, want %s", q, hits, id)
		}
	}
}

func TestEnglishExplainerMergePreservesEvidenceAndScope(t *testing.T) {
	e := englishStory{ID: "ports", OriginalURL: "/dossiers/ports/"}
	doc := answerItem{ID: "dossier-ports", Status: "dossier", URL: site + e.OriginalURL}
	idx := retrievalIndex{publicIDs: map[string]int{doc.ID: 0}, passages: map[string][]int{doc.ID: {1, 2}}}
	for _, text := range []string{"", "Ouverture", "Extrait précis"} {
		item := doc
		if text != "" {
			item.Passage = &documentPassage{Text: text}
		}
		idx.items = append(idx.items, retrievalItem{item: item, facets: &catalogueFacets{Type: "dossier"}})
	}
	idx.items = append(idx.items, retrievalItem{item: answerItem{ID: "other"}})
	check := func(rows, want []int, filters *answerConstraints) {
		t.Helper()
		got := idx.mergeStories(rows, []englishStory{e}, retrievalQuery{}, filters)
		if !slices.Equal(got, want) {
			t.Errorf("got %v, want %v", got, want)
		}
	}
	check([]int{3, 2}, []int{2, 3}, nil)
	check([]int{3}, []int{1, 3}, &answerConstraints{Type: "dossier"})
	check([]int{3}, []int{3}, &answerConstraints{Type: "breve"})
	check([]int{3, 0}, []int{1, 3}, nil)
	idx.items[1].item.Status = "archive"
	check(nil, []int{2}, nil)
	idx.items[0].item.URL = site + "/dossiers/other/"
	check(nil, nil, nil)
}

func TestEnglishExplainerTieIsStable(t *testing.T) {
	ed := englishEdition{stories: map[string]englishStory{}, terms: storyIndex{}}
	for _, slug := range []string{"west", "north", "east"} {
		doc := englishStory{ID: slug, Title: "Coastal transport"}
		ed.terms.add(doc)
		ed.stories[doc.publicID()] = doc
	}
	for range 20 {
		docs := ed.findStories("Coastal transport")
		if len(docs) != 2 || docs[0].ID != "east" || docs[1].ID != "north" {
			t.Fatalf("unstable order or unbounded results: %v", docs)
		}
	}
}

func TestEnglishBriefNativeRecordAndPassage(t *testing.T) {
	e := englishStory{ID: "port", Title: "Port expansion", Description: "New ferry terminal", URL: "/en/briefs/port/", OriginalURL: "/breves/port/", Coverage: "full"}
	ed := englishEdition{stories: map[string]englishStory{e.publicID(): e}}
	native := answerItem{ID: e.ID, Kind: "publication", URL: site + e.OriginalURL}
	passage := native
	passage.ID = e.publicID()
	passage.Passage = &documentPassage{Text: "Travaux sur le quai"}
	idx := retrievalIndex{publicIDs: map[string]int{e.publicID(): 0}, passages: map[string][]int{e.publicID(): {1}},
		items: []retrievalItem{{item: native, collection: "breves", facets: &catalogueFacets{Type: "breve", Candidates: []string{"alpha", "beta"}}}, {item: passage, collection: "passages"}}}
	q := retrievalQuery{people: []candidate{{ID: "beta", Name: "Bob Beta"}}}
	if got := idx.mergeStories(nil, []englishStory{e}, q, &answerConstraints{Type: "breve"}); !slices.Equal(got, []int{1}) {
		t.Fatalf("lost passage: %v", got)
	}
	if got := idx.mergeStories(nil, []englishStory{e}, q, &answerConstraints{Type: "dossier"}); len(got) != 0 {
		t.Fatal("ignored filter")
	}
	q.people = []candidate{{ID: "other", Name: "Another Person"}}
	if got := idx.mergeStories(nil, []englishStory{e}, q, nil); len(got) != 0 {
		t.Fatal("unrelated candidate")
	}
	for _, row := range []answerItem{native, passage} {
		p := englishPresentation("recherche", "documente", "")
		ed.attachItems(p, []answerItem{row, row})
		if len(p.Items) != 1 || p.Items[0].ID != row.ID || p.Items[0].URL != site+e.URL {
			t.Fatalf("missing translation: %v", p.Items)
		}
		bad := row
		bad.Status = "archive"
		if e.matches(bad) {
			t.Fatal("archive translated")
		}
		bad = row
		bad.URL = site + "/breves/other/"
		if e.matches(bad) {
			t.Fatal("wrong original")
		}
	}
}

func TestEnglishStoryDiscoveryAcrossFormats(t *testing.T) {
	ed := englishEdition{stories: map[string]englishStory{}, terms: storyIndex{}}
	for _, e := range []englishStory{
		{ID: "harbour", OriginalURL: "/breves/harbour/", Title: "Rail contracts for ports", Description: "New tenders"},
		{ID: "freight", OriginalURL: "/breves/freight/", Title: "Rail contracts for ports", Description: "Local jobs"},
		{ID: "harbour", OriginalURL: "/dossiers/harbour/", Title: "Coastal transport", Description: "Rail contracts for ports"},
		{ID: "schools", Title: "Literacy programmes", Description: "Teachers"},
		{ID: "water", Title: "Water supply", Description: "Canals"},
		{ID: "air", Title: "Air quality", Description: "Emissions"},
		{ID: "trees", Title: "Forest fires", Description: "Risk"},
		{ID: "crops", Title: "Annual harvest", Description: "Farming"},
	} {
		if !ed.addStory(e) {
			t.Fatal(e.ID)
		}
	}
	hits := ed.findStories("Railway procurement at the port")
	if len(hits) != 3 || hits[0].publicID() != "breve-freight" || hits[1].publicID() != "breve-harbour" || hits[2].publicID() != "dossier-harbour" {
		t.Fatalf("missing complementary result: %v", hits)
	}
	if exact := ed.findStories("Rail contracts for ports"); len(exact) != 2 {
		t.Fatalf("expanded exact title: %v", exact)
	}
	if hits := ed.findStories("How do ports work?"); len(hits) != 0 {
		t.Fatalf("one matched concept: %v", hits)
	}
}

func TestEnglishTopicAloneKeepsCatalogueOrder(t *testing.T) {
	ed := englishEdition{stories: map[string]englishStory{}, terms: storyIndex{}}
	ed.addStory(englishStory{ID: "earnings", Title: "Minimum wage in the textile sector", Description: "An earnings proposal", OriginalURL: "/breves/earnings/"})
	ed.addStory(englishStory{ID: "water", Title: "Clean water", Description: "New permits"})
	if hits := ed.findStories("  Minimum    wage? "); len(hits) != 0 {
		t.Fatal(hits)
	}
	if hits := ed.findStories("Textile sector minimum wage"); len(hits) != 1 || hits[0].ID != "earnings" {
		t.Fatal(hits)
	}
}

func TestEnglishDiscoveryAliases(t *testing.T) {
	for a, b := range map[string]string{
		"The hearing was called off": "Hearing cancelled",
		"A petition was lodged":      "Petition filed",
		"Visiting the port":          "Visited ports",
		"TV coverage":                "Television coverage",
		"Starting dates":             "Start dates",
		"Years out of work":          "Years of unemployment",
		"Funded by grants":           "Grant funding",
		"Eligible for training":      "Qualifies for training",
		"Kept pace with prices":      "Track prices",
		"Backing the contender":      "Endorse candidate",
		"Back office":                "Administrative",
		"Send it back":               "Return",
	} {
		if !slices.Equal(englishProseTerms(a), englishProseTerms(b)) {
			t.Errorf("%q vs %q", a, b)
		}
	}
	if slices.Contains(englishProseTerms("called officials"), "cancel") {
		t.Fatal("partial phrase expanded")
	}
}

func TestEnglishDiscoveryQuantities(t *testing.T) {
	for literal, digits := range map[string]string{
		"Three hundred tickets": "300 tickets",
		"TWENTY-SIX per cent":   "26%",
		"thirteen percent":      "13 %",
		"7,5 per cent":          "7.5%",
		".5%":                   "0.5%",
		"1,200 percent":         "1200%",
	} {
		got, want := englishProseTerms(literal), englishProseTerms(digits)
		if len(want) == 0 || !slices.Equal(got, want) {
			t.Errorf("%q %v vs %q %v", literal, got, digits, want)
		}
	}
	rate := englishProseTerms("five percent")
	for _, other := range []string{"5.5%", ".5%", "15%", "50%", "five cents", "five hundred"} {
		if slices.Equal(rate, englishProseTerms(other)) {
			t.Errorf("confused five percent with %q", other)
		}
	}
	idx := storyIndex{}
	idx.addText("test", "Back roads", "Steady pace", "three hundred")
	if len(idx["300"]) != 0 || len(idx["track"]) != 0 || len(idx["signature"]) != 0 {
		t.Fatal("inferred phrase from unrelated or unordered words")
	}
}

func TestEnglishStoryBudgetScope(t *testing.T) {
	docs := []englishStory{
		{ID: "single", Title: "Senate reviews energy budget", Description: "Wind farms"},
		{ID: "both", Title: "Senate reviews energy policy", Description: "Transport and energy budgets"},
		{ID: "art", Title: "Museum exhibits", Description: "New artists"},
		{ID: "crops", Title: "Farm harvest", Description: "Wheat prices"},
		{ID: "school", Title: "School meals", Description: "Teachers"},
		{ID: "water", Title: "Water supply", Description: "Canals"},
	}
	for brief := range 2 {
		docs[0].OriginalURL, docs[1].OriginalURL = "", ""
		docs[brief].OriginalURL = "/breves/" + docs[brief].ID + "/"
		for range 2 {
			ed := englishEdition{stories: map[string]englishStory{}, terms: storyIndex{}}
			for _, d := range docs {
				if !ed.addStory(d) {
					t.Fatal(d.ID)
				}
			}
			for query, want := range map[string]string{
				"Energy budgets under Senate review": "both",
				"Energy budget under Senate review":  "single",
				"Energy budgets Senate reviews wind": "single",
				"Senate reviews energy budget":       "single",
			} {
				got := ed.findStories(query)
				if len(got) == 0 || got[0].ID != want {
					t.Errorf("%q: got %v, want %s", query, got, want)
				}
			}
			slices.Reverse(docs)
		}
	}
}

// Both documents cover the same terms. The overview contains one of
// them only in its body. Neither the format nor insertion order decides.
func TestEnglishStoryFocusAcrossFormats(t *testing.T) {
	for brief := range 2 {
		docs := []englishStory{
			{ID: "broad", Title: "Coastal rail", Description: "Harbour investment", SearchTerms: "tunnel ferry port lighthouse access weather road dredging tidal cranes shipping"},
			{ID: "focused", Title: "Coastal works", Description: "Rail tunnel under the harbour"},
			{ID: "grain", Title: "Grain harvest", Description: "Wheat"},
			{ID: "dairy", Title: "Dairy markets", Description: "Prices"},
			{ID: "trees", Title: "Forest fires", Description: "Risk"},
			{ID: "health", Title: "Health policy", Description: "Care"},
		}
		docs[brief].OriginalURL = "/breves/" + docs[brief].ID + "/"
		for range 2 {
			ed := englishEdition{stories: map[string]englishStory{}, terms: storyIndex{}}
			for _, d := range docs {
				if !ed.addStory(d) {
					t.Fatal(d.ID)
				}
			}
			hits := ed.findStories("Rail tunnel at the coastal harbour")
			if len(hits) != 2 || hits[0].ID != "focused" || hits[1].ID != "broad" {
				t.Fatalf("topic coverage: %v", hits)
			}
			if exact := ed.findStories("Coastal rail"); len(exact) != 1 || exact[0].ID != "broad" {
				t.Fatalf("exact title: %v", exact)
			}
			slices.Reverse(docs)
		}
	}
}

func TestEnglishFocusProtectsDistinctiveTitle(t *testing.T) {
	top := storyMatch{vocabulary: 100, score: 12, lead: 2, titleFrequency: 2}
	other := storyMatch{vocabulary: 25, score: 11, lead: 3, titleFrequency: 8}
	if other.moreFocusedThan(top, 2) {
		t.Fatal("lost the most distinctive title match")
	}
	other.titleFrequency = 2
	if !other.moreFocusedThan(top, 2) {
		t.Fatal("ignored better lead coverage")
	}
	other.lead = 2
	if other.moreFocusedThan(top, 2) {
		t.Fatal("shortness alone changed the order")
	}
	top.titleFrequency, other.titleFrequency = 12, 6
	if other.moreFocusedThan(top, 1) {
		t.Fatal("weak title advantage changed the order")
	}
	other.titleFrequency = 5
	if !other.moreFocusedThan(top, 1) {
		t.Fatal("ignored distinctive headline")
	}
	top.weight, other.weight = 11, 5
	if other.moreFocusedThan(top, 1) {
		t.Fatal("short headline displaced a much more complete match")
	}
}

func TestEnglishSharedStoryNeedsAllCandidates(t *testing.T) {
	e := englishStory{ID: "rail", OriginalURL: "/breves/rail/"}
	people := []candidate{{ID: "a", Name: "Anne Alpha"}, {ID: "b", Name: "Bill Beta"}}
	item := answerItem{ID: e.ID, Kind: "publication", URL: site + e.OriginalURL}
	passage := item
	passage.ID = e.publicID()
	passage.Passage = &documentPassage{Text: "Projet régional"}
	idx := retrievalIndex{publicIDs: map[string]int{e.publicID(): 0}, items: []retrievalItem{
		{item: item, facets: &catalogueFacets{Candidates: []string{"a", "b"}}},
		{item: passage, collection: "passages"},
		{item: answerItem{Person: "a"}},
	}}
	shared := func() bool { return idx.sharedStoryFirst([]int{1, 2}, []englishStory{e}, people) }
	if !shared() {
		t.Fatal("joint record lost behind an individual result")
	}
	idx.items[0].facets.Candidates = []string{"a"}
	if shared() {
		t.Fatal("partial coverage")
	}
	idx.items[0].text = "anne alpha et bill beta"
	if !shared() {
		t.Fatal("full names on original record ignored")
	}
	if idx.sharedStoryFirst([]int{2, 1}, []englishStory{e}, people) || idx.sharedStoryFirst([]int{1}, nil, people) {
		t.Fatal("unrelated result promoted")
	}
	idx.items[0].item.Status = "archive"
	if shared() {
		t.Fatal("unverified parent")
	}
}
