package main

import (
	_ "embed"
	"encoding/json"
	"iter"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"unicode"
)

//go:embed lexique-recherche.json
var lexicalJSON []byte

type expression struct {
	variant, canonical []string
}

type searchLanguage struct {
	stop, openers, question map[string]bool
	forms                   map[string]string
	expressions             map[string][]expression
}

var lexicon = loadLexicon()
var groupedNumber = regexp.MustCompile(`\b[0-9]{1,3}(?: [0-9]{3})+\b`)
var lexicalWord = regexp.MustCompile(`[\p{L}\p{N}]+(?:[.,][0-9]+)?|[%€]`)

func loadLexicon() searchLanguage {
	var resource struct {
		Version     int
		MotsVides   []string
		Formes      []string
		Expressions [][]string
		Questions   struct{ Debuts, Mots string }
	}
	if json.Unmarshal(lexicalJSON, &resource) != nil || resource.Version != 1 {
		panic("Lexique de recherche incompatible.")
	}
	forms := map[string]string{}
	for _, family := range resource.Formes {
		words := strings.Fields(family)
		for _, variant := range words {
			forms[variant] = words[0]
		}
	}
	expressions := map[string][]expression{}
	for _, family := range resource.Expressions {
		if len(family) < 2 {
			panic("Expression de recherche incomplète.")
		}
		canonical := strings.Fields(family[0])
		for _, phrase := range family[1:] {
			words := strings.Fields(phrase)
			expressions[words[0]] = append(expressions[words[0]], expression{words, canonical})
		}
	}
	for _, rules := range expressions {
		sort.SliceStable(rules, func(i, j int) bool { return len(rules[i].variant) > len(rules[j].variant) })
	}
	return searchLanguage{
		stop:        tokenSet(resource.MotsVides),
		openers:     wordSet(resource.Questions.Debuts),
		question:    wordSet(resource.Questions.Mots),
		forms:       forms,
		expressions: expressions,
	}
}

func wordSet(text string) map[string]bool {
	return tokenSet(strings.Fields(text))
}

func tokenSet(text []string) map[string]bool {
	words := make(map[string]bool, len(text))
	for _, w := range text {
		words[w] = true
	}
	return words
}

func lexicalTokens(text string) []string {
	folded := strings.Map(func(r rune) rune {
		if unicode.IsMark(r) {
			return -1
		}
		if unicode.IsSpace(r) {
			return ' '
		}
		return unicode.ToLower(r)
	}, text)
	folded = accents.Replace(folded)
	// Without decimal digits or standalone symbols, lexicalWord is just
	// a run of Unicode letters and numbers.
	if !strings.ContainsAny(folded, "0123456789%€") {
		return strings.FieldsFunc(folded, func(r rune) bool {
			return !unicode.IsLetter(r) && !unicode.IsNumber(r)
		})
	}
	folded = groupedNumber.ReplaceAllStringFunc(folded, func(number string) string {
		return strings.ReplaceAll(number, " ", "")
	})
	tokens := lexicalWord.FindAllString(folded, -1)
	for i, word := range tokens {
		if word[0] >= '0' && word[0] <= '9' {
			tokens[i] = strings.ReplaceAll(word, ",", ".")
		}
	}
	return tokens
}

func canonicalWords(words []string) []string {
	result := make([]string, 0, len(words))
	for len(words) > 0 {
		next, consumed := words[:1], 1
		for _, phrase := range lexicon.expressions[words[0]] {
			if len(words) >= len(phrase.variant) && slices.Equal(words[:len(phrase.variant)], phrase.variant) {
				next, consumed = phrase.canonical, len(phrase.variant)
				break
			}
		}
		for _, word := range next {
			if form := lexicon.forms[word]; form != "" {
				word = form
			}
			result = append(result, word)
		}
		words = words[consumed:]
	}
	return result
}

func lexicalTerms(text string) []string {
	terms := canonicalWords(strings.Fields(text))
	return slices.DeleteFunc(terms, func(word string) bool {
		return lexicon.stop[word]
	})
}

func indexedTerms(text string) map[string]bool {
	raw := lexicalTokens(text)
	return indexedTokens(raw)
}

func indexedTokens(raw []string) map[string]bool {
	words := tokenSet(raw)
	for _, word := range canonicalWords(raw) {
		words[word] = true
	}
	return words
}

func sortedTerms(words map[string]bool) []string {
	terms := make([]string, 0, len(words))
	for word := range words {
		terms = append(terms, word)
	}
	slices.Sort(terms)
	return terms
}

func measureQuery(query string) string {
	first, _, _ := strings.Cut(query, " ")
	if !lexicon.openers[first] {
		return query
	}
	terms := strings.Fields(query)
	kept := terms[:0]
	for _, term := range terms {
		if !lexicon.question[term] {
			kept = append(kept, term)
		}
	}
	return strings.Join(kept, " ")
}

type lexicalRecord struct {
	title            string
	titleTerms, body []string
}

