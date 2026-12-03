package main

import (
	"cmp"
	"math"
	"slices"
	"strings"
	"sync"
	"unicode"
)

type retrievalItem struct {
	collection string
	item       answerItem
	text       string
}

type retrievalPosting struct {
	doc   int
	title bool
}

type retrievalIndex struct {
	items    []retrievalItem
	postings map[string][]retrievalPosting
}

// Rebuilt with the immutable snapshot. The first fallback can load optional
// collections, and subsequent requests share only immutable entries.
type retrievalCache struct {
	once  sync.Once
	index retrievalIndex
}

func retrievalTerms(text string) []string {
	return slices.DeleteFunc(canonicalWords(lexicalTokens(text)), func(word string) bool {
		return len(word) < 2 || lexicon.stop[word] || lexicon.question[word] || answerNoise[word]
	})
}

func makeRetrievalIndex(collect func(func(retrievalItem))) retrievalIndex {
	index := retrievalIndex{postings: map[string][]retrievalPosting{}}
	collect(func(entry retrievalItem) {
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
		for _, fact := range item.Facts {
			body.WriteString(fact.Label + " " + fact.Condition + " " + fact.Period + " ")
		}
		words := tokenSet(retrievalTerms(body.String()))
		if len(words) == 0 {
			return
		}
		for word := range words {
			index.postings[word] = append(index.postings[word], retrievalPosting{len(index.items), title[word]})
		}
		// Keep the full text only for names that are not tied to a single dossier.
		entry.text = ""
		if item.Person == "" {
			entry.text = normalize(body.String())
		}
		index.items = append(index.items, entry)
	})
	return index
}

type retrievalScore struct {
	matched int
	weight  float64
	title   float64
}

func (index *retrievalIndex) find(question string, people []candidate, archive, programme bool) []answerItem {
	terms := retrievalTerms(question)
	slices.Sort(terms)
	terms = slices.Compact(terms)
	if len(terms) < 2 {
		return nil
	}
	scores := map[int]retrievalScore{}
	var totalWeight float64
	for _, term := range terms {
		postings := index.postings[term]
		weight := math.Log1p(float64(len(index.items)+1) / float64(len(postings)+1))
		// Unindexed words lower confidence without dominating known terms.
		if len(postings) == 0 {
			totalWeight += 1
			continue
		}
		totalWeight += weight
		for _, posting := range postings {
			entry := scores[posting.doc]
			entry.matched++
			entry.weight += weight
			if posting.title {
				entry.title += weight
			}
			scores[posting.doc] = entry
		}
	}
	var ranked []int
	for id, score := range scores {
		entry := index.items[id]
		if score.matched < 2 || score.weight < totalWeight*0.46 || score.title == 0 && score.matched < 3 ||
			entry.collection == "archives" && !archive || programme && !entry.isProgramme() || !entry.matchesPeople(people) {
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
		if order := cmp.Compare(left.item.ID, right.item.ID); order != 0 {
			return order
		}
		if order := cmp.Compare(left.collection, right.collection); order != 0 {
			return order
		}
		return cmp.Compare(left.item.Sources[0].URL, right.item.Sources[0].URL)
	})

	results := make([]answerItem, 0, answerLimit)
	seen := map[string]bool{}
	for _, id := range ranked {
		item := index.items[id].item
		key := item.ID
		if item.Version != "" {
			key = item.Version
		}
		if seen[key] {
			continue
		}
		seen[key] = true
		item.Facts = slices.Clone(item.Facts) // Citation binding mutates a response, never the index.
		results = append(results, item)
		if len(results) == answerLimit {
			break
		}
	}
	return results
}

func (entry retrievalItem) isProgramme() bool {
	return entry.collection == "mesures" || entry.collection == "archives" && entry.item.Version != ""
}

func (entry retrievalItem) matchesPeople(people []candidate) bool {
	return len(people) == 0 || slices.ContainsFunc(people, func(person candidate) bool {
		if entry.item.Person != "" {
			return entry.item.Person == person.ID
		}
		return answerHas(entry.text, normalize(person.Name))
	})
}

func (c *snapshot) recoverDocumentaryPieces(result *documentaryAnswer, question string, people []candidate) {
	if len(result.Results) != 0 || result.Absence != nil || result.specificScope {
		return
	}
	switch result.Reason {
	case "aucune_correspondance", "sujet_a_preciser", "serie_a_preciser", "question_comparative_a_preciser":
	default:
		return
	}
	switch result.Intent {
	case "proposition", "source", "comparaison", "breve", "economie", "verification", "historique":
	default:
		return
	}
	text := normalize(question)
	_, topic := c.answerCandidates(text)
	if len(retrievalTerms(topic)) < 2 || !validAnswerDates(question) ||
		answerHas(text, "etait", "etaient", "applicable a cette date", "a cette date") && answerYear.MatchString(text) {
		return
	}
	if result.Intent == "economie" && outsideFrenchScope(text) {
		return
	}
	if len(people) == 1 && result.Intent == "proposition" && result.Reason != "sujet_a_preciser" &&
		(programmeMetricQuestion.MatchString(topic) || strings.ContainsFunc(topic, unicode.IsDigit) ||
			answerHas(topic, "si", "en cas de", "lorsque", "apres", "avant", "a condition", "sauf", "hors", "sans", "uniquement", "seulement")) {
		// A failed precise lookup must not expose a figure from a neighbouring
		// scenario as evidence for the requested condition, amount or date.
		return
	}
	archive := result.Intent == "historique" || answerHas(text, "archive", "archives", "ancien programme") ||
		slices.ContainsFunc(people, func(person candidate) bool { return person.WithdrawnOn != "" })
	c.retrieval.once.Do(func() {
		c.retrieval.index = makeRetrievalIndex(func(emit func(retrievalItem)) {
			c.appendRetrievalProgrammeItems(emit)
			c.appendRetrievalCollectionItems(emit)
		})
	})
	programme := answerHas(text, "dans son programme", "dans leur programme", "dans le programme", "ses propositions")
	items := c.retrieval.index.find(topic, people, archive, programme)
	if len(items) == 0 {
		return
	}
	*result = newDocumentaryAnswer("recherche")
	result.Results = items
	result.describe("partiel", "pieces_connexes", "Ces pièces correspondent à la demande. Chaque fait conserve son document et son contexte. La présence d’une pièce ne suffit pas à trancher la question entière.")
}
