package main

import (
	"cmp"
	"context"
	"math"
	"regexp"
	"slices"
	"strings"
	"sync"
	"unicode"
)

type retrievalItem struct {
	facets      *catalogueFacets
	collection  string
	item        answerItem
	text        string
	recipe      string
	expand      func(people []candidate, archive bool) []answerItem
	selectFacts func(retrievalQuery, answerItem) answerItem
}

// Store the title match in the highest bit. The corpus size limit keeps the
// document index well below the remaining 31 bits.
const retrievalTitleBit uint32 = 1 << 31

type retrievalIndex struct {
	items     []retrievalItem
	postings  map[string][]uint32
	publicIDs map[string]int
	passages  map[string][]int
	debates   map[string][]int
}

// Rebuilt with the immutable snapshot. Retirement rejects new users while
// admitted readers can finish on the index they acquired.
type retrievalCache struct {
	mu       sync.Mutex
	retired  bool
	index    *retrievalIndex
	workers  chan struct{}
	stopped  chan struct{}
	drained  chan struct{}
	building chan struct{}
	active   int
}

func (cache *retrievalCache) find(c *snapshot, queries []retrievalQuery) ([]answerItem, error) {
	return cache.findContext(context.Background(), c, queries)
}

func (cache *retrievalCache) findContext(ctx context.Context, c *snapshot, queries []retrievalQuery) ([]answerItem, error) {
	var rows []answerItem
	err := cache.withIndex(ctx, c, func(index *retrievalIndex) { rows = index.findWithSelectors(queries, c.retrievePollNoticePieces) })
	if err != nil {
		return nil, err
	}
	return rows, nil
}

func (cache *retrievalCache) withIndex(ctx context.Context, c *snapshot, use func(*retrievalIndex)) error {
	return cache.useIndex(ctx, c, use, false)
}

func (cache *retrievalCache) preload(ctx context.Context, c *snapshot, use func(*retrievalIndex)) error {
	return cache.useIndex(ctx, c, use, true)
}

func (cache *retrievalCache) useIndex(ctx context.Context, c *snapshot, use func(*retrievalIndex), preloading bool) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	cache.mu.Lock()
	if cache.retired {
		cache.mu.Unlock()
		return errRevision
	}
	if cache.workers == nil {
		// Bound simultaneous score maps under the service memory budget.
		cache.workers = make(chan struct{}, 2)
		cache.stopped = make(chan struct{})
	}
	workers, stopped := cache.workers, cache.stopped
	cache.mu.Unlock()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-stopped:
		return errRevision
	case workers <- struct{}{}:
		defer func() { <-workers }()
	}
	cache.mu.Lock()
	if cache.retired {
		cache.mu.Unlock()
		return errRevision
	}
	cache.active++
	cache.mu.Unlock()
	defer cache.release()
	index, err := cache.acquireIndex(ctx, c, preloading)
	if err != nil {
		return err
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	use(index)
	return ctx.Err()
}

func (cache *retrievalCache) release() {
	cache.mu.Lock()
	defer cache.mu.Unlock()
	cache.active--
	if cache.active == 0 && cache.drained != nil {
		close(cache.drained)
	}
}

func (cache *retrievalCache) acquireIndex(ctx context.Context, c *snapshot, preloading bool) (*retrievalIndex, error) {
	for {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		cache.mu.Lock()
		if cache.retired {
			cache.mu.Unlock()
			return nil, errRevision
		}
		if index := cache.index; index != nil {
			cache.mu.Unlock()
			return index, nil
		}
		if building := cache.building; building != nil {
			stopped := cache.stopped
			cache.mu.Unlock()
			select {
			case <-ctx.Done():
				return nil, ctx.Err()
			case <-stopped:
				return nil, errRevision
			case <-building:
				continue
			}
		}
		cache.building = make(chan struct{})
		cache.mu.Unlock()
		return cache.warmIndex(ctx, c, preloading)
	}
}

func (cache *retrievalCache) warmIndex(ctx context.Context, c *snapshot, preloading bool) (*retrievalIndex, error) {
	// Requests share a single build. A client disconnect must not invalidate a
	// compiled index other readers can use. Only the edition's preload is cancellable.
	readContext := context.Background()
	if preloading {
		readContext = ctx
	}
	index, err := c.readCompiledRetrievalIndexContext(readContext)
	// Reconstruction is reserved for actual requests, so a failed preload
	// can't delay the next rotation by creating a second indexing workload.
	if err != nil && !preloading {
		if err = ctx.Err(); err == nil {
			index, err = c.buildRetrievalIndex()
		}
	}
	cache.mu.Lock()
	defer cache.mu.Unlock()
	close(cache.building)
	cache.building = nil
	if cache.retired {
		return nil, errRevision
	}
	if err != nil {
		return nil, err
	}
	cache.index = &index
	return cache.index, nil
}

