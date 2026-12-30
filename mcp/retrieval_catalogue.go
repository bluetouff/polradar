package main

import (
	"context"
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
		if posting&retrievalTitleBit != 0 && index.items[id].collection != "passages" && normalize(index.items[id].item.Title) == title {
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
	if (entry.collection == "debats" || entry.collection == "archives" && strings.HasPrefix(entry.item.ID, entry.item.Version+"--")) &&
		entry.item.Person != "" && len(entry.item.Sources) == 1 &&
		timedDebateSource(entry.item.Sources[0]) {
		if index.debates == nil {
			index.debates = map[string][]int{}
		}
		index.debates[entry.item.Person] = append(index.debates[entry.item.Person], len(index.items))
	}
	if entry.collection == "passages" {
		if index.passages == nil {
			index.passages = map[string][]int{}
		}
		index.passages[entry.item.ID] = append(index.passages[entry.item.ID], len(index.items))
		if p := entry.item.Passage; p != nil && strings.HasPrefix(entry.item.ID, "mesure-") && entry.item.Version != "" && p.Source.ID != entry.item.ID {
			key := "source-" + p.Source.ID
			index.passages[key] = append(index.passages[key], len(index.items))
		}
	}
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
		var row struct {
			ID, Title, URL, Text, WithdrawnOn string
			catalogueFacets
		}
		if count >= 100_000 || decoder.Decode(&row) != nil || len(row.ID) > 200 || !documentaryNodeID.MatchString(row.ID) {
			return invalidCorpus
		}
		if existing, covered := index.publicIDs[row.ID]; covered {
			index.items[existing].facets = &row.catalogueFacets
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
		index.add(retrievalItem{collection: "pages", item: item, facets: &row.catalogueFacets, text: answerText(row.Text, retrievalProgrammeTextLimit)})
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

func (c *snapshot) discoverDocumentPage(ctx context.Context, question, key string, exact bool, offset int) (documentaryAnswer, error) {
	return c.discoverFilteredDocuments(ctx, question, key, exact, offset, nil, nil, nil)
}
func (c *snapshot) discoverFilteredDocuments(ctx context.Context, question, key string, exact bool, offset int, filters *answerConstraints, discovery *englishDiscovery, debate *debateQuery) (documentaryAnswer, error) {
	result := newDocumentaryAnswer("recherche")
	result.Constraints = filters
	people, topic := c.answerCandidates(normalize(question))
	if filters != nil {
		if done, err := c.answerConstrained(ctx, &result, answerArgs{Question: question, Constraints: filters, Mode: "recherche"}, topic, people); done || err != nil {
			return result, err
		}
	}
	// The law is indexed by birth intervals. Return the cited row even when
	// the year is inside an interval and never appears in its label.
	if !exact && filters == nil && len(people) == 0 && shortRetirementQuery(question, topic) {
		row, handled, err := c.answerEconomicScenario(answerArgs{Question: question}, topic)
		if err != nil {
			return result, err
		}
		if handled {
			row.Intent = result.Intent
			if offset > 0 {
				row.Results = []answerItem{}
				row.describe("sans-resultat", "aucune_correspondance", "Aucune autre génération pour cette recherche.")
			}
			return row, nil
		}
	}
	if exact {
		people = nil
	}
	query := retrievalQuery{question: key, topic: topic, people: people, dates: answerDates(question), archive: asksRetrievalArchive(topic), discovery: true, exactID: exact}
	err := c.retrieval.withIndex(ctx, c, func(index *retrievalIndex) {
		ranked := index.rank(query)
		var opening *documentPassage
		openingParent := -1
		debateFirst := -1
		if exact || len(ranked) == 1 && normalize(index.items[ranked[0]].item.Title) == normalize(question) {
			// The first result remains the original catalogue record, even when
			// the document has multiple pages of passages.
			if len(ranked) != 0 {
				parent := index.items[ranked[0]]
				pieces := index.passages[parent.publicID()]
				if len(pieces) > 0 {
					// Keep archived excerpts on their own labelled records.
					pick := slices.IndexFunc(pieces, func(n int) bool {
						return opensOnDocument(parent, index.items[n]) && (filters == nil || index.inScope(n, *filters))
					})
					if pick >= 0 {
						openingParent, opening = ranked[0], index.items[pieces[pick]].item.Passage
						pieces = slices.Delete(slices.Clone(pieces), pick, pick+1)
					}
					ranked = append(slices.Clone(ranked), pieces...)
				}
			}
		}
		if filters != nil {
			ranked = slices.DeleteFunc(slices.Clone(ranked), func(id int) bool { return !index.inScope(id, *filters) })
		}
		ranked = index.distinctPassages(ranked)
		var stories []englishStory
		if !exact && openingParent < 0 {
			if discovery != nil && (len(ranked) == 0 || normalize(index.items[ranked[0]].item.Title) != normalize(question)) {
				stories = discovery.stories
				if discovery.proposalQuestion && len(people) == 1 {
					// An explicit question about a candidate's proposal leads with
					// a matching record, with reporting still reachable below it.
					ranked = index.mergeStories(ranked, stories, query, filters)
					ranked = discovery.mergePolicies(index, ranked, query, filters)
				} else {
					ranked = discovery.mergePolicies(index, ranked, query, filters)
					ranked = index.mergeStories(ranked, stories, query, filters)
				}
			}
			index.preferEditorialKind(ranked, question)
			index.spreadDocuments(ranked)
			if debate != nil && (len(ranked) == 0 || normalize(index.items[ranked[0]].item.Title) != normalize(question)) {
				if id, found := c.rankDebatePassage(index, *debate); found {
					debateFirst = id
					page := pageOfDebate(index.items[id].item.URL)
					ranked = slices.DeleteFunc(slices.Clone(ranked), func(other int) bool { return pageOfDebate(index.items[other].item.URL) == page })
					ranked = append([]int{id}, ranked...)
				}
			}
		}
		if len(people) > 1 && !index.sharedStoryFirst(ranked, stories, people) {
			first := make([]int, 0, len(people))
			for _, person := range people {
				pos := slices.IndexFunc(ranked, func(i int) bool { return index.items[i].item.Person == person.ID })
				if pos >= 0 {
					first = append(first, ranked[pos])
				} else {
					result.Coverage.Unrepresented = append(result.Coverage.Unrepresented, person.Name)
				}
			}
			ranked = append(first, slices.DeleteFunc(ranked, func(i int) bool { return slices.Contains(first, i) })...)
		}
		limit := answerLimit
		if exact && offset == 0 {
			limit = 1
		}
		result.Coverage.Limit = limit
		end := min(len(ranked), offset+limit)
		for _, id := range ranked[min(offset, end):end] {
			entry := index.items[id]
			item := entry.item
			if entry.selectFacts != nil {
				item = entry.selectFacts(query, item)
			}
			if opening != nil && id == openingParent {
				item.Passage = opening
			}
			if id == debateFirst {
				item = c.debateAnswerItem(item)
				// Do not display a superseded summary when a later edition
				// retains the cited passage and documents a clarification.
				if current, _, ok := c.campaignVideoEvidence(*debate, item); ok {
					item = current
				}
			}
			result.Results = append(result.Results, item)
		}
		total := len(ranked)
		result.Coverage.Total = &total
		switch {
		case total == 0:
			result.finish(0, "")
			if filters != nil {
				result.describe("sans-resultat", "aucune_correspondance", "Aucun passage retrouvé avec ces filtres. Retirez un filtre ou précisez votre question.")
			}
		case end < total:
			result.Coverage.Next = &end
			result.describe("partiel", "liste_bornee", "Les résultats suivants sont disponibles dans la même édition.")
		case exact:
			result.describe("documente", "", "Pièce identifiée dans le catalogue de cette édition.")
		default:
			result.describe("partiel", "pieces_connexes", "Chaque résultat renvoie au document ou au passage retrouvé.")
		}
	})
	return result, err
}

func opensOnDocument(parent, piece retrievalItem) bool {
	if piece.item.Passage == nil {
		return false
	}
	if parent.item.Status == piece.item.Status {
		return true
	}
	// A source record can have no candidature status. Its linked fiche can
	// still locate the source in a campaign, party or orientation document.
	return piece.isFichePassage() && parent.publicID() == "source-"+piece.item.Passage.Source.ID &&
		parent.item.Status != "archive" && piece.item.Status != "archive"
}

func (index *retrievalIndex) distinctPassages(rows []int) []int {
	seen := map[passageIdentity]bool{}
	return slices.DeleteFunc(rows, func(i int) bool {
		item := index.items[i].item
		if item.Passage == nil {
			return false
		}
		key := indexedPassageIdentity(item, *item.Passage)
		if seen[key] {
			return true
		}
		seen[key] = true
		return false
	})
}

// A leading format request is a preference among already matched documents.
// Only an explicit catalogue filter may exclude other kinds of evidence.
func (index *retrievalIndex) preferEditorialKind(rows []int, question string) {
	word, _, _ := strings.Cut(normalize(question), " ")
	var kind string
	switch word {
	case "analyse", "analyses", "dossier", "dossiers", "analysis", "explainer", "explainers":
		kind = "dossier"
	case "breve", "breves", "brief", "briefs":
		kind = "breve"
	default:
		return
	}
	for pos, id := range rows {
		if index.inScope(id, answerConstraints{Type: kind}) {
			copy(rows[1:pos+1], rows[:pos])
			rows[0] = id
			return
		}
	}
}

// Schedule the strongest hits first, keeping the remaining evidence available
// through the same offsets and cursors. A fiche, its references and its excerpts
// can have different IDs but share a versioned URL. The source catalogue can
// also index the very same quotation at a different destination.
func (index *retrievalIndex) spreadDocuments(rows []int) {
	if len(rows) < answerLimit {
		return
	}
	type page struct {
		ids [answerLimit]int
		n   int
	}
	type quote struct{ source, url, locator, text string }
	var pages []page
	nextURL := make(map[string]int)
	nextQuote := make(map[quote]int)
	first := 0
	for _, id := range rows {
		item := &index.items[id].item
		at := max(first, nextURL[item.URL])
		var key quote
		if p := item.Passage; p != nil && p.Nature == "citation-originale" {
			key = quote{p.Source.ID, p.Source.URL, p.Source.Passage, p.Text}
			at = max(at, nextQuote[key])
		}
		// Different URLs can share a quotation, filling a later page first.
		for at < len(pages) && pages[at].n == answerLimit {
			at++
		}
		if key != (quote{}) {
			nextQuote[key] = at + 1
		}
		nextURL[item.URL] = at + 1
		if at == len(pages) {
			pages = append(pages, page{})
		}
		p := &pages[at]
		p.ids[p.n] = id
		p.n++
		for first < len(pages) && pages[first].n == answerLimit {
			first++
		}
	}
	// With too few distinct documents, pack the remaining passages without
	// inventing gaps or changing the total number of hits.
	for _, p := range pages {
		copy(rows, p.ids[:p.n])
		rows = rows[p.n:]
	}
}

// A name by itself has no remaining topic terms after entity resolution.
// Lead with its published profile, then list attributable catalogue records.
func (index *retrievalIndex) candidateDocuments(people []candidate) []int {
	var profiles, records []int
	for _, person := range people {
		if id, ok := index.publicIDs["candidat-"+person.ID]; ok {
			profiles = append(profiles, id)
		}
	}
	for _, id := range index.publicIDs {
		row := index.items[id].item
		if !slices.Contains(profiles, id) && slices.ContainsFunc(people, func(person candidate) bool { return person.ID == row.Person }) {
			records = append(records, id)
		}
	}
	slices.SortFunc(records, func(a, b int) int {
		left, right := index.items[a], index.items[b]
		if order := strings.Compare(right.item.Date, left.item.Date); order != 0 {
			return order
		}
		return strings.Compare(left.publicID(), right.publicID())
	})
	return append(profiles, records...)
}

type catalogueFacets struct {
	Type       string   `json:"type,omitempty"`
	Candidate  string   `json:"candidate,omitempty"`
	Candidates []string `json:"candidates,omitempty"`
	Theme      string   `json:"theme,omitempty"`
	Themes     []string `json:"themes,omitempty"`
	Year       string   `json:"year,omitempty"`
	Scope      string   `json:"scope,omitempty"`
	Author     string   `json:"author,omitempty"`
}

func (index *retrievalIndex) inScope(id int, f answerConstraints) bool {
	entry := &index.items[id]
	archivePassage := false
	if entry.collection == "passages" {
		parent, ok := index.publicIDs[entry.item.ID]
		if !ok {
			return false
		}
		archivePassage = entry.item.Status == "archive" && index.items[parent].item.Status != "archive"
		if archivePassage && (f.Archives != nil && !*f.Archives || f.Scope != "" && f.Scope != "archive") {
			return false
		}
		entry = &index.items[parent]
	}
	d := entry.facets
	if d == nil {
		return false
	}
	scope := d.Scope
	if archivePassage {
		scope = "archive"
	}
	candidateOK := len(f.Candidates) == 0 || slices.Contains(f.Candidates, d.Candidate) || slices.ContainsFunc(d.Candidates, func(id string) bool { return slices.Contains(f.Candidates, id) })
	return candidateOK && (f.Theme == "" || d.Theme == f.Theme || slices.Contains(d.Themes, f.Theme)) &&
		(f.Author == "" || normalize(d.Author) == normalize(f.Author)) && (f.Type == "" || d.Type == f.Type) && (f.CatalogueYear == "" || d.Year == f.CatalogueYear) &&
		(f.Scope == "" || scope == f.Scope) && (scope != "archive" || f.Archives != nil && *f.Archives || f.Scope == "archive")
}
