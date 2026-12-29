package main

import (
	"cmp"
	"math"
	"regexp"
	"slices"
	"strings"
)

// Keep the vocabulary and frequencies of short records separate from long
// articles. English terms select original records, never translated evidence.
type englishDiscovery struct {
	edition          englishEdition
	stories          []englishStory
	topic            string
	terms            []string
	proposalQuestion bool
}

var englishProposalQuestion = regexp.MustCompile(`\b(?:(?:what|which)\b.*\b(?:propose|proposed|proposals|call for|called for|say|said)\b|how (?:would|will)\b)`)

func (ed englishEdition) discover(question, topic string, named bool) *englishDiscovery {
	stories := ed.findStories(question)
	normalized := normalize(question)
	exactStory := len(stories) > 0 && normalize(stories[0].Title) == normalized
	d := &englishDiscovery{edition: ed, stories: stories, topic: topic,
		proposalQuestion: named && !exactStory && englishProposalQuestion.MatchString(normalized)}
	if !named {
		if !englishTopicOnly(question) {
			d.terms = englishProseTerms(question)
		}
		return d
	}
	// A compound surname may account for every matching word. When a
	// subject is specified, require evidence beyond the person's name.
	d.terms = englishProseTerms(topic)
	if len(d.terms) > 0 {
		d.stories = slices.DeleteFunc(d.stories, func(e englishStory) bool {
			if normalize(e.Title) == normalize(question) {
				return false
			}
			for _, term := range d.terms {
				if slices.ContainsFunc(ed.terms[term], func(p storyPosting) bool { return p.id == e.publicID() }) {
					return false
				}
			}
			return true
		})
	}
	return d
}

func (d *englishDiscovery) mergePolicies(index *retrievalIndex, rows []int, q retrievalQuery, filters *answerConstraints) []int {
	if len(d.terms) == 0 || len(q.dates) > 0 {
		return rows
	}
	type match struct {
		id    int
		hits  int
		title bool
		score float64
	}
	allowArchives := q.archive || filters != nil && (filters.Scope == "archive" || filters.Archives != nil && *filters.Archives)
	scores := make(map[int]match)
	for _, term := range d.terms {
		postings := d.edition.policyTerms[term]
		weight := 1 + math.Log(float64(1+len(d.edition.policies))/float64(1+len(postings)))
		for _, p := range postings {
			policy := d.edition.policies[p.id]
			id, ok := index.publicIDs["mesure-"+policy.ID]
			if !ok {
				continue
			}
			entry := &index.items[id]
			if entry.recipe != "mesure" || entry.item.Version != p.id || !entry.matchesPeople(q.people) ||
				(filters != nil && !index.inScope(id, *filters)) ||
				entry.item.Status == "archive" && !allowArchives {
				continue
			}
			m := scores[id]
			m.id = id
			m.hits++
			m.title = m.title || p.weight == 3
			m.score += p.weight * weight
			scores[id] = m
		}
	}
	var ranked []match
	for id, m := range scores {
		policy := d.edition.policies[index.items[m.id].item.Version]
		if normalize(policy.Title) == d.topic {
			m.score = math.Inf(1)
		} else if m.hits*2 < len(d.terms) || m.hits < 2 && !(len(q.people) > 0 && len(d.terms) == 1 && m.title) {
			// A single word can only identify a record in a named candidate's
			// catalogue when the title itself contains the requested term.
			delete(scores, id)
			continue
		}
		ranked = append(ranked, m)
	}
	if len(ranked) == 0 {
		return rows
	}
	slices.SortFunc(ranked, func(a, b match) int {
		if order := cmp.Compare(b.score, a.score); order != 0 {
			return order
		}
		x, y := index.items[a.id].item, index.items[b.id].item
		// Use the last check only for equally relevant records of one named
		// candidate. Never favour a candidate because of an update date.
		if len(q.people) == 1 && x.Date != y.Date {
			return strings.Compare(y.Date, x.Date)
		}
		return strings.Compare(x.ID, y.ID)
	})
	// Reorder catalogue entries before pagination. Keep additional source
	// passages reachable and avoid duplicating a bilingual match.
	// The French catalogue also indexes the English names of calculators.
	// Keep a matching tool visible for a general query even when many
	// proposals use the same terminology.
	merged := make([]int, 0, len(rows)+len(ranked))
	if len(q.people) == 0 && !math.IsInf(ranked[0].score, 1) {
		for _, id := range rows[:min(answerLimit, len(rows))] {
			if index.items[id].item.Status == "simulateur" {
				merged = append(merged, id)
			}
		}
	}
	tools := len(merged)
	for _, m := range ranked {
		merged = append(merged, m.id)
	}
	for _, id := range rows {
		if _, ok := scores[id]; ok {
			continue
		}
		if slices.Contains(merged[:tools], id) {
			continue
		}
		merged = append(merged, id)
	}
	return merged
}