func (c *snapshot) buildRetrievalIndex() (retrievalIndex, error) {
	index := makeRetrievalIndex(func(emit func(retrievalItem)) {
		c.appendRetrievalProgrammeItems(emit)
		c.appendRetrievalCollectionItems(emit)
		c.appendRetrievalQuestionItems(emit)
	})
	if err := c.addPublicSearchPages(&index); err != nil {
		return retrievalIndex{}, err
	}
	if err := c.addPublishedPassages(&index); err != nil {
		return retrievalIndex{}, err
	}
	return index, nil
}

func (cache *retrievalCache) isRetired() bool {
	cache.mu.Lock()
	defer cache.mu.Unlock()
	return cache.retired
}

func (cache *retrievalCache) retire(ctx context.Context) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	cache.mu.Lock()
	if !cache.retired {
		cache.retired = true
		cache.index = nil
		if cache.stopped != nil {
			close(cache.stopped)
		}
	}
	if cache.active == 0 {
		cache.mu.Unlock()
		return ctx.Err()
	}
	if cache.drained == nil {
		cache.drained = make(chan struct{})
	}
	drained := cache.drained
	cache.mu.Unlock()
	// The next edition can warm its index after readers of this one drain.
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-drained:
		return ctx.Err()
	}
}

func retrievalTerms(text string) []string {
	return slices.DeleteFunc(canonicalWords(lexicalTokens(text)), func(word string) bool {
		return len(word) < 2 || lexicon.stop[word] || lexicon.question[word] || answerNoise[word] || passageQuestionFraming[word]
	})
}

func makeRetrievalIndex(collect func(func(retrievalItem))) retrievalIndex {
	index := retrievalIndex{postings: map[string][]uint32{}, publicIDs: map[string]int{}}
	collect(index.add)
	return index
}

func (index *retrievalIndex) add(entry retrievalItem) {
	item := &entry.item
	item.Sources = slices.DeleteFunc(slices.Clone(item.Sources), func(source answerSource) bool {
		return source.ID == "" || source.Document == "" || answerDocumentURL(source.URL) == ""
	})
	if item.ID == "" || item.Title == "" || len(item.Sources) == 0 {
		return
	}
	item.Facts = slices.DeleteFunc(slices.Clone(item.Facts), func(fact answerFact) bool {
		return answerFactURL(fact, item.Sources) == ""
	})
	title := tokenSet(retrievalTerms(item.Title))
	var body strings.Builder
	for _, field := range []string{item.Title, item.ID, item.Author, item.Summary, item.Date, entry.text} {
		body.WriteString(field)
		body.WriteByte(' ')
	}
	for _, source := range item.Sources {
		body.WriteString(source.Document + " " + source.Passage + " ")
	}
	if item.Passage != nil {
		body.WriteString(item.Passage.Text + " ")
	}
	for _, fact := range item.Facts {
		body.WriteString(fact.Label + " " + fact.Condition + " " + fact.Period + " ")
	}
	words := tokenSet(retrievalTerms(body.String()))
	if len(words) == 0 && entry.publicID() == "" {
		return
	}
	for word := range words {
		posting := uint32(len(index.items))
		if title[word] {
			posting |= retrievalTitleBit
		}
		index.postings[word] = append(index.postings[word], posting)
	}
	// Keep the full text only for names that are not tied to a single dossier.
	entry.text = ""
	if item.Person == "" {
		entry.text = normalize(body.String())
	}
	index.appendRankItem(entry)
}

type retrievalScore struct {
	matched   int
	endpoints int
	weight    float64
	title     float64
}

type retrievalQuery struct {
	question   string
	topic      string
	people     []candidate
	archive    bool
	dates      []string
	discovery  bool
	exactID    bool
	collection string
}

