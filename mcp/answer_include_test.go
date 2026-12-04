package main

import (
	"errors"
	"testing"
)

func TestPublishedIncludedLawAndFundingOwnTheirEvidence(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	question := "question-sante-aide-a-mourir"
	base, baseEmpty, err := c.answer(answerArgs{Question: question})
	if err != nil {
		t.Fatal(err)
	}
	value, empty, err := c.answer(answerArgs{Question: question, Include: []string{"currentLaw", "funding"}})
	if err != nil || empty != baseEmpty {
		t.Fatalf("included response unavailable: %v", err)
	}
	result := value.(documentaryAnswer)
	if len(result.Parts) != 3 || result.Parts[0].ID != "document" || result.Parts[1].ID != "juridique" || result.Parts[2].ID != "financement" {
		t.Fatalf("primary evidence or requested sections missing: %+v", result.Parts)
	}
	if c.commit == answerLegacyCommit {
		if !baseEmpty || len(result.Results) != 0 || result.Parts[1].Reason != "document_non_rattache" || result.Parts[2].Reason != "document_non_rattache" {
			t.Fatalf("absent legacy dossier attached unrelated evidence: %+v", result.Parts)
		}
		return
	}
	if baseEmpty || len(result.Results) == 0 || result.Results[0].ID != base.(documentaryAnswer).Results[0].ID {
		t.Fatal("the additional sections changed or lost the primary evidence")
	}
	if len(result.Parts[1].Items) == 0 || len(result.Results[result.Parts[1].Items[0]].Sources) == 0 {
		t.Fatalf("the documented question lost its linked law: %+v", result.Parts[1])
	}
}

func TestAnswerIncludeRejectsIncompatibleOptions(t *testing.T) {
	for _, args := range []answerArgs{
		{Question: "mesure-test", Include: []string{"funding", "funding"}},
		{Question: "mesure-test", Include: []string{"prices"}},
		{Question: "mesure-test", Include: []string{}},
		{Question: "mesure-test", Include: []string{"currentLaw"}, Mode: "recherche", Cursor: "debut"},
	} {
		if err := validateAnswerArgs(args); !errors.Is(err, errFilter) {
			t.Errorf("invalid arguments accepted: %v", err)
		}
	}
}
