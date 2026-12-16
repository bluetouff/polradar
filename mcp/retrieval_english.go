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
  any each most really still since according say says said next versus see find tell check want people france french
`)

var englishSearchConcept = func() map[string]string {
	words := map[string]string{}
	for _, group := range []string{
		"pension retirement retire retiree", "child children kid minor", "wage salary pay",
		"citizen citizenship nationality", "doctor physician gp", "poll survey polling",
		"election electoral", "president presidential", "commitment promise pledge",
		"change revision revise revised", "fund financing funding finance", "signature endorsement endorse endorsed sponsorship",
		"encrypt encrypted encryption", "vote voting voted voter", "family household",
		"responsibility responsible duty", "region regional", "municipality municipal city town",
		"tax taxes", "cost costing costed", "birth born", "budget budgeting",
		"save saving", "health medical healthcare", "airtime broadcasting broadcast", "parent mother father", "wealth fortune", "press media", "parliament parliamentary",
		"rail railway train", "tender procurement contract", "temporary temporarily provisional",
		"prison prisoner", "notify notified notifying notification", "withdraw withdrew withdrawal",
		"retrofit renovation renovate", "repay repayment repaying", "pass passed passes",
		"journalist reporter journalism", "independent independence", "industry industrial manufacturing",
		"environment environmental", "researcher scientist", "bill legislation legislative",
		"agree agreed agreement", "disagree disagreed disagreement", "job post", "move moving redeploy redeploying reassign reassigned",
		"association organisation organization", "grant subsidy", "contribute contributing contribution",
		"work working worked employment", "training retraining", "alliance coalition",
		"protection protect safeguard", "insoumise lfi", "assembly mp mps deputies",
		"invite invited invitation", "candidate contender hopeful", "visit visiting visited",
		"filed lodged", "cancel cancelled canceled cancellation", "television tv", "start started starting",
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

// Normalize phrases before splitting words. Keep the full spans bounded
// so e.g. a reference to a house alone is not a parliamentary query.
var englishDiscoveryPhrases = []englishAlias{
	alias("(?:call|called|calls|calling) off", "cancel"),
	alias("out of work", "unemployment"),
	alias("artificial intelligence", "ai"),
	alias("upper house", "senate"),
	alias("lower house", "assembly"),
	alias("(?:sends?|sent) (?:it )?back", "return"),
	alias("back office", "administrative"),
	alias("front line", "frontline"),
	alias("(?:dropped|drops?) out", "withdraw"),
	alias("nis 2", "nis2"),
}

func englishProseTerms(text string) []string {
	for _, a := range englishDiscoveryPhrases {
		text = a.pattern.ReplaceAllString(text, a.text)
	}
	return englishSearchTerms(text)
}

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

type storyPosting struct {
	id         string
	weight     float64
	vocabulary int
}
type storyIndex map[string][]storyPosting

// One posting per term and document. Repetition in a long article must not
// outweigh a match in the headline or standfirst.
func (idx storyIndex) add(e englishStory) {
	idx.addText(e.publicID(), e.Title, e.Description, e.SearchTerms)
}

func (idx storyIndex) addText(id, title, summary, body string) {
	fields := map[string]float64{}
	for _, f := range []struct {
		terms  []string
		weight float64
	}{
		// The body vocabulary is sorted and has no word order.
		{englishSearchTerms(body), 1},
		{englishProseTerms(summary), 2},
		{englishProseTerms(title), 3},
	} {
		for _, term := range f.terms {
			fields[term] = f.weight
		}
	}
	for term, weight := range fields {
		idx[term] = append(idx[term], storyPosting{id: id, weight: weight, vocabulary: len(fields)})
	}
}

type storyMatch struct {
	id                            string
	hits, lead                    int
	leadFrequency, titleFrequency int
	vocabulary                    int
	weight, score                 float64
}

// A broad article can collect incidental matches from many sections. Among
// the shortlisted stories, prefer denser coverage only when the headline
// or summary also gives stronger evidence. Keep a rare identifying term
// (for example the polling firm) when it already occurs in the title.
func (m storyMatch) moreFocusedThan(top storyMatch, rarest int) bool {
	if top.titleFrequency == rarest && m.titleFrequency != rarest {
		return false
	}
	// A title match must be more than twice as specific to override a tie in coverage.
	strongerTitle := m.titleFrequency > 0 && (top.titleFrequency == 0 || 2*m.titleFrequency < top.titleFrequency)
	if m.lead <= top.lead && !strongerTitle {
		return false
	}
	return m.score/math.Sqrt(float64(m.vocabulary)) > top.score/math.Sqrt(float64(top.vocabulary))
}

func englishTopicOnly(question string) bool {
	// An entire query that names a mapped topic must keep the same
	// catalogue ranking as its French equivalent. Additional words may
	// identify a particular publication on that topic.
	subject := strings.Trim(strings.Join(strings.Fields(question), " "), " ?!.,")
	if subject == "" {
		return true
	}
	for _, topic := range englishTopicPhrases {
		if topic.pattern.FindString(subject) == subject {
			return true
		}
	}
	return false
}

func (edition englishEdition) findStories(question string) []englishStory {
	if englishTopicOnly(question) {
		return nil
	}
	scores := map[string]storyMatch{}
	var total float64
	rarest := len(edition.stories) + 1
	for _, term := range englishProseTerms(question) {
		rows := edition.terms[term]
		if len(rows) == 0 {
			total++
			continue
		}
		idf := math.Log(float64(len(edition.stories)+1) / float64(len(rows)+1))
		total += idf
		rarest = min(rarest, len(rows))
		for _, row := range rows {
			m := scores[row.id]
			m.id = row.id
			m.vocabulary = row.vocabulary
			if row.weight == 3 && (m.titleFrequency == 0 || len(rows) < m.titleFrequency) {
				m.titleFrequency = len(rows)
			}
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
	minimum := min(4, 2*math.Log(float64(len(edition.stories)+1)/2))
	title := normalize(question)
	var ranked []storyMatch
	for _, m := range scores {
		if normalize(edition.stories[m.id].Title) == title {
			m.score = math.Inf(1)
		} else {
			// With just two hits, require a distinctive term in the headline
			// or summary. A lone lead term needs stronger specificity.
			if m.hits < 2 || m.weight < total*.35 || m.score < minimum {
				continue
			}
			if m.hits == 2 {
				limit := len(edition.stories) / 6
				if m.lead == 1 {
					if m.weight < total*.5 {
						continue
					}
					limit /= 2
				}
				if m.lead == 0 || m.leadFrequency > max(1, limit) {
					continue
				}
			}
		}
		ranked = append(ranked, m)
	}
	slices.SortFunc(ranked, func(a, b storyMatch) int { return cmp.Or(cmp.Compare(b.score, a.score), strings.Compare(a.id, b.id)) })
	// Keep up to two close hits. When a cluster of short headlines
	// outranks a longer analysis (or vice versa), also retain the best
	// complementary format if it covers half the query and at least three
	// concepts. Never expand an exact title match to unrelated titles.
	var out []englishStory
	var best storyMatch
	first := 0
	var brief, explainer bool
	for _, m := range ranked {
		if len(out) == answerLimit || m.score < ranked[0].score*.5 {
			break
		}
		e := edition.stories[m.id]
		close := len(out) < 2 && m.score >= ranked[0].score*.8
		complementary := (e.isBrief() && !brief) || (!e.isBrief() && !explainer)
		if !close && !(complementary && m.hits >= 3 && m.weight >= total*.5) {
			continue
		}
		if e.isBrief() {
			brief = true
		} else {
			explainer = true
		}
		// Keep selection thresholds relative to the raw score. Only change
		// the order of admitted stories, and leave exact title matches intact.
		if len(out) == 0 || !math.IsInf(best.score, 1) && m.moreFocusedThan(best, rarest) {
			first, best = len(out), m
		}
		out = append(out, e)
	}
	if first > 0 {
		winner := out[first]
		copy(out[1:first+1], out[:first])
		out[0] = winner
	}
	return out
}

// A verified shared story already represents the named candidates. Resolve
// passages through their original catalogue record, never the translated
// wording alone. Keep individual results for partial or missing coverage.
func (index *retrievalIndex) sharedStoryFirst(ranked []int, stories []englishStory, people []candidate) bool {
	if len(ranked) == 0 {
		return false
	}
	for _, story := range stories {
		if !story.matches(index.items[ranked[0]].item) {
			continue
		}
		id, ok := index.publicIDs[story.publicID()]
		if !ok {
			return false
		}
		parent := index.items[id]
		if !story.matches(parent.item) {
			return false
		}
		for _, person := range people {
			if !parent.coversStoryCandidate(person) {
				return false
			}
		}
		return true
	}
	return false
}

// A multi-candidate headline often gives surnames only. The catalogue's
// explicit candidate links disambiguate these cases.
func (parent retrievalItem) coversStoryCandidate(person candidate) bool {
	return parent.facets != nil && slices.Contains(parent.facets.Candidates, person.ID) ||
		parent.matchesPeople([]candidate{person})
}

// Resolve the English hits against this snapshot's original evidence before
// pagination. Keep a ranked passage if the French index already found one.
func (index *retrievalIndex) mergeStories(rows []int, matches []englishStory, query retrievalQuery, filters *answerConstraints) []int {
	var first []int
	for _, e := range matches {
		id, ok := index.publicIDs[e.publicID()]
		if !ok {
			continue
		}
		parent := index.items[id]
		if !e.matches(parent.item) || filters != nil && !index.inScope(id, *filters) ||
			len(query.people) > 0 && !slices.ContainsFunc(query.people, parent.coversStoryCandidate) {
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
			for _, n := range index.passages[e.publicID()] {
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

func (e englishStory) isBrief() bool {
	return strings.HasPrefix(e.OriginalURL, "/breves/")
}

func (e englishStory) publicID() string {
	if e.isBrief() {
		return "breve-" + e.ID
	}
	return "dossier-" + e.ID
}

func (e englishStory) matches(item answerItem) bool {
	if item.Version != "" || item.URL != site+e.OriginalURL {
		return false
	}
	if e.isBrief() {
		return item.ID == e.publicID() && item.Status == "breve" ||
			item.Status == "" && item.Kind == "publication" && (item.ID == e.ID || item.ID == e.publicID())
	}
	return item.ID == e.publicID() && item.Status == "dossier"
}