// Merge singular and plural postings once per query term. A record containing
// both forms counts once and keeps its title match.
func (index *retrievalIndex) termPostings(term string) []uint32 {
	first := index.postings[term]
	if len(term) < 5 || strings.IndexFunc(term, func(r rune) bool { return !unicode.IsLetter(r) }) >= 0 {
		return first
	}
	other := strings.TrimSuffix(term, "s")
	if other == term {
		other += "s"
	}
	second := index.postings[other]
	if len(second) == 0 {
		return first
	}
	if len(first) == 0 {
		return second
	}
	both := make([]uint32, 0, len(first)+len(second))
	for len(first) != 0 && len(second) != 0 {
		a, b := first[0], second[0]
		switch cmp.Compare(a&^retrievalTitleBit, b&^retrievalTitleBit) {
		case -1:
			both = append(both, a)
			first = first[1:]
		case 1:
			both = append(both, b)
			second = second[1:]
		default:
			both = append(both, a|b)
			first = first[1:]
			second = second[1:]
		}
	}
	both = append(both, first...)
	return append(both, second...)
}

func (index *retrievalIndex) rank(query retrievalQuery) []int {
	if id, ok := index.publicIDs[strings.TrimSpace(query.question)]; ok {
		return []int{id}
	}
	if query.exactID {
		return nil
	}
	if query.discovery {
		if exact := index.exactTitle(query.question); len(exact) != 0 {
			return exact
		}
	}
	terms := retrievalTerms(query.topic)
	if query.discovery && strings.TrimSpace(query.topic) == "" && len(query.people) > 0 {
		return index.candidateDocuments(query.people)
	}
	slices.Sort(terms)
	terms = slices.Compact(terms)
	if len(terms) == 0 || len(terms) < 2 && !query.discovery {
		return nil
	}
	scores := map[int]retrievalScore{}
	required := retrievalEndpoints(query.topic)
	var totalWeight float64
	for _, term := range terms {
		postings := index.termPostings(term)
		weight := math.Log1p(float64(len(index.items)+1) / float64(len(postings)+1))
		// Unindexed words lower confidence without dominating known terms.
		if len(postings) == 0 {
			totalWeight += 1
			continue
		}
		totalWeight += weight
		for _, posting := range postings {
			id := int(posting &^ retrievalTitleBit)
			entry := scores[id]
			entry.matched++
			if required[term] {
				entry.endpoints++
			}
			entry.weight += weight
			if posting&retrievalTitleBit != 0 {
				entry.title += weight
			}
			scores[id] = entry
		}
	}
	programme := answerHas(query.topic, "dans son programme", "dans leur programme", "dans le programme", "ses propositions")
	period := economyPeriod(query.topic)
	var ranked []int
	for id, score := range scores {
		entry := index.items[id]
		if query.discovery && period != "" && entry.item.Passage != nil && strings.HasPrefix(entry.item.ID, "indicateur-") {
			if observed := economyPeriod(entry.item.Passage.Text); observed != "" && observed != period && !strings.HasPrefix(observed, period+"-") {
				continue
			}
		}
		if query.collection != "" && entry.collection != query.collection ||
			score.matched < min(2, len(terms)) || score.endpoints != len(required) || score.weight < totalWeight*0.46 || score.title == 0 && score.matched < 3 && !query.discovery ||
			(entry.collection == "archives" || entry.item.Status == "archive") && !query.discovery && !entry.matchesArchive(query) || programme && !entry.isProgramme() || !entry.matchesPeople(query.people) {
			continue
		}
		ranked = append(ranked, id)
	}
	slices.SortFunc(ranked, func(a, b int) int {
		x, y := scores[a], scores[b]
		if order := cmp.Compare(y.weight+0.38*y.title, x.weight+0.38*x.title); order != 0 {
			return order
		}
		left, right := index.items[a], index.items[b]
		if (left.item.Passage != nil) != (right.item.Passage != nil) {
			if left.item.Passage != nil {
				return -1
			}
			return 1
		}
		if left.item.Passage != nil && right.item.Passage != nil {
			leftQuote, rightQuote := left.item.Passage.Nature == "citation-originale", right.item.Passage.Nature == "citation-originale"
			if leftQuote != rightQuote {
				if leftQuote {
					return -1
				}
				return 1
			}
		}
		if order := cmp.Compare(left.item.ID, right.item.ID); order != 0 {
			return order
		}
		if order := cmp.Compare(left.collection, right.collection); order != 0 {
			return order
		}
		if order := cmp.Compare(left.item.Version, right.item.Version); order != 0 {
			return order
		}
		if order := cmp.Compare(left.item.Sources[0].URL, right.item.Sources[0].URL); order != 0 {
			return order
		}
		if left.item.Passage != nil && right.item.Passage != nil {
			p, q := *left.item.Passage, *right.item.Passage
			if order := cmp.Or(cmp.Compare(p.Source.Passage, q.Source.Passage), cmp.Compare(p.Text, q.Text),
				cmp.Compare(p.Nature, q.Nature), cmp.Compare(p.Source.ID, q.Source.ID),
				cmp.Compare(left.item.Person, right.item.Person), cmp.Compare(left.item.Author, right.item.Author),
				cmp.Compare(left.item.Status, right.item.Status)); order != 0 {
				return order
			}
			return cmp.Compare(passageReferenceKey(p), passageReferenceKey(q))
		}
		return 0
	})
	return ranked
}

