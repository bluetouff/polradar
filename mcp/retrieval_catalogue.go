package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

const publicSearchPath = "api/recherche.json"
const publicSearchLimit = 64 << 20 // Expanded catalogue budget shared with the web reader.

var navigateToDocument = regexp.MustCompile(`(?i)^(?:je cherche|je recherche|trouve[zr]?|cherche[zr]?|retrouve[zr]?|o[ùu] (?:lire|trouver|consulter))\s+(?:(?:le|la|les|un|une|des)\s+)?(?:dossiers?|documents?|sources?|simulateurs?)\s+(?:(?:sur|intitul[ée]e?)\s+)?(.+)$`)

// Verify the full title using its rarest posting, including homonymous works.
// The title can contain a person's name, an old date or a single word.
func (index *retrievalIndex) exactTitle(question string) []int {
	var rarest []uint32
	for _, term := range retrievalTerms(question) {
		rows := index.postings[term]
		if len(rows) == 0 {
			return nil
		}
		if rarest == nil || len(rows) < len(rarest) {
			rarest = rows
		}
	}
	title := normalize(question)
	var matches []int
	for _, posting := range rarest {
		id := int(posting &^ retrievalTitleBit)
		if posting&retrievalTitleBit != 0 && normalize(index.items[id].item.Title) == title {
			matches = append(matches, id)
		}
	}
	slices.SortFunc(matches, func(a, b int) int {
		x, y := index.items[a].item, index.items[b].item
		if x.ID == y.ID {
			return strings.Compare(x.Sources[0].URL, y.Sources[0].URL)
		}
		return strings.Compare(x.ID, y.ID)
	})
	return matches
}

// Keep the public catalogue identifiers on the evidence index. A native
// evidence record takes precedence over a navigation entry for the same ID.
func (entry retrievalItem) publicID() string {
	id := entry.item.ID
	switch {
	case entry.recipe == "mesure":
		return "mesure-" + id
	case entry.collection == "documents" || entry.collection == "archives" && len(entry.item.Sources) > 0 && entry.item.Sources[0].ID == id:
		return "source-" + id
	case entry.recipe == "question":
		return "question-" + strings.TrimPrefix(id, "question:")
	case entry.recipe == "serie":
		return "indicateur-" + id
	case entry.collection == "breves":
		return "breve-" + id
	case entry.collection == "verifications":
		return "verification-" + id
	case entry.collection == "pages":
		return id
	default:
		return ""
	}
}

func (index *retrievalIndex) appendRankItem(entry retrievalItem) {
	if id := entry.publicID(); id != "" {
		index.publicIDs[id] = len(index.items)
	}
	index.items = append(index.items, entry)
}

// Older editions without a signed search catalogue still have their native
// records. A declared catalogue must be read in full and match the edition.
func (c *snapshot) addPublicSearchPages(index *retrievalIndex) error {
	if c.publicSearchDigest == "" {
		return nil
	}
	filename := filepath.Join(c.root, publicSearchPath)
	info, err := os.Lstat(filename)
	if err != nil || !info.Mode().IsRegular() || info.Size() <= 0 || info.Size() > publicSearchLimit {
		return invalidCorpus
	}
	file, err := os.Open(filename)
	if err != nil {
		return invalidCorpus
	}
	defer file.Close()
	digest := sha256.New()
	reader := &io.LimitedReader{R: file, N: info.Size() + 1}
	decoder := json.NewDecoder(io.TeeReader(reader, digest))
	if token, err := decoder.Token(); err != nil || token != json.Delim('[') {
		return invalidCorpus
	}
	for count := 0; decoder.More(); count++ {
		var row struct{ ID, Type, Title, URL, Text, Candidate, Scope, WithdrawnOn string }
		if count >= 100_000 || decoder.Decode(&row) != nil || len(row.ID) > 200 || !documentaryNodeID.MatchString(row.ID) {
			return invalidCorpus
		}
		if _, covered := index.publicIDs[row.ID]; covered {
			continue
		}
		// Primary source links are taken exclusively from the source register.
		// The other web entries point to public editorial pages on Polradar.
		if row.Type == "source" || row.Type == "mesure" || row.Title == "" {
			continue
		}
		u, err := url.Parse(row.URL)
		if err != nil || !strings.HasPrefix(row.URL, "/") || strings.HasPrefix(row.URL, "//") ||
			u.Host != "" || u.User != nil || strings.Contains(u.Path, "\\") || strings.TrimSuffix(u.Path, "/") != strings.TrimSuffix(path.Clean(u.Path), "/") {
			return invalidCorpus
		}
		page := answerPageURL(row.URL)
		if page == "" {
			return invalidCorpus
		}
		item := newAnswerItem(row.ID, answerText(row.Title, 300), page)
		item.Status = row.Type
		if person, ok := c.people[row.Candidate]; ok {
			item.Person = person.ID
		}
		if row.Scope == "archive" || row.Type == "candidat" && (row.WithdrawnOn != "" || c.people[item.Person].WithdrawnOn != "") {
			item.Status = "archive"
		}
		item.addSource(answerSource{ID: row.ID, Document: item.Title, URL: page, Passage: "Page du catalogue public de Polradar"})
		index.add(retrievalItem{collection: "pages", item: item, text: answerText(row.Text, retrievalProgrammeTextLimit)})
	}
	if token, err := decoder.Token(); err != nil || token != json.Delim(']') {
		return invalidCorpus
	}
	if _, err := decoder.Token(); err != io.EOF || reader.N != 1 || hex.EncodeToString(digest.Sum(nil)) != c.publicSearchDigest {
		return invalidCorpus
	}
	return nil
}

func (c *snapshot) catalogueQuestion(question string) (string, bool) {
	key := strings.TrimSpace(question)
	if !documentaryNodeID.MatchString(key) {
		return key, false
	}
	if _, ok := c.byID[key]; ok {
		return "mesure-" + key, true
	}
	if _, ok := c.bySource[key]; ok {
		return "source-" + key, true
	}
	kind, _, ok := strings.Cut(key, "-")
	return key, ok && answerHas("mesure source question indicateur breve verification vote evenement agenda candidat dossier evolution sondage theme outil", kind)
}

func (c *snapshot) discoverDocuments(question, key string, exact bool) (documentaryAnswer, error) {
	result := newDocumentaryAnswer("recherche")
	people, topic := c.answerCandidates(normalize(question))
	if exact {
		people = nil
	}
	query := retrievalQuery{question: key, topic: topic, people: people, dates: answerDates(question), archive: asksRetrievalArchive(topic), discovery: true, exactID: exact}
	results, err := c.retrieval.find(c, []retrievalQuery{query})
	if err != nil {
		return result, err
	}
	if len(results) == 0 {
		result.finish(0, "")
		return result, nil
	}
	result.Results = results
	if exact {
		result.finish(len(results), "Pièce identifiée dans le catalogue de cette édition.")
	} else {
		result.describe("partiel", "pieces_connexes", "Ouvrez le document ou le passage associé à chaque résultat.")
	}
	return result, nil
}
