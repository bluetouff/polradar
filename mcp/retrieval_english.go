package main

import (
	"cmp"
	"math"
	"regexp"
	"slices"
	"strings"
)

// These terms are for discovery only. No expansion is used for quotations,
// identifiers, French queries or the text returned as evidence.
var englishSearchNoise = wordSet(`
  a an the this these those that there and or but so as of for from with without to in on at by
  about between before after into out over than under until through if then when where which what how
  why who whose much many does do did can could would will should has have had is are was were been
  be being get me my us his her our their they we you it its he she up new more other also same some
  any each most really still since according say says said next versus see find tell check want people france french candidates candidate
`)

var englishSearchConcept = func() map[string]string {
	words := map[string]string{}
	for _, group := range []string{
		"pension retirement retire retiree", "child children kid minor", "wage salary pay",
		"citizen citizenship nationality", "doctor physician gp", "poll survey polling",
		"election electoral", "president presidential", "commitment promise pledge",
		"change revision revise revised", "fund financing funding finance", "signature endorsement",
		"encrypt encrypted encryption", "vote voting voted voter", "family household",
		"responsibility responsible duty", "region regional", "municipality municipal city town",
		"tax taxes", "cost costing costed", "birth born", "budget budgeting",
		"save saving", "health medical healthcare", "airtime broadcasting broadcast", "parent mother father", "wealth fortune", "press media", "parliament parliamentary",
	} {
		terms := strings.Fields(group)
		for _, w := range terms {
			words[w] = terms[0]
		}
	}
	return words
}()

// English uses comma groups for thousands. Keep decimals and dates separate.
var englishThousands = regexp.MustCompile(`\b[0-9]{1,3}(?:,[0-9]{3})+\b`)

func englishSearchTerms(text string) []string {
	text = englishThousands.ReplaceAllStringFunc(text, func(n string) string { return strings.ReplaceAll(n, ",", "") })
	var terms []string
	for _, word := range strings.Fields(normalize(text)) {
		if len(word) < 2 || englishSearchNoise[word] {
			continue
		}
		if englishSearchConcept[word] == "" && len(word) > 3 {
			switch {
			case len(word) > 4 && strings.HasSuffix(word, "ies"):
				word = strings.TrimSuffix(word, "ies") + "y"
			case strings.HasSuffix(word, "s") && !strings.HasSuffix(word, "ss") && !strings.HasSuffix(word, "us") && !strings.HasSuffix(word, "is"):
				word = strings.TrimSuffix(word, "s")
			}
		}
		terms = append(terms, cmp.Or(englishSearchConcept[word], word))
	}
	slices.Sort(terms)
	return slices.Compact(terms)
}

type explainerPosting struct {
	id     string
	weight float64
}
type explainerIndex map[string][]explainerPosting

// One posting per term and document. Repetition in a long article must not
// outweigh a match in the headline or standfirst.
func (idx explainerIndex) add(e englishExplainer) {
	fields := map[string]float64{}
	for _, f := range []struct {
		text   string
		weight float64
	}{{e.SearchTerms, 1}, {e.Description, 2}, {e.Title, 3}} {
		for _, term := range englishSearchTerms(f.text) {
			fields[term] = f.weight
		}
	}
	for term, weight := range fields {
		idx[term] = append(idx[term], explainerPosting{e.ID, weight})
	}
}

func (edition englishEdition) findExplainers(question string) []englishExplainer {
	type match struct {
		id            string
		hits          int
		lead          int
		leadFrequency int
		weight, score float64
	}
	scores := map[string]match{}
	var total float64
	for _, term := range englishSearchTerms(question) {
		rows := edition.terms[term]
		if len(rows) == 0 {
			total++
			continue
		}
		idf := math.Log(float64(len(edition.explainers)+1) / float64(len(rows)+1))
		total += idf
		for _, row := range rows {
			m := scores[row.id]
			m.id = row.id
			m.hits++
			// A pair of generic or incidental words is not a subject match.
			if row.weight > 1 {
				m.lead++
				if m.lead == 1 || len(rows) < m.leadFrequency {
					m.leadFrequency = len(rows)
				}
			}
			m.weight += idf
			m.score += idf * row.weight
			scores[row.id] = m
		}
	}
	// Require two different concepts and coverage of the query. Cap the
	// absolute score floor at the weight of two unique terms in a small edition.
	minimum := min(4, 2*math.Log(float64(len(edition.explainers)+1)/2))
	title := normalize(question)
	var ranked []match
	for _, m := range scores {
		if normalize(edition.explainers[m.id].Title) == title {
			m.score = math.Inf(1)
		} else {
			// With just two hits, require a distinctive term in the headline
			// or summary. A lone lead term needs stronger specificity.
			if m.hits < 2 || m.weight < total*.30 || m.score < minimum {
				continue
			}
			if m.hits == 2 {
				limit := len(edition.explainers) / 4
				if m.lead == 1 {
					limit /= 2
				}
				if m.lead == 0 || m.leadFrequency > max(1, limit) {
					continue
				}
			}
		}
		ranked = append(ranked, m)
	}
	slices.SortFunc(ranked, func(a, b match) int { return cmp.Or(cmp.Compare(b.score, a.score), strings.Compare(a.id, b.id)) })
	// Allow a close alternative, leaving space for the original catalogue.
	var out []englishExplainer
	for _, m := range ranked {
		if len(out) == 2 || m.score < ranked[0].score*.8 {
			break
		}
		out = append(out, edition.explainers[m.id])
	}
	return out
}

// Resolve the English hits against this snapshot's original evidence before
// pagination. Keep a ranked passage if the French index already found one.
func (index *retrievalIndex) mergeExplainers(rows []int, matches []englishExplainer, query retrievalQuery, filters *answerConstraints) []int {
	var first []int
	for _, e := range matches {
		id, ok := index.publicIDs["dossier-"+e.ID]
		if !ok {
			continue
		}
		parent := index.items[id]
		if !e.matches(parent.item) || filters != nil && !index.inScope(id, *filters) || !parent.matchesPeople(query.people) {
			continue
		}
		// A passage chosen by the existing ranker is more precise than
		// the document opening. Otherwise use the same opening as ID lookup.
		pos := slices.IndexFunc(rows, func(n int) bool {
			item := index.items[n].item
			return item.Passage != nil && e.matches(item)
		})
		if pos >= 0 {
			id = rows[pos]
		} else {
			pos = slices.Index(rows, id)
			for _, n := range index.passages[parent.item.ID] {
				if e.matches(index.items[n].item) && opensOnDocument(parent, index.items[n]) && (filters == nil || index.inScope(n, *filters)) {
					id = n
					break
				}
			}
		}
		if pos >= 0 {
			rows = slices.Delete(rows, pos, pos+1)
		}
		first = append(first, id)
	}
	return append(first, rows...)
}

func (e englishExplainer) matches(item answerItem) bool {
	return item.ID == "dossier-"+e.ID && item.Status == "dossier" && item.Version == "" && item.URL == site+e.OriginalURL
}