func retrievalEndpoints(topic string) map[string]bool {
	_, interval, found := strings.Cut(" "+topic+" ", " entre ")
	if !found {
		return nil
	}
	start, end, pair := strings.Cut(interval, " et ")
	a, b := retrievalTerms(start), retrievalTerms(end)
	if !pair || len(a) == 0 || len(b) == 0 || len(a) > 4 || len(b) > 4 {
		return nil
	}
	return tokenSet(append(a, b...))
}

func (index *retrievalIndex) find(queries []retrievalQuery) []answerItem {
	return index.findWithSelectors(queries, nil)
}

func (index *retrievalIndex) findWithSelectors(queries []retrievalQuery, exact func(string, retrievalQuery) ([]answerItem, bool)) []answerItem {
	results := make([]answerItem, 0, answerLimit)
	seen := map[passageDocument]int{}
	add := func(item answerItem, limit int) {
		if item.ID == "" {
			return
		}
		key := item.passageDocument()
		previous, known := seen[key]
		if !known && len(results) >= limit {
			return
		}
		bound := documentaryAnswer{Results: []answerItem{item}}
		bound.bindFactCitations()
		item = bound.Results[0]
		if known {
			mergeRetrievedFacts(&results[previous], item)
			return
		}
		seen[key] = len(results)
		results = append(results, item)
	}
	// Give each distinct request a place before filling with near matches
	// found from the whole question. A date or a candidate name on its own
	// never forms a search request.
	for i, query := range queries {
		limit := answerLimit
		if i < len(queries)-1 {
			limit = min(answerLimit, len(results)+1)
		}
		if !query.exactID && !query.discovery && exact != nil {
			if items, scoped := exact(query.question, query); scoped {
				for _, item := range items {
					add(item, limit)
				}
				continue
			}
		}
		for _, id := range index.rank(query) {
			entry := index.items[id]
			// A located programme passage and its fiche are one result. Preserve
			// the fiche's qualified facts while returning the matched evidence.
			if !query.discovery && entry.isFichePassage() {
				parent := index.items[index.publicIDs[entry.item.ID]]
				if len(results) >= limit {
					if _, ok := seen[parent.item.passageDocument()]; !ok {
						continue
					}
				}
				if parent.selectFacts != nil {
					item := parent.selectFacts(query, parent.item)
					other := entry.item
					other.ID = item.ID
					item.Sources = slices.Clone(item.Sources)
					item.addSource(other.Passage.Source)
					mergePassages(&item, other)
					add(item, limit)
					continue
				}
			}
			if len(results) >= limit {
				if _, selected := seen[entry.item.passageDocument()]; !selected {
					continue
				}
			}
			items := []answerItem{entry.item}
			// The dossier itself is the relevant document without a candidate.
			// Candidate-specific rows require the dossier's editorial attribution.
			if entry.expand != nil && (entry.recipe != "question" || !query.discovery && len(query.people) != 0) {
				items = entry.expand(query.people, query.archive)
			}
			for _, item := range items {
				// A related document can be useful while its numbers refer to a
				// different date. Keep the link and only return in-scope facts.
				if entry.selectFacts != nil {
					item = entry.selectFacts(query, item)
				} else {
					item.Facts = slices.DeleteFunc(slices.Clone(item.Facts), func(fact answerFact) bool {
						return !query.matchesFactDate(item, fact)
					})
				}
				add(item, limit)
			}
		}
	}
	return results
}