func indexRecord(m measure, candidate, theme string) lexicalRecord {
	title := lexicalTokens(m.Title)
	fields := []string{m.Title, m.Description, m.DisplayAuthor, candidate, theme}
	fields = append(fields, m.DiscoveryTerms...)
	if m.DigitalTopic != "" {
		fields = append(fields, "numérique")
	}
	for _, field := range []*string{m.Beneficiaries, m.Timing, m.Financing} {
		if field != nil {
			fields = append(fields, *field)
		}
	}
	for _, group := range [][]json.RawMessage{m.Metrics, m.Amounts} {
		for _, raw := range group {
			var n struct {
				Value                      *float64
				Label, Unit, Period, Basis string
			}
			if json.Unmarshal(raw, &n) == nil && n.Value != nil {
				fields = append(fields, strconv.FormatFloat(*n.Value, 'f', -1, 64), n.Label, n.Unit, n.Period, n.Basis)
			}
		}
	}
	text := strings.Join(fields, " ")
	words := indexedTerms(text)
	// Specific rail services can be found by their broader mode of transport.
	normalized := " " + normalize(text) + " "
	if words["ter"] || strings.Contains(normalized, " fret ferroviaire ") || strings.Contains(normalized, " liaison ferroviaire ") {
		words["transport"], words["ferroviaire"] = true, true
	}
	return lexicalRecord{strings.Join(title, " "), sortedTerms(indexedTokens(title)), sortedTerms(words)}
}

func lexicalPrefix(term string) bool {
	if len(term) < 4 || lexicon.forms[term] != "" {
		return false
	}
	return strings.IndexFunc(term, func(r rune) bool { return r < 'a' || r > 'z' }) == -1
}
func (r lexicalRecord) rank(query string, terms []string) (int, bool) {
	score := 0
	for _, term := range terms {
		if _, found := slices.BinarySearch(r.titleTerms, term); found {
			score += 8
			continue
		}
		at, found := slices.BinarySearch(r.body, term)
		if found {
			score += 4
			continue
		}
		if !lexicalPrefix(term) || at == len(r.body) || !strings.HasPrefix(r.body[at], term) {
			return 0, false
		}
		score++
	}
	if query != "" {
		if r.title == query {
			score += 100
		} else if strings.Contains(" "+r.title+" ", " "+query+" ") {
			score += 40
		}
	}
	return score, true
}

type lexicalPosting struct {
	term string
	rows []uint32
}

type lexicalIndex struct {
	postings                   map[string]lexicalPosting
	terms                      []string
	candidates, themes, scopes map[string][]uint32
	active, withdrawn          []uint32
}

func newLexicalIndex() lexicalIndex {
	return lexicalIndex{
		postings:   map[string]lexicalPosting{},
		candidates: map[string][]uint32{},
		themes:     map[string][]uint32{},
		scopes:     map[string][]uint32{},
	}
}

func (x *lexicalIndex) add(row uint32, r lexicalRecord, m measure, withdrawn bool) {
	for _, field := range [][]string{r.titleTerms, r.body} {
		for i, word := range field {
			p, exists := x.postings[word]
			if !exists {
				// Keep a single spelling without retaining the source text behind the token.
				p.term = strings.Clone(word)
			}
			if len(p.rows) == 0 || p.rows[len(p.rows)-1] != row {
				p.rows = append(p.rows, row)
				x.postings[p.term] = p
			}
			field[i] = p.term
		}
	}
	x.candidates[m.Candidate] = append(x.candidates[m.Candidate], row)
	x.themes[m.Theme] = append(x.themes[m.Theme], row)
	for _, theme := range m.SecondaryThemes {
		x.themes[theme] = append(x.themes[theme], row)
	}
	x.scopes[m.Scope] = append(x.scopes[m.Scope], row)
	if withdrawn {
		x.withdrawn = append(x.withdrawn, row)
	} else {
		x.active = append(x.active, row)
	}
}

func (x *lexicalIndex) termRows(term string, ceiling int) ([]uint32, bool) {
	if !lexicalPrefix(term) {
		return x.postings[term].rows, true
	}
	start, _ := slices.BinarySearch(x.terms, term)
	end, count := start, 0
	for end < len(x.terms) && strings.HasPrefix(x.terms[end], term) {
		count += len(x.postings[x.terms[end]].rows)
		if count >= ceiling {
			// The existing candidate list is cheaper to verify than this prefix union.
			return nil, false
		}
		end++
	}
	if end == start {
		return nil, true
	}
	if end == start+1 {
		return x.postings[x.terms[start]].rows, true
	}
	rows := make([]uint32, 0, count)
	for _, word := range x.terms[start:end] {
		rows = append(rows, x.postings[word].rows...)
	}
	slices.Sort(rows)
	return slices.Compact(rows), true
}

func (x *lexicalIndex) rows(a searchArgs, terms []string, size int) iter.Seq[int] {
	var shortlist []uint32
	count := size
	choose := func(rows []uint32) {
		if len(rows) < count {
			shortlist, count = rows, len(rows)
		}
	}
	if a.Candidate != "" {
		choose(x.candidates[a.Candidate])
	}
	if a.Theme != "" {
		choose(x.themes[a.Theme])
	}
	if a.Scope != "" {
		choose(x.scopes[a.Scope])
	}
	switch a.CandidateStatus {
	case "actives":
		choose(x.active)
	case "retirees":
		choose(x.withdrawn)
	}
	for _, term := range terms {
		if count == 0 {
			break
		}
		if rows, ok := x.termRows(term, count); ok {
			choose(rows)
		}
	}
	return func(yield func(int) bool) {
		if count == size {
			for i := range size {
				if !yield(i) {
					return
				}
			}
		} else {
			for _, row := range shortlist {
				if !yield(int(row)) {
					return
				}
			}
		}
	}
}
