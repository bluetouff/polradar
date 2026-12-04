package main

import (
	"cmp"
	"math"
	"regexp"
	"slices"
	"strings"
	"sync"
	"unicode"
)

type retrievalItem struct {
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
}

// Rebuilt with the immutable snapshot. The first fallback can load optional
// collections, and subsequent requests share only immutable entries.
type retrievalCache struct {
	mu      sync.RWMutex
	retired bool
	index   *retrievalIndex
	workers chan struct{}
}

func (cache *retrievalCache) find(c *snapshot, queries []retrievalQuery) ([]answerItem, error) {
	var rows []answerItem
	err := cache.withIndex(c, func(index *retrievalIndex) { rows = index.findWithSelectors(queries, c.retrievePollNoticePieces) })
	return rows, err
}

func (cache *retrievalCache) withIndex(c *snapshot, use func(*retrievalIndex)) error {
	cache.mu.RLock()
	if index := cache.index; index != nil {
		defer cache.mu.RUnlock()
		cache.workers <- struct{}{}
		defer func() { <-cache.workers }()
		use(index)
		return nil
	}
	cache.mu.RUnlock()
	cache.mu.Lock()
	defer cache.mu.Unlock()
	if cache.retired {
		return nil
	}
	if cache.index == nil {
		index, err := c.readCompiledRetrievalIndex()
		if err != nil {
			index, err = c.buildRetrievalIndex()
			if err != nil {
				return err
			}
		}
		cache.index = &index
		// Bound simultaneous score maps under the service memory budget.
		cache.workers = make(chan struct{}, 2)
	}
	use(cache.index)
	return nil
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

func (cache *retrievalCache) retire() {
	cache.mu.Lock()
	defer cache.mu.Unlock()
	// Waiting for the search lock also drains readers of the old index.
	cache.retired = true
	cache.index = nil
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
			return cmp.Or(cmp.Compare(left.item.Passage.Source.Passage, right.item.Passage.Source.Passage), cmp.Compare(left.item.Passage.Text, right.item.Passage.Text))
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
	seen := map[string]int{}
	add := func(item answerItem, limit int) {
		if item.ID == "" {
			return
		}
		item.Facts = slices.Clone(item.Facts)
		bound := documentaryAnswer{Results: []answerItem{item}}
		bound.bindFactCitations()
		item = bound.Results[0]
		key := "fiche:" + item.ID
		if item.Version != "" {
			key = "version:" + item.Version
		}
		if previous, ok := seen[key]; ok {
			mergeRetrievedFacts(&results[previous], item)
			return
		}
		if len(results) < limit {
			seen[key] = len(results)
			results = append(results, item)
		}
	}
	// Give each distinct request a place before filling with near matches
	// found from the whole question. A date or a candidate name on its own
	// never forms a search request.
	for i, query := range queries {
		limit := answerLimit
		if i < len(queries)-1 {
			limit = len(results) + 1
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
				if len(results) == limit {
					break
				}
			}
			if len(results) == limit {
				break
			}
		}
	}
	return results
}

func mergeRetrievedFacts(target *answerItem, other answerItem) {
	if target.ID != other.ID || target.Version != other.Version || target.Person != other.Person ||
		target.Status != other.Status || len(other.Facts) == 0 {
		return
	}
	for _, fact := range other.Facts {
		if len(target.Facts) == answerFactLimit || slices.Contains(target.Facts, fact) {
			continue
		}
		url := answerFactURL(fact, other.Sources)
		if url == "" {
			continue
		}
		for _, source := range other.Sources {
			if source.ID == fact.SourceID && source.URL == url {
				target.Sources = slices.Clone(target.Sources)
				target.addSource(source)
				if answerFactURL(fact, target.Sources) == url {
					target.Facts = append(slices.Clone(target.Facts), fact)
				}
				break
			}
		}
	}
}

func (q retrievalQuery) matchesFactDate(item answerItem, fact answerFact) bool {
	for _, date := range q.dates {
		if !strings.Contains(fact.Period, date) && fact.Value != date &&
			(fact.Period != "" || item.Date != date || item.Kind == "consultation") {
			return false
		}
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
	return entry.collection == "mesures" || entry.collection == "questions" || entry.collection == "archives" && entry.item.Version != ""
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
	items, err := c.retrieval.find(c, queries)
	if err != nil {
		return err
	}
	if len(items) == 0 {
		return nil
	}
	if preciseProgramme {
		// A neighbouring measure cannot establish the figure, date or
		// exception requested. Offer its actual passage as a reading link.
		for _, item := range items {
			if item.Person == people[0].ID && item.Version != "" && item.Status != "archive" && len(item.Sources) > 0 {
				ref := item.Sources[0]
				result.Links = append(result.Links, answerLink{"Passage connexe · " + item.Title, ref.URL})
			}
		}
		result.Links = uniqueAnswerEntries(result.Links)
		return nil
	}
	*result = newDocumentaryAnswer("recherche")
	result.Results = items
	result.describe("partiel", "pieces_connexes", "Ces pièces portent sur les sujets retrouvés. Vérifiez la portée et les conditions de chacune avant d’en tirer une réponse.")
	return nil
}