func mergeRetrievedFacts(target *answerItem, other answerItem) {
	if target.passageDocument() != other.passageDocument() {
		return
	}
	mergePassages(target, other)
	for _, fact := range other.Facts {
		if len(target.Facts) == answerFactLimit {
			continue
		}
		source, _ := answerFactReference(fact, other.Sources)
		if source.URL == "" || fact.SourceStatus != "" {
			continue
		}
		// Once resolved, later sources at other locators cannot change the
		// reference. Exact support must fit the legacy source budget as well.
		fact.SourcePassage = source.Passage
		for i := range target.Facts {
			previous := &target.Facts[i]
			if previous.SourceID == source.ID && previous.URLSource == source.URL && previous.SourcePassage == "" {
				support, _ := answerFactReference(*previous, target.Sources)
				previous.SourcePassage = support.Passage
			}
		}
		if slices.Contains(target.Facts, fact) {
			continue
		}
		target.Sources = slices.Clone(target.Sources)
		target.addSource(source)
		if support, _ := answerFactReference(fact, target.Sources); sameAnswerSource(support, source) {
			target.Facts = append(slices.Clone(target.Facts), fact)
		}
	}
}

func (q retrievalQuery) matchesFactDate(item answerItem, fact answerFact) bool {
	for _, date := range q.dates {
		if !dayOK(date) {
			return false
		}
		if fact.Value == date {
			continue
		}
		if fact.Period != "" {
			if days, ok := documentedFactDays(fact.Period); ok && days.contains(date) {
				continue
			}
		} else if item.Date == date && item.Kind != "consultation" {
			continue
		}
		return false
	}
	return true
}

var retrievalSentence = regexp.MustCompile(`[;!?]+|[.]\s+`)

func (c *snapshot) retrievalQueries(question string, whole retrievalQuery) []retrievalQuery {
	// An explicit question boundary outranks a comma between a document
	// qualifier and its question.
	clauses := slices.DeleteFunc(retrievalSentence.Split(question, answerLimit+1), func(clause string) bool {
		return strings.TrimSpace(clause) == ""
	})
	if len(clauses) < 2 {
		clauses = splitBundleQuestions(question)
	}
	var queries []retrievalQuery
	for _, clause := range clauses {
		people, topic := c.answerCandidates(normalize(clause))
		if len(people) == 0 && answerHas(topic, "son", "sa", "ses", "leur", "leurs", "il", "elle", "ils", "elles") {
			if len(whole.people) > 1 {
				continue
			}
			people = whole.people
		}
		if topic != whole.topic && len(retrievalTerms(topic)) >= 3 && !slices.ContainsFunc(queries, func(query retrievalQuery) bool {
			return query.topic == topic && slices.EqualFunc(query.people, people, func(a, b candidate) bool { return a.ID == b.ID })
		}) {
			queries = append(queries, retrievalQuery{question: clause, topic: topic, people: people, archive: asksRetrievalArchive(topic), dates: answerDates(clause)})
		}
		if len(queries) == answerLimit-1 {
			break
		}
	}
	return append(queries, whole)
}

func asksRetrievalArchive(text string) bool {
	return answerHas(text, "archive", "archives", "ancien programme")
}

func (entry retrievalItem) matchesArchive(query retrievalQuery) bool {
	return query.archive || slices.ContainsFunc(query.people, func(person candidate) bool {
		return person.WithdrawnOn != "" && entry.matchesPeople([]candidate{person})
	})
}

func (entry retrievalItem) isProgramme() bool {
	return entry.collection == "mesures" || entry.collection == "questions" || entry.collection == "archives" && entry.item.Version != "" || entry.isFichePassage()
}

func (entry retrievalItem) isFichePassage() bool {
	return entry.collection == "passages" && strings.HasPrefix(entry.item.ID, "mesure-") && entry.item.Version != "" && entry.item.Passage != nil && entry.item.Passage.Source.ID != entry.item.ID
}

func (entry retrievalItem) matchesPeople(people []candidate) bool {
	return len(people) == 0 || slices.ContainsFunc(people, func(person candidate) bool {
		if entry.item.Person != "" {
			return entry.item.Person == person.ID
		}
		return answerHas(entry.text, normalize(person.Name))
	})
}

func (c *snapshot) recoverDocumentaryPieces(result *documentaryAnswer, question string, people []candidate) error {
	return c.recoverDocumentaryPiecesContext(context.Background(), result, question, people)
}

