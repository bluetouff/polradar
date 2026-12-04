package main

import (
	"cmp"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"slices"
)

const (
	answerSupplementLimit           = 8
	answerSupplementBytes           = 24 << 10
	answerShortSupplementBytes      = 16 << 10
	answerSupplementTotalBytes      = 48 << 10
	answerShortSupplementTotalBytes = 24 << 10
)

type passageIdentity struct {
	DocumentID, Version, Person, Author, Status string
	Nature, SourceID, URL, Locator, Text        string
	ReferenceKey                                string
}

func passageReferenceKey(p documentPassage) string {
	if len(p.References) == 0 {
		return ""
	}
	links := slices.Clone(uniqueAnswerEntries(p.References))
	slices.SortFunc(links, func(a, b answerLink) int {
		return cmp.Or(cmp.Compare(a.URL, b.URL), cmp.Compare(a.Label, b.Label))
	})
	encoded, _ := json.Marshal(links)
	return string(encoded)
}

func indexedPassageIdentity(item answerItem, p documentPassage) passageIdentity {
	return passageIdentity{item.ID, item.Version, item.Person, item.Author, item.Status,
		p.Nature, p.Source.ID, p.Source.URL, p.Source.Passage, p.Text, passageReferenceKey(p)}
}

func stableAnswerID(prefix string, identity any) string {
	encoded, _ := json.Marshal(identity)
	sum := sha256.Sum256(encoded)
	return prefix + hex.EncodeToString(sum[:16])
}

func sameAnswerSource(a, b answerSource) bool {
	return a.ID == b.ID && a.URL == b.URL && a.Passage == b.Passage
}

func passageMatchesFact(p documentPassage, fact answerFact) bool {
	return fact.SourceID != "" && fact.SourceID == p.Source.ID && fact.URLSource == p.Source.URL &&
		fact.SourcePassage != "" && fact.SourcePassage == p.Source.Passage && fact.SourceStatus == ""
}

// Order passages for retention without asserting that words such as “sauf”
// establish an exception in law. A fact is matched by its exact citation.
func passagePriority(item answerItem, p documentPassage) int {
	for _, fact := range item.Facts {
		if passageMatchesFact(p, fact) {
			return 0
		}
	}
	text := normalize(p.Source.Passage + " " + p.Text)
	switch {
	case answerHas(text, "condition", "conditions", "sous reserve", "en cas de", "a condition", "uniquement"):
		return 1
	case answerHas(text, "exception", "exceptions", "sauf", "exclu", "exclus", "exclues", "derogation"):
		return 2
	case answerHas(text, "calendrier", "entree en vigueur", "a compter", "a partir du", "a partir de"):
		return 3
	case answerHas(text, "contradiction", "contredit", "contrairement", "version contradictoire"):
		return 4
	default:
		return 5
	}
}

func sortAnswerPassages(item answerItem, passages []documentPassage) {
	type rankedPassage struct {
		documentPassage
		priority int
	}
	ranked := make([]rankedPassage, len(passages))
	for i, p := range passages {
		ranked[i] = rankedPassage{p, passagePriority(item, p)}
	}
	slices.SortFunc(ranked, func(a, b rankedPassage) int {
		return cmp.Or(cmp.Compare(a.priority, b.priority),
			cmp.Compare(a.Source.URL, b.Source.URL),
			cmp.Compare(a.Source.Passage, b.Source.Passage),
			cmp.Compare(a.ID, b.ID))
	})
	for i, p := range ranked {
		passages[i] = p.documentPassage
	}
}

func (item *answerItem) addIndexedPassage(other *documentPassage) {
	if other == nil {
		return
	}
	p := *other
	p.ID = stableAnswerID("passage-", indexedPassageIdentity(*item, p))
	if item.Passage == nil {
		item.Passage = &p
		return
	}
	if item.Passage.ID == "" {
		primary := *item.Passage
		primary.ID = stableAnswerID("passage-", indexedPassageIdentity(*item, primary))
		item.Passage = &primary
	}
	if item.Passage.ID == p.ID || slices.ContainsFunc(item.Passages, func(old documentPassage) bool { return old.ID == p.ID }) {
		return
	}
	passages := append(slices.Clone(item.Passages), p)
	sortAnswerPassages(*item, passages)
	if len(passages) > answerSupplementLimit {
		passages = passages[:answerSupplementLimit]
		item.PassagesTruncated = true
	}
	item.Passages = passages
}

// These links retain the documented relationship, without treating any other
// excerpt from the same document as corroboration.
func linkPassageClaims(item *answerItem, p *documentPassage) {
	p.ClaimIDs = nil
	for i := range item.Facts {
		fact := &item.Facts[i]
		if !passageMatchesFact(*p, *fact) {
			continue
		}
		fact.ClaimID = stableAnswerID("affirmation-", []string{item.ID, item.Version, item.Person, item.Author, item.Status,
			fact.Label, fact.Value, fact.Unit, fact.Period, fact.Basis, fact.Condition})
		p.ClaimIDs = append(p.ClaimIDs, fact.ClaimID)
	}
	slices.Sort(p.ClaimIDs)
	p.ClaimIDs = slices.Compact(p.ClaimIDs)
}

func rankResponsePassages(item *answerItem) []documentPassage {
	if item.Passage != nil {
		p := *item.Passage
		if p.ID == "" {
			p.ID = stableAnswerID("passage-", indexedPassageIdentity(*item, p))
		}
		item.Passage = &p
	}
	if len(item.Passages) == 0 {
		return nil
	}
	item.Facts = slices.Clone(item.Facts)
	if item.Passage != nil {
		linkPassageClaims(item, item.Passage)
	}
	passages := slices.Clone(item.Passages)
	sortAnswerPassages(*item, passages)
	for i := range passages {
		linkPassageClaims(item, &passages[i])
	}
	return passages
}

// Bound additions per item and across a whole dossier, preserving the legacy
// passage. Keep excerpts whole: cutting the end can reverse their meaning.
func boundAnswerPassages(result *documentaryAnswer, itemLimit, totalLimit int) {
	type rankedPassage struct {
		passage  documentPassage
		item     int
		priority int
	}
	var ranked []rankedPassage
	for i := range result.Results {
		item := &result.Results[i]
		for _, p := range rankResponsePassages(item) {
			ranked = append(ranked, rankedPassage{p, i, passagePriority(*item, p)})
		}
		item.Passages = nil
	}
	// Within each priority, the ranking of documents and passages is already fixed.
	slices.SortStableFunc(ranked, func(a, b rankedPassage) int { return cmp.Compare(a.priority, b.priority) })
	usedByItem := make([]int, len(result.Results))
	for _, row := range ranked {
		item := &result.Results[row.item]
		data, _ := json.Marshal(row.passage)
		cost := len(data) + 1 // JSON array separator, or both delimiters for the first entry.
		if len(item.Passages) == 0 {
			cost++
		}
		if usedByItem[row.item]+cost > itemLimit || cost > totalLimit || len(item.Passages) == answerSupplementLimit {
			item.PassagesTruncated = true
			continue
		}
		item.Passages = append(item.Passages, row.passage)
		usedByItem[row.item] += cost
		totalLimit -= cost
	}
	for _, item := range result.Results {
		if item.PassagesTruncated && answerDocumentURL(item.URL) != "" {
			result.Links = append(result.Links, answerLink{"Consulter le document de « " + item.Title + " »", item.URL})
		}
	}
}
