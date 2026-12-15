package main

import (
	"regexp"
	"slices"
	"strings"
)

var municipalQualifier = regexp.MustCompile("^(?:0[1-9]|[1-8][0-9]|9[0-5]|2[AB]|9[78][0-9]|(?:[0-9]{2}|2[AB])[0-9]{3})$")
var municipalLongWord = regexp.MustCompile("^[a-z]{6,32}$")

// Try one insertion, deletion, substitution or adjacent transposition. Only
// long alphabetic tokens are eligible. Lookups use the existing exact index.
func municipalEdits(word string, visit func(string)) {
	if !municipalLongWord.MatchString(word) {
		return
	}
	for i := 0; i <= len(word); i++ {
		if i+1 < len(word) && word[i] != word[i+1] {
			visit(word[:i] + word[i+1:i+2] + word[i:i+1] + word[i+2:])
		}
		if i < len(word) && len(word) > 6 {
			visit(word[:i] + word[i+1:])
		}
		for ch := byte('a'); ch <= 'z'; ch++ {
			if i < len(word) && word[i] != ch {
				visit(word[:i] + string(ch) + word[i+1:])
			}
			if len(word) < 32 {
				visit(word[:i] + string(ch) + word[i:])
			}
		}
	}
}

var municipalVocabularyWords = func() map[string]bool {
	words := map[string]bool{}
	add := func(t string) {
		for _, w := range strings.Fields(t) {
			words[w] = true
		}
	}
	add(municipalLexicon.Connectors)
	for _, groups := range []map[string][]string{municipalLexicon.Topics, municipalLexicon.Qualifiers} {
		for _, phrases := range groups {
			for _, phrase := range phrases {
				add(phrase)
			}
		}
	}
	return words
}()

// Match the browser's oneTypo on ASCII tokens without generating edits
// for every word of unrelated questions.
func municipalOneTypo(a, b string) bool {
	if len(a) > len(b) {
		a, b = b, a
	}
	if len(b)-len(a) > 1 || a == b {
		return false
	}
	i := 0
	for i < len(a) && a[i] == b[i] {
		i++
	}
	if len(a) < len(b) {
		return a[i:] == b[i+1:]
	}
	return a[i+1:] == b[i+1:] || (i+1 < len(a) && a[i] == b[i+1] && a[i+1] == b[i] && a[i+2:] == b[i+2:])
}

func municipalCorrection(q string) string {
	words := strings.Fields(normalize(strings.ReplaceAll(q, "²", "2")))
	if len(words) > 24 {
		return ""
	}
	changed := false
	for i, w := range words {
		if municipalVocabularyWords[w] || !municipalLongWord.MatchString(w) {
			continue
		}
		match := ""
		for v := range municipalVocabularyWords {
			if !municipalOneTypo(w, v) || !municipalLongWord.MatchString(v) {
				continue
			}
			if match != "" || changed {
				return ""
			}
			match = v
		}
		if match == "" {
			continue
		}

		changed = true
		words[i] = match
	}
	if !changed {
		return ""
	}
	return strings.Join(words, " ")
}

func (d *territories) nearbyPlaces(key string) []string {
	if len(key) > 96 {
		return nil
	}
	var candidates []string
	parts := strings.Fields(key)
	for i, word := range parts {
		if municipalVocabularyWords[word] {
			continue
		}
		municipalEdits(word, func(v string) {
			parts[i] = v
			for _, code := range d.byPlace[strings.Join(parts, " ")] {
				if !slices.Contains(candidates, code) {
					candidates = append(candidates, code)
				}
			}
		})
		parts[i] = word
	}
	slices.Sort(candidates)
	return candidates
}

// Exact topic and exact name win. Allow a single spelling repair in either
// the indicator or the place, never both, and preserve ambiguous matches.
func (c *snapshot) findMunicipalAnswer(question, lang string) (documentaryAnswer, bool, string, error) {
	fields, words := municipalQuery(question)
	var d *territories
	var err error
	var codes []string
	if len(words) > 0 {
		d, err = c.loadTerritories()
		if err != nil {
			return documentaryAnswer{}, false, lang, err
		}
		codes = d.resolvePlace(words)
	}
	if len(codes) == 0 {
		if fixed := municipalCorrection(question); fixed != "" {
			if f, w := municipalQuery(fixed); len(w) > 0 {
				if d == nil {
					d, err = c.loadTerritories()
					if err != nil {
						return documentaryAnswer{}, false, lang, err
					}
				}
				if found := d.resolvePlace(w); len(found) > 0 {
					fields, codes, question = f, found, fixed
				}
			}
		}
		if len(codes) == 0 && len(words) > 0 && len(words) <= 12 {
			codes = d.placeMatch(words, true)
		}
	}
	if len(codes) == 0 {
		return documentaryAnswer{}, false, lang, nil
	}
	if lang == "" && (isEnglishQuestion(question) || englishMunicipalQuery(question)) {
		lang = "en"
	}
	result, handled, err := c.municipalAnswer(fields, codes, d, lang == "en")
	return result, handled, lang, err
}
