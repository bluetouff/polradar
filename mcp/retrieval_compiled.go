package main

import (
	"bufio"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

const (
	compiledRetrievalPath = "api/index-preuves.txt"
	// Bump the format when changing the corpus-to-postings or recipe rules.
	compiledRetrievalVersion  = 5
	compiledRetrievalLimit    = 10 << 20 // Also fits the existing static archive reader.
	compiledRetrievalExpanded = 32 << 20
	compiledRetrievalLine     = 1 << 20
)

type compiledRetrievalHeader struct {
	Version   int    `json:"version"`
	Site      string `json:"site"`
	Corpus    string `json:"corpus"`
	Search    string `json:"recherche,omitempty"`
	Passages  string `json:"passages,omitempty"`
	Lexicon   string `json:"lexicon"`
	Items     int    `json:"items"`
	Terms     int    `json:"terms"`
	Published int    `json:"passagesPublies"`
}

type compiledRetrievalItem struct {
	Facets     *catalogueFacets `json:"filtres,omitempty"`
	Collection string           `json:"collection"`
	Item       *answerItem      `json:"item,omitempty"`
	MeasureID  string           `json:"mesure,omitempty"`
	TieURL     string           `json:"urlTri,omitempty"`
	Names      string           `json:"noms,omitempty"`
	Recipe     string           `json:"recette,omitempty"`
}

type compiledRetrievalTerm struct {
	Term     string `json:"terme"`
	Postings []byte `json:"documents"`
}

func retrievalLexiconDigest() string {
	return fmt.Sprintf("%x", sha256.Sum256(lexicalJSON))
}

func packRetrievalPostings(postings []uint32) []byte {
	packed := make([]byte, 0, len(postings))
	var previous uint32
	for _, posting := range postings {
		id := posting &^ retrievalTitleBit
		packed = binary.AppendUvarint(packed, uint64(id-previous)<<1|uint64(posting>>31))
		previous = id
	}
	return packed
}

func unpackRetrievalPostings(packed []byte, count int) ([]uint32, error) {
	if len(packed) == 0 {
		return nil, invalidCorpus
	}
	postings := make([]uint32, 0, min(len(packed), count))
	var previous uint64
	for len(packed) != 0 {
		value, consumed := binary.Uvarint(packed)
		delta := value >> 1
		if consumed <= 0 || delta >= uint64(count) || previous+delta >= uint64(count) || len(postings) != 0 && delta == 0 {
			return nil, invalidCorpus
		}
		previous += delta
		postings = append(postings, uint32(previous)|uint32(value&1)<<31)
		packed = packed[consumed:]
	}
	return postings, nil
}

func (c *snapshot) writeCompiledRetrieval(w io.Writer, index retrievalIndex) error {
	encoder := json.NewEncoder(w)
	baseCount := len(index.items)
	for baseCount > 0 && index.items[baseCount-1].collection == "passages" {
		baseCount--
	}
	if err := encoder.Encode(compiledRetrievalHeader{compiledRetrievalVersion, c.commit, c.corpusDigest, c.publicSearchDigest, c.passagesDigest,
		retrievalLexiconDigest(), len(index.items), len(index.postings), len(index.items) - baseCount}); err != nil {
		return err
	}
	for _, row := range index.items[:baseCount] {
		entry := compiledRetrievalItem{Collection: row.collection, Recipe: row.recipe, Facets: row.facets}
		if row.recipe == "mesure" {
			// The fiche already lives in the corpus. Store the tie-break fields
			// and render the full item only when it is returned by a search.
			entry.MeasureID, entry.TieURL = row.item.ID, row.item.Sources[0].URL
		} else {
			entry.Item = &row.item
			var names []string
			for _, person := range c.Candidates {
				if row.item.Person == "" && row.matchesPeople([]candidate{person}) {
					names = append(names, normalize(person.Name))
				}
			}
			entry.Names = strings.Join(names, " | ")
		}
		if err := encoder.Encode(entry); err != nil {
			return err
		}
	}
	for _, term := range slices.Sorted(maps.Keys(index.postings)) {
		if err := encoder.Encode(compiledRetrievalTerm{term, packRetrievalPostings(index.postings[term])}); err != nil {
			return err
		}
	}
	return nil
}

func (c *snapshot) readCompiledRetrievalIndex() (retrievalIndex, error) {
	return c.readCompiledRetrievalIndexContext(context.Background())
}

func (c *snapshot) readCompiledRetrievalIndexContext(ctx context.Context) (retrievalIndex, error) {
	if err := ctx.Err(); err != nil {
		return retrievalIndex{}, err
	}
	if c.compiledRetrievalDigest == "" {
		return retrievalIndex{}, invalidCorpus
	}
	path := filepath.Join(c.root, compiledRetrievalPath)
	stat, err := os.Lstat(path)
	if err != nil || !stat.Mode().IsRegular() || stat.Size() <= 0 || stat.Size() > compiledRetrievalLimit {
		return retrievalIndex{}, invalidCorpus
	}
	file, err := os.Open(path)
	if err != nil {
		return retrievalIndex{}, err
	}
	defer file.Close()
	checksum := sha256.New()
	raw := io.TeeReader(io.LimitReader(file, compiledRetrievalLimit+1), checksum)
	decoded, err := gzip.NewReader(base64.NewDecoder(base64.StdEncoding, raw))
	if err != nil {
		return retrievalIndex{}, invalidCorpus
	}
	defer decoded.Close()
	bounded := &io.LimitedReader{R: decoded, N: compiledRetrievalExpanded + 1}
	scan := bufio.NewScanner(bounded)
	scan.Buffer(make([]byte, 16<<10), compiledRetrievalLine)
	read := func(value any) bool {
		return ctx.Err() == nil && scan.Scan() && json.Unmarshal(scan.Bytes(), value) == nil
	}
	var header compiledRetrievalHeader
	if !read(&header) || header.Version != compiledRetrievalVersion || header.Site != c.commit || header.Corpus != c.corpusDigest || header.Search != c.publicSearchDigest || header.Passages != c.passagesDigest ||
		header.Lexicon != retrievalLexiconDigest() || header.Items <= 0 || header.Items > 100_000 || header.Terms <= 0 || header.Terms > 300_000 {
		return retrievalIndex{}, invalidCorpus
	}
	if header.Published < 0 || header.Published > header.Items {
		return retrievalIndex{}, invalidCorpus
	}
	// Reserve the bounded row count once. Growing this slice while loading
	// passages otherwise copies every ranked document several times.
	index := retrievalIndex{
		items:     make([]retrievalItem, 0, header.Items),
		postings:  make(map[string][]uint32, header.Terms),
		publicIDs: make(map[string]int, header.Items-header.Published),
	}
	for range header.Items - header.Published {
		var packed compiledRetrievalItem
		if !read(&packed) {
			return retrievalIndex{}, invalidCorpus
		}
		item, valid := c.compiledRankItem(packed)
		if !valid || item.ID == "" || item.Title == "" || len(item.Sources) == 0 || len(item.Sources) > answerSourceLimit {
			return retrievalIndex{}, invalidCorpus
		}
		row := retrievalItem{collection: packed.Collection, item: item, text: packed.Names, recipe: packed.Recipe, facets: packed.Facets}
		if !c.bindCompiledRetrievalItem(&row) {
			return retrievalIndex{}, invalidCorpus
		}
		index.appendRankItem(row)
	}
	previous := ""
	// Published rows are already ordered, size bounded and hashed in this
	// edition. Reuse those bytes and the compiled postings instead of storing
	// two copies of every paragraph, locator and publisher.
	if err := c.readPublishedPassages(ctx, &index, func(entry retrievalItem) {
		if entry.item.Person == "" {
			p := entry.item.Passage
			entry.text = normalize(strings.Join([]string{entry.item.Title, entry.item.ID, entry.item.Author, entry.item.Summary, entry.item.Date, entry.text, p.Source.Document, p.Source.Passage, p.Text}, " "))
		} else {
			entry.text = ""
		}
		index.appendRankItem(entry)
	}); err != nil || len(index.items) != header.Items {
		return retrievalIndex{}, invalidCorpus
	}
	for range header.Terms {
		var line compiledRetrievalTerm
		if !read(&line) || line.Term <= previous {
			return retrievalIndex{}, invalidCorpus
		}
		docs, err := unpackRetrievalPostings(line.Postings, header.Items)
		if err != nil {
			return retrievalIndex{}, err
		}
		index.postings[line.Term], previous = docs, line.Term
	}
	if scan.Scan() || scan.Err() != nil || bounded.N == 0 || hex.EncodeToString(checksum.Sum(nil)) != c.compiledRetrievalDigest {
		return retrievalIndex{}, invalidCorpus
	}
	return index, ctx.Err()
}

func (c *snapshot) compiledRankItem(packed compiledRetrievalItem) (answerItem, bool) {
	if packed.Recipe != "mesure" {
		if packed.Item == nil || packed.MeasureID != "" || packed.TieURL != "" {
			return answerItem{}, false
		}
		return *packed.Item, true
	}
	i, ok := c.byID[packed.MeasureID]
	if !ok || packed.Item != nil || answerDocumentURL(packed.TieURL) == "" {
		return answerItem{}, false
	}
	m := c.Measures[i]
	item := answerItem{ID: m.ID, Title: m.Title, Person: m.Candidate, Sources: []answerSource{{URL: packed.TieURL}}}
	item.Status, item.Author, item.URL = m.Scope, m.DisplayAuthor, measureURL(m.ID, m.Revision)
	if packed.Collection == "archives" {
		item.Status = "archive"
	}
	if dayOK(m.Checked) {
		item.Date, item.Kind = m.Checked, "consultation"
	}
	for _, v := range c.history[m.ID] {
		if v.Number == m.Revision {
			item.Version = v.ID
			break
		}
	}
	return item, true
}

func (c *snapshot) bindCompiledRetrievalItem(entry *retrievalItem) bool {
	switch entry.recipe {
	case "":
		return true
	case "mesure":
		i, ok := c.byID[entry.item.ID]
		if !ok || (entry.collection != "mesures" && entry.collection != "archives") || c.Measures[i].Candidate != entry.item.Person {
			return false
		}
		archive := entry.collection == "archives"
		entry.selectFacts = func(query retrievalQuery, _ answerItem) answerItem {
			m := c.Measures[i]
			item := c.measureAnswer(m)
			if archive {
				item.Status = "archive"
			}
			item.Facts = slices.DeleteFunc(item.Facts, func(fact answerFact) bool {
				return answerFactURL(fact, item.Sources) == ""
			})
			return c.selectRetrievalProgrammeFacts(query, item, m)
		}
	case "question":
		id, ok := strings.CutPrefix(entry.item.ID, "question:")
		if !ok || entry.collection != "questions" || !documentaryNodeID.MatchString(id) {
			return false
		}
		entry.expand = func(people []candidate, archive bool) []answerItem {
			if len(people) == 0 {
				return nil
			}
			d, err := c.dossiers()
			if err != nil {
				return nil
			}
			question, err := d.questionDocument(id)
			if err != nil {
				return nil
			}
			return c.expandRetrievalQuestion(question, people, archive)
		}
	case "serie":
		if entry.collection != "economie" || !documentaryNodeID.MatchString(entry.item.ID) {
			return false
		}
		entry.selectFacts = func(query retrievalQuery, item answerItem) answerItem {
			rows, err := c.answerRecords("economie")
			if err == nil {
				for _, row := range rows {
					if row.str("id") == item.ID {
						return selectRetrievalSeriesFacts(query, item, row)
					}
				}
			}
			return answerItem{}
		}
	default:
		return false
	}
	return true
}

func precompileRetrieval(root string) error {
	c, err := (&store{root: root, build: true}).load()
	if err != nil {
		return fmt.Errorf("chargement du corpus pour précompiler les preuves : %w", err)
	}
	index, err := c.buildRetrievalIndex()
	if err != nil {
		return fmt.Errorf("lecture du catalogue public de recherche : %w", err)
	}
	checksum := sha256.New()
	if err := writeRetrievalArtifact(filepath.Join(c.root, compiledRetrievalPath), func(file *os.File) error {
		text := base64.NewEncoder(base64.StdEncoding, io.MultiWriter(file, checksum))
		compressed, err := gzip.NewWriterLevel(text, gzip.BestSpeed)
		if err != nil {
			return err
		}
		writeErr := c.writeCompiledRetrieval(compressed, index)
		closeCompressed, closeText := compressed.Close(), text.Close()
		if err := errors.Join(writeErr, closeCompressed, closeText); err != nil {
			return err
		}
		st, err := file.Stat()
		if err != nil {
			return err
		}
		if st.Size() > compiledRetrievalLimit {
			return fmt.Errorf("index de preuves hors budget : %d / %d octets", st.Size(), compiledRetrievalLimit)
		}
		return nil
	}); err != nil {
		return err
	}
	var marker map[string]json.RawMessage
	if err := readData(filepath.Join(c.root, "build.json"), 4096, &marker); err != nil {
		return err
	}
	c.compiledRetrievalDigest = hex.EncodeToString(checksum.Sum(nil))
	marker["retrievalIndexSHA256"], _ = json.Marshal(c.compiledRetrievalDigest)
	if _, err := c.readCompiledRetrievalIndex(); err != nil {
		return fmt.Errorf("lecture de l’index précompilé : %w", err)
	}
	if err := writeRetrievalArtifact(filepath.Join(c.root, "build.json"), func(file *os.File) error {
		return json.NewEncoder(file).Encode(marker)
	}); err != nil {
		return err
	}
	fmt.Printf("Index de preuves : %d entrées, %d termes, édition %s.\n", len(index.items), len(index.postings), c.commit)
	return nil
}

func writeRetrievalArtifact(path string, write func(*os.File) error) error {
	file, err := os.CreateTemp(filepath.Dir(path), ".preuves-")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	err = write(file)
	if err == nil {
		err = file.Chmod(0644)
	}
	closeErr := file.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(file.Name(), path)
}