func (c *snapshot) recoverDocumentaryPiecesContext(ctx context.Context, result *documentaryAnswer, question string, people []candidate) error {
	if len(result.Results) != 0 || result.Absence != nil || result.specificScope {
		return nil
	}
	switch result.Reason {
	case "aucune_correspondance", "sujet_a_preciser", "serie_a_preciser", "question_comparative_a_preciser":
	default:
		return nil
	}
	switch result.Intent {
	case "proposition", "source", "comparaison", "breve", "economie", "verification", "historique", "juridique":
	default:
		return nil
	}
	text := normalize(question)
	_, topic := c.answerCandidates(text)
	if len(retrievalTerms(topic)) < 2 || !validAnswerDates(question) ||
		answerHas(text, "etait", "etaient", "applicable a cette date", "a cette date") && answerYear.MatchString(text) {
		return nil
	}
	if result.Intent == "economie" && outsideFrenchScope(text) {
		return nil
	}
	preciseProgramme := len(people) == 1 && result.Intent == "proposition" && result.Reason != "sujet_a_preciser" &&
		(programmeMetricQuestion.MatchString(topic) || strings.ContainsFunc(topic, unicode.IsDigit) ||
			answerHas(topic, "si", "en cas de", "lorsque", "apres", "avant", "a condition", "sauf", "hors", "sans", "uniquement", "seulement"))
	archive := result.Intent == "historique" || asksRetrievalArchive(text)
	queries := c.retrievalQueries(question, retrievalQuery{question: question, topic: topic, people: people, archive: archive, dates: answerDates(question)})
	for i := range queries {
		switch result.Intent {
		case "juridique":
			queries[i].collection = "droit"
		case "economie":
			queries[i].collection = "economie"
		case "breve":
			queries[i].collection = "breves"
		case "verification":
			queries[i].collection = "verifications"
		}
	}
	// An explicitly identified notice and a selected, sourced field can answer
	// a request. Keep this selector distinct from lexical retrieval.
	if c.recoverExactPollFields(result, queries) {
		return nil
	}
	items, err := c.retrieval.findContext(ctx, c, queries)
	if err != nil {
		return err
	}
	if len(items) == 0 {
		return nil
	}
	if preciseProgramme {
		var passages []answerItem
		for _, item := range items {
			if item.Person == people[0].ID && item.Version != "" && item.Status != "archive" && len(item.Sources) > 0 {
				if p, ok := c.programmeDurationPassage(item, people[0], topic); ok {
					// Return the sourced passage without carrying unrelated figures
					// from the fiche into the answer to a precise question.
					previous := item
					item.Facts, item.Passage, item.Passages = []answerFact{}, &p, nil
					mergePassages(&item, previous)
					passages = append(passages, item)
				} else {
					result.addRelatedDocument(item, topic)
				}
			}
		}
		if len(passages) > 0 {
			result.Results = passages
			result.finish(len(passages), "")
			result.describe("partiel", "passage_pertinent", "La fiche précise une durée dans le passage indiqué. Le texte et la référence permettent d’en vérifier les conditions.")
			if len(passages) > 1 {
				result.describe("ambigu", "passages_a_preciser", "Plusieurs fiches documentent une durée sur ce sujet. Précisez la mesure ou le contexte.")
			}
		}
		return nil
	}
	for _, item := range items {
		if result.State != "ambigu" && exactDocumentSubject(item, question, topic) {
			// Confirm the subject of the document without promoting any
			// neighbouring figure selected by the lexical index.
			item.Facts = []answerFact{}
			result.Results = append(result.Results, item)
		} else {
			result.addRelatedDocument(item, topic)
		}
	}
	if len(result.Results) > 0 {
		result.finish(len(result.Results), "Les fiches citées documentent le sujet identifié et indiquent leur source.")
	}
	return nil
}

func (c *snapshot) recoverExactPollFields(result *documentaryAnswer, queries []retrievalQuery) bool {
	if c.pollNotices == nil {
		return false
	}
	var found []answerItem
	requests, supported := 0, 0
	for i, query := range queries {
		if len(queries) > 1 && i == len(queries)-1 {
			// The last element repeats the entire question. It cannot
			// replace a missing field from a distinct clause.
			break
		}
		requests++
		items, _ := c.retrievePollNoticePieces(query.question, query)
		if len(items) == 0 {
			continue
		}
		supported++
		for _, item := range items {
			at := slices.IndexFunc(found, func(row answerItem) bool { return row.passageDocument() == item.passageDocument() })
			if at >= 0 {
				mergeRetrievedFacts(&found[at], item)
			} else if len(found) < answerLimit {
				found = append(found, item)
			}
		}
	}
	if len(found) == 0 {
		return false
	}
	*result = newDocumentaryAnswer("sondage")
	result.Results = found
	result.finish(len(found), "Les champs retrouvés sont rattachés à la notice et à la page indiquées.")
	if supported < requests {
		result.describe("partiel", "champs_non_documentes", "Les notices citées étayent les champs affichés. Les autres précisions demandées restent à documenter.")
	}
	return true
}
