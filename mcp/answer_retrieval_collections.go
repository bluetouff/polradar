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
		{"economie", func(row record) { appendRetrievalSeries(row, add) }},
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
		item := newAnswerItem(id+"-"+strconv.Itoa(i+1), rule.Title, page)
		item.Status, item.Summary = "droit-en-vigueur", answerText(rule.Body, 720)
		if dayOK(row.str("checked")) {
			item.Date, item.Kind = row.str("checked"), "consultation"
		}
		for _, ref := range rule.Refs {
			source := c.answerCitation(reference{SourceID: ref.SourceID, Locator: ref.Label})
			source.URL = answerDocumentURL(ref.URL)
			item.addSource(source)
			if fact := ref.Fact; fact != nil && (fact.Kind == "option" || fact.Kind == "delai") && fact.Label != "" && fact.Value != "" && len(item.Facts) < answerFactLimit &&
				answerFactURL(answerFact{SourceID: source.ID, URLSource: source.URL}, item.Sources) != "" {
				item.Facts = append(item.Facts, answerFact{Label: fact.Label, Value: fact.Value, Unit: fact.Unit, Basis: fact.Basis, SourceID: source.ID, URLSource: source.URL})
			}
		}
		add("droit", item, row.str("title"), row.str("question"), rule.Body)
	}
}

func appendRetrievalSeries(row record, add func(string, answerItem, ...string)) {
	id, code := row.str("id"), row.str("dataset")
	if !documentaryNodeID.MatchString(id) || code == "" {
		return
	}
	var links struct{ Table string }
	if json.Unmarshal(row["links"], &links) != nil {
		return
	}
	item := newAnswerItem(id, row.str("title"), site+"/economie/"+id+"/")
	item.Author, item.Summary = "Eurostat", answerText(row.str("description"), 720)
	item.addSource(answerSource{ID: code, Document: "Eurostat · " + item.Title, URL: answerDocumentURL(links.Table), Passage: code})
	if len(item.Sources) == 0 {
		return
	}
	result := newDocumentaryAnswer("economie")
	answerSeriesMetadata(&result, item, row, true, true)
	item = result.Results[0]
	var latest []string
	if json.Unmarshal(row["latest"], &latest) == nil {
		previous := len(item.Facts)
		addObservation(&item, latest, row)
		if len(item.Facts) > previous {
			item.Facts[previous].Label = "Dernière observation de cette édition · " + item.Title
		}
	}
	add("economie", item, code, row.str("group"), row.str("unit"))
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
	if source.ID == "" || base != reference || page == "" {
		return
	}
	item := newAnswerItem(row.str("id"), row.str("title"), page)
	item.Author, item.Person, item.Status = row.str("author"), row.str("candidate"), row.str("nature")
	item.Version, item.Summary = row.str("version"), answerText(row.str("description"), 720)
	if dayOK(row.str("date")) {
		item.Date, item.Kind = row.str("date"), row.str("dateType")
	}
	item.addSource(answerSource{ID: source.ID, Document: passage.Title, URL: answerDocumentURL(passage.URL), Passage: passage.Passage,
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
	seen := map[[9]string]bool{}
	for _, row := range c.Polls {
		id := row.str("id")
		audit := c.pollNotices.audits[id]
		if !documentaryNodeID.MatchString(id) || audit.number == "" || row.str("institute") == "" ||
			!audit.matchesSource(c.bySource[row.str("noticeSource")].URL) {
			continue
		}
		institute := row.str("institute")
		page := site + "/sondages/#" + (url.Values{"enquete": {id}}).Encode()
		key := [9]string{audit.number, row.str("noticeSource"), row.str("surveyId"), row.str("fieldworkStart"), row.str("fieldworkEnd"),
			row.str("commissioner"), string(row["sampleSize"]), string(row["registeredSample"]), string(row["firstPublication"])}
		if !seen[key] {
			seen[key] = true
			item := newAnswerItem(id+"-notice", "Notice "+audit.number+" · Enquête "+institute, page)
			item.Author, item.Status = institute, "enquete"
			item.Summary = answerText(row.str("population"), 720)
			source := c.pollNoticeCitation(row, reference{SourceID: row.str("noticeSource"), Locator: "Présentation et méthodologie de l’enquête"})
			item.addSource(source)
			if len(item.Sources) != 0 {
				c.addPollSurveyFacts(&item, row, pollSurveyFields{start: true, end: true, commissioners: true}, source.ID)
				c.addPollSample(&item, row, pollPeriod(row), source.ID, true, true)
				c.addPollFirstPublication(&item, row)
				add("sondages", item, "Notice n° "+audit.number, row.str("commissioner"), row.str("fieldworkStart"), row.str("fieldworkEnd"), row.str("published"))
			}
		}
		var sample json.Number
		if json.Unmarshal(row["usefulSample"], &sample) != nil || sample == "" {
			continue
		}
		source := c.pollPassageSource(row, "usefulSample", sample.String())
		if source.URL == "" {
			continue
		}
		item := newAnswerItem(id, "Notice "+audit.number+" · "+row.str("scenario"), page)
		item.Author, item.Status = institute, "scenario"
		item.addSource(source)
		c.appendPollFact(&item, row, "usefulSample", source.ID, answerFact{Label: "Effectif utile de ce scénario", Value: sample.String(), Unit: "personnes", Period: pollPeriod(row)})
		add("sondages", item, "Notice n° "+audit.number, row.str("scenario"), row.str("commissioner"))
	}
}
