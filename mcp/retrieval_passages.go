package main

import (
	"bufio"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// An excerpt and its attribution travel together, including in compact answers.
type documentPassage struct {
	ID         string       `json:"id,omitempty"`
	Nature     string       `json:"nature"`
	Text       string       `json:"texte"`
	Source     answerSource `json:"source"`
	References []answerLink `json:"references,omitempty"`
	ClaimIDs   []string     `json:"affirmationsAuMemeRepere,omitempty"`
}

type fichePassageBinding struct {
	Source   string
	Version  string
	Position *int
	Termes   []string
}

type publishedPassage struct {
	Parent, Nature, Texte, Repere, URL, Document string
	Archive                                      bool
	References                                   []struct{ Document, URL string }
	Rattachement                                 *fichePassageBinding
}

// Reconcile the edition, position and publisher with the actual fiche. The
// catalogue cannot assign an arbitrary source or candidate to a quotation.
func (c *snapshot) boundPassage(row publishedPassage, item *answerItem) (string, bool) {
	b := row.Rattachement
	id, ok := strings.CutPrefix(row.Parent, "mesure-")
	n, exists := c.byID[id]
	if !ok || !exists || b.Position == nil || len(b.Termes) > 24 {
		return "", false
	}
	m := c.Measures[n]
	if *b.Position < 0 || *b.Position >= len(m.SourceRefs) || (m.Scope == "archive") != row.Archive {
		return "", false
	}
	ref := m.SourceRefs[*b.Position]
	doc, ok := c.bySource[b.Source]
	if !ok || ref.SourceID != b.Source || ref.Locator != row.Repere || !slices.ContainsFunc(c.history[id], func(v edition) bool { return v.Number == m.Revision && v.ID == b.Version }) {
		return "", false
	}
	source := c.answerCitation(ref)
	url := row.URL
	nature := row.Nature
	if nature == "texte-editorial" {
		if row.Document != m.Title || row.Texte != ref.Locator || row.URL != measureURL(id, m.Revision) || len(row.References) != 1 || row.References[0].Document != doc.Title {
			return "", false
		}
		url = row.References[0].URL
		nature = "repere-documentaire"
	} else if row.Document != doc.Title || len(row.References) != 0 {
		return "", false
	}
	base, _, _ := strings.Cut(url, "#")
	original, _, _ := strings.Cut(doc.URL, "#")
	if base != original || answerDocumentURL(url) == "" {
		return "", false
	}
	for _, term := range b.Termes {
		if len(term) > 400 || strings.ContainsAny(term, " \n\t\r") {
			return "", false
		}
	}
	source.URL = url
	item.Version, item.Person, item.Author, item.Status = b.Version, m.Candidate, m.DisplayAuthor, m.Scope
	if c.people[m.Candidate].WithdrawnOn != "" {
		item.Status = "archive"
	}
	if dayOK(m.Checked) {
		item.Date, item.Kind = m.Checked, "consultation"
	}
	item.URL = measureURL(id, m.Revision)
	item.Passage = &documentPassage{Nature: nature, Text: row.Texte, Source: source}
	item.Sources = []answerSource{source}
	return strings.Join(b.Termes, " "), true
}

func passageFile(path, want string, limit int64) ([]byte, error) {
	raw, err := hex.DecodeString(want)
	if err != nil || len(raw) != sha256.Size {
		return nil, invalidCorpus
	}
	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() || info.Size() <= 0 || info.Size() > limit {
		return nil, invalidCorpus
	}
	file, err := os.Open(path)
	if err != nil {
		return nil, invalidCorpus
	}
	defer file.Close()
	// Read one extra byte to reject a file that grew since Lstat.
	data := make([]byte, info.Size()+1)
	n, err := io.ReadFull(file, data)
	if err != io.ErrUnexpectedEOF || int64(n) != info.Size() {
		return nil, invalidCorpus
	}
	data = data[:n]
	hash := sha256.Sum256(data)
	if !bytes.Equal(hash[:], raw) {
		return nil, invalidCorpus
	}
	return data, nil
}

func (c *snapshot) addPublishedPassages(index *retrievalIndex) error {
	return c.readPublishedPassages(context.Background(), index, index.add)
}

func (c *snapshot) readPublishedPassages(ctx context.Context, index *retrievalIndex, appendItem func(retrievalItem)) error {
	if c.passagesDigest == "" {
		return nil
	} // Earlier editions predate the passage export.
	dir := filepath.Join(c.root, "api", "passages")
	data, err := passageFile(filepath.Join(dir, "catalogue.json"), c.passagesDigest, 64<<10)
	if err != nil {
		return err
	}
	var manifest struct {
		Version, Passages int
		Lots              []string
		TextesIntegraux   map[string]struct{ Licence, SHA256Original string }
	}
	if json.Unmarshal(data, &manifest) != nil || manifest.Version != 1 || len(manifest.Lots) > 512 || manifest.Passages < 0 || manifest.Passages > 100_000-len(index.items) {
		return invalidCorpus
	}
	count := 0
	seen := map[string]bool{}
	for _, digest := range manifest.Lots {
		if err := ctx.Err(); err != nil {
			return err
		}
		if len(digest) != 64 || seen[digest] {
			return invalidCorpus
		}
		seen[digest] = true
		data, err := passageFile(filepath.Join(dir, digest+".txt"), digest, 512<<10)
		if err != nil {
			return err
		}
		scan := bufio.NewScanner(bytes.NewReader(data))
		for scan.Scan() {
			if err := ctx.Err(); err != nil {
				return err
			}
			var row publishedPassage
			if json.Unmarshal(scan.Bytes(), &row) != nil {
				return invalidCorpus
			}
			id, ok := index.publicIDs[row.Parent]
			if !ok || row.Texte == "" || row.Repere == "" || row.Document == "" || answerDocumentURL(row.URL) == "" ||
				row.Nature != "texte-editorial" && row.Nature != "citation-originale" || row.Nature == "texte-editorial" && answerPageURL(row.URL) == "" ||
				count >= manifest.Passages {
				return invalidCorpus
			}
			parent := index.items[id].item
			item := newAnswerItem(row.Parent, parent.Title, parent.URL)
			sourceID := row.Parent
			if original, ok := strings.CutPrefix(row.Parent, "source-"); ok {
				ref, exists := c.bySource[original]
				if !exists || strings.SplitN(ref.URL, "#", 2)[0] != strings.SplitN(row.URL, "#", 2)[0] {
					return invalidCorpus
				}
				sourceID = original
				index.items[id].item.Content = "extraits"
			}
			source := answerSource{ID: sourceID, Document: row.Document, URL: row.URL, Passage: row.Repere}
			item.Person, item.Author, item.Status = parent.Person, parent.Author, parent.Status
			if row.Archive {
				item.Status = "archive"
			}
			if row.Nature == "texte-editorial" {
				item.Date, item.Kind = parent.Date, parent.Kind
				if parent.Status == item.Status {
					item.Version = parent.Version
				}
			}
			item.Passage = &documentPassage{Nature: row.Nature, Text: row.Texte, Source: source}
			for _, ref := range row.References {
				if ref.Document == "" || answerDocumentURL(ref.URL) == "" {
					return invalidCorpus
				}
				item.Passage.References = append(item.Passage.References, answerLink{ref.Document, ref.URL})
			}
			item.addSource(source)
			terms := ""
			if row.Rattachement != nil {
				var valid bool
				terms, valid = c.boundPassage(row, &item)
				if !valid {
					return invalidCorpus
				}
				sourceRow, present := index.publicIDs["source-"+row.Rattachement.Source]
				if present && index.items[sourceRow].item.Content == "notice-seule" {
					index.items[sourceRow].item.Content = "reperes-documentaires"
				}
			}
			appendItem(retrievalItem{collection: "passages", item: item, text: c.people[item.Person].Name + " " + terms})
			count++
		}
		if scan.Err() != nil {
			return invalidCorpus
		}
	}
	if count != manifest.Passages {
		return invalidCorpus
	}
	for key, doc := range manifest.TextesIntegraux {
		id, ok := index.publicIDs["source-"+key]
		digest, err := hex.DecodeString(doc.SHA256Original)
		if !ok || index.items[id].item.Content != "extraits" || err != nil || len(digest) != sha256.Size || answerDocumentURL(doc.Licence) == "" {
			return invalidCorpus
		}
		index.items[id].item.Content = "texte-integral"
	}
	return nil
}

// Attach a located original to the same fiche version and the same reference
// already selected by the answer (including its publication-date filters).
func (c *snapshot) answerLocatedPassages(ctx context.Context, result *documentaryAnswer, query string) error {
	if c.passagesDigest == "" || !slices.ContainsFunc(result.Results, func(i answerItem) bool { _, ok := c.byID[i.ID]; return ok && i.Version != "" }) {
		return nil
	}
	terms := tokenSet(retrievalTerms(query))
	return c.retrieval.withIndex(ctx, c, func(index *retrievalIndex) {
		for i := range result.Results {
			item := &result.Results[i]
			var best *documentPassage
			bestScore := 0
			for _, pos := range index.passages["mesure-"+item.ID] {
				row := index.items[pos].item
				p := row.Passage
				if p == nil || p.Nature != "citation-originale" || row.Version != item.Version || row.Person != item.Person || row.Status != item.Status {
					continue
				}
				if !slices.ContainsFunc(item.Sources, func(s answerSource) bool { return s.ID == p.Source.ID && s.Passage == p.Source.Passage }) {
					continue
				}
				score := 0
				for t := range tokenSet(retrievalTerms(p.Text)) {
					if programmePassageTerm(terms, t) {
						score++
					}
				}
				if score > bestScore {
					best, bestScore = p, score
				}
			}
			if best == nil {
				continue
			}
			other := *item
			other.Passage, other.Passages = best, nil
			if item.Passage == nil || (bestScore >= 2 && item.Passage.Nature == "repere-documentaire") {
				previous := *item
				item.Passage, item.Passages = best, nil
				mergePassages(item, previous)
			} else {
				mergePassages(item, other)
			}
		}
	})
}

// Only an explicit field attribution can turn an editorial reference into a
// link to a particular original passage. Otherwise cite the versioned fiche.
func (c *snapshot) editorialPassage(item answerItem, m measure, key, label, text string) documentPassage {
	source := c.measureFieldSource(m, key)
	if source.ID == "" {
		source = editorialMeasureSource(item)
		source.Passage = label
	}
	return documentPassage{Nature: "texte-editorial", Text: text, Source: source}
}

// Score the original, untruncated field values.
type scoredMeasurePassage struct {
	passage documentPassage
	score   int
}

func (c *snapshot) measurePassageCandidates(item answerItem, m measure, query string, allLocators bool) []scoredMeasurePassage {
	if item.Version != "" {
		history := c.history[m.ID]
		pos := slices.IndexFunc(history, func(v edition) bool { return v.ID == item.Version })
		if pos < 0 {
			return nil
		}
		// A cited historical fiche owns its text, field references and qualifiers.
		if history[pos].Number != m.Revision {
			m = c.versionMeasure(m, history[pos])
		}
	}
	var candidates []scoredMeasurePassage

	terms := tokenSet(retrievalTerms(query))
	preferred := requestedFicheFields(query)
	type field struct {
		key, label string
		value      *string
	}
	fields := []field{
		{"description", "Présentation", &m.Description}, {"title", "Intitulé", &m.Title},
		{"beneficiaries", "Bénéficiaires", m.Beneficiaries}, {"timing", "Calendrier", m.Timing}, {"financing", "Financement", m.Financing},
	}
	overlap := func(value string) int {
		score := 0
		for word := range tokenSet(retrievalTerms(value)) {
			if programmePassageTerm(terms, word) {
				score++
			}
		}
		return score
	}
	for _, f := range fields {
		if f.value == nil || strings.TrimSpace(*f.value) == "" {
			continue
		}
		score := 2 * overlap(*f.value)
		if score > 0 && programmeAsksDuration(query) && programmeDurationValue.MatchString(normalize(*f.value)) {
			score += len(terms) + 1
		}
		if slices.ContainsFunc(preferred, func(w measureField) bool { return w.key == f.key && w.value(m) != nil }) {
			score += 5 * (len(terms) + 1)
		}
		p := c.editorialPassage(item, m, f.key, f.label, *f.value)
		candidates = append(candidates, scoredMeasurePassage{p, score})
	}
	for _, ref := range m.SourceRefs {
		if ref.Locator == "" {
			continue
		}
		s := c.answerCitation(ref)
		if s.ID == "" || s.URL == "" {
			continue
		}
		if fact := ref.documentedFact(s.URL); fact != nil {
			pieces := []string{fact.Label + " : " + fact.ValeurCitable, fact.Period, fact.Basis, fact.Condition}
			value := strings.Join(slices.DeleteFunc(pieces, func(s string) bool { return s == "" }), " · ")
			// A term in the subject of a fact is stronger than the same term
			// appearing only in an exception for a different group.
			score := 2*overlap(ref.Fact.Subject+" "+fact.Label) + overlap(value)
			candidates = append(candidates, scoredMeasurePassage{documentPassage{Nature: "donnee-documentee", Text: value, Source: s}, score})
		}
		if score := 2 * overlap(ref.Locator); score >= 4 || allLocators {
			candidates = append(candidates, scoredMeasurePassage{documentPassage{Nature: "repere-documentaire", Text: ref.Locator, Source: s}, score})
		}
	}
	return candidates
}

func (c *snapshot) attachMeasurePassages(item *answerItem, m measure, query string) {
	candidates := c.measurePassageCandidates(*item, m, query, false)
	slices.SortStableFunc(candidates, func(a, b scoredMeasurePassage) int { return b.score - a.score })
	for i, candidate := range candidates {
		// Always retain the best passage. Additional passages must match at least
		// two terms of the question, or one of its explicitly requested fields.
		if i != 0 && candidate.score < 4 {
			break
		}
		related := *item
		related.Passage = &candidate.passage
		related.Passages = nil
		related.PassagesTruncated = false
		mergePassages(item, related)
	}
}
