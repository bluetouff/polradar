package main

import (
	"encoding/json"
	"net/url"
	"strconv"
	"strings"
)

// Collection adapters only expose records from the current snapshot. The
// search text locates an item; its sources and typed facts serve as evidence.
func (c *snapshot) appendRetrievalCollectionItems(emit func(retrievalItem)) {
	add := func(collection string, item answerItem, fields ...string) {
		if item.ID == "" || item.Title == "" || item.URL == "" || len(item.Sources) == 0 {
			return
		}
		result := documentaryAnswer{Results: []answerItem{item}}
		result.bindFactCitations()
		emit(retrievalItem{collection: collection, item: result.Results[0], text: answerText(strings.Join(fields, " "), 1600)})
	}
	for _, collection := range []struct {
		name string
		item func(record)
	}{
		{"droit", func(row record) { c.appendRetrievalLaw(row, add) }},
		{"economie", func(row record) { appendRetrievalSeries(row, emit) }},
		{"verifications", func(row record) {
			page := site + collections["verifications"].page + "#" + url.PathEscape(row.str("id"))
			item := verificationAnswerItem(row, page, false)
			add("verifications", item, row.str("quote"), row.str("period"), row.str("context"))
		}},
		{"breves", func(row record) {
			result := newDocumentaryAnswer("breve")
			if c.answerBriefItem(&result, row, "date de l evenement date de la source publication sur polradar") == nil {
				for _, item := range result.Results {
					add("breves", item, row.str("description"), row.str("category"))
				}
			}
		}},
		{"debats", func(row record) { c.appendRetrievalDebate(row, add) }},
	} {
		if c.contract.major(collection.name) != dataMajor {
			continue
		}
		rows, err := c.answerRecords(collection.name)
		if err != nil {
			continue
		}
		for _, row := range rows {
			collection.item(row)
		}
	}
	if c.contract.major("agenda") == dataMajor {
		result := newDocumentaryAnswer("calendrier")
		if c.answerElectionDates(&result, "") == nil {
			for _, item := range result.Results {
				add("agenda", item, "calendrier électoral présidentielle scrutin date annoncée", item.Date)
			}
		}
	}
	c.appendRetrievalPollNotices(add)
}

func (c *snapshot) appendRetrievalLaw(row record, add func(string, answerItem, ...string)) {
	id, page := row.str("id"), answerPageURL(row.str("page"))
	if id == "" || page == "" {
		return
	}
	var rules []lawRule
	if json.Unmarshal(row["rules"], &rules) != nil {
		return
	}
	for i, rule := range rules {
		item := c.lawRuleEvidence(id+"-"+strconv.Itoa(i+1), row, rule, lawReference.structuredFact, true)
		add("droit", item, row.str("title"), row.str("question"), rule.Body)
	}
}

func (c *snapshot) appendRetrievalDebate(row record, add func(string, answerItem, ...string)) {
	var passage struct{ ID, Title, URL, Passage, Published, Checked string }
	if json.Unmarshal(row["source"], &passage) != nil || passage.Passage == "" || row.str("author") == "" {
		return
	}
	source := c.bySource[passage.ID]
	base, _, _ := strings.Cut(passage.URL, "#")
	reference, _, _ := strings.Cut(source.URL, "#")
	page := answerPageURL(row.str("url"))
	if source.ID == "" || !sameDebateVideo(base, reference) || page == "" {
		return
	}
	item := newAnswerItem(row.str("id"), row.str("title"), page)
	item.Author, item.Person, item.Status = row.str("author"), row.str("candidate"), row.str("nature")
	item.Version, item.Summary = row.str("version"), answerText(row.str("description"), 720)
	if dayOK(row.str("date")) {
		item.Date, item.Kind = row.str("date"), row.str("dateType")
	}
	item.addSource(answerSource{ID: source.ID, Document: passage.Title, URL: answerDocumentURL(debateVideoCue(passage.URL, passage.Passage)), Passage: passage.Passage,
		Publication: passage.Published, Consultation: passage.Checked})
	collection := "debats"
	if item.Status == "archive" || c.people[item.Person].WithdrawnOn != "" {
		collection, item.Status = "archives", "archive"
	}
	add(collection, item, row.str("description"), row.str("theme"), row.str("format"), passage.Passage)
}

func (c *snapshot) appendRetrievalPollNotices(add func(string, answerItem, ...string)) {
	if c.contract.major("sondages") != dataMajor || c.pollNotices == nil {
		return
	}
	seen := map[[5]string]bool{}
	for _, row := range c.Polls {
		id := row.str("id")
		audit := c.pollNotices.audits[id]
		sourceID := row.str("noticeSource")
		if !documentaryNodeID.MatchString(id) || audit.number == "" || row.str("institute") == "" || !audit.matchesSource(c.bySource[sourceID].URL) {
			continue
		}
		source := c.pollNoticeCitation(row, reference{SourceID: sourceID, Locator: "Notice de l’enquête"})
		key := [5]string{audit.number, sourceID, row.str("surveyId"), row.str("fieldworkStart"), row.str("fieldworkEnd")}
		if !seen[key] {
			seen[key] = true
			item := retrievalPollNoticeItem(row, audit.number, "enquete")
			item.addSource(source)
			add("sondages", item, "Sondage", row.str("commissioner"), row.str("fieldworkStart"), row.str("fieldworkEnd"), row.str("published"))
		}
		if c.pollPassageLocation(row, "usefulSample", string(row["usefulSample"])).page != 0 {
			// A generic lexical match may locate a notice or scenario. Only the
			// scoped poll selector can expose its fields and page citations.
			item := retrievalPollNoticeItem(row, audit.number, "scenario")
			item.addSource(source)
			add("sondages", item, "Sondage", row.str("commissioner"))
		}
	}
}
