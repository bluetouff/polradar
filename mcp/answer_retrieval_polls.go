package main

import (
	"encoding/json"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

var retrievalPollYear = regexp.MustCompile(`\b(?:en|de l annee|pendant l annee) (20[0-9]{2})\b`)

type retrievalPollFields struct {
	survey                                   pollSurveyFields
	total, registered, useful, allRegistered bool
}

func requestedRetrievalPollFields(topic string) retrievalPollFields {
	total, registered := pollSampleFields(topic)
	useful := answerHas(topic, "effectif utile", "base utile", "echantillon utile") ||
		answerHas(topic, "effectif", "effectifs", "base", "bases", "echantillon", "echantillons") &&
			answerHas(topic, "scenario", "scenarios", "hypothese", "hypotheses") && !total && !registered
	total = total || !useful && !registered && answerHas(topic, "taille de l echantillon", "effectif interroge", "effectifs interroges")
	survey := requestedPollSurveyFields(topic)
	return retrievalPollFields{survey: survey, total: total, registered: registered, useful: useful, allRegistered: asksWhetherAllRegistered(topic)}
}

func (c *snapshot) retrievePollNoticePieces(question string, query retrievalQuery) ([]answerItem, bool) {
	topic := query.topic
	fields := requestedRetrievalPollFields(topic)
	if fields == (retrievalPollFields{}) {
		return nil, false
	}
	number, validNotice := requestedRetrievalPollNotice(topic)
	ids := tokenSet(answerID.FindAllString(strings.ToLower(question), -1))
	institutes, exact := map[string]bool{}, ""
	commissioners := map[string]int{}
	bestCommissionerMatch := 0
	for _, row := range c.Polls {
		id := row.str("id")
		if ids[id] {
			if exact != "" && exact != id {
				return nil, true
			}
			exact = id
		}
		if institute := row.str("institute"); namedPollField(topic, institute) {
			institutes[institute] = true
		}
		name := row.str("commissioner")
		if _, seen := commissioners[name]; !seen {
			commissioners[name] = pollCommissionerMatches(topic, name)
			bestCommissionerMatch = max(bestCommissionerMatch, commissioners[name])
		}
	}
	fieldwork, validFieldwork := requestedPollFieldwork(topic)
	publication, _, validPublication := pollPublicationConstraint(topic)
	if !validPublication {
		return nil, false
	}
	dateQuestion := question
	if exact != "" {
		dateQuestion = strings.ReplaceAll(strings.ToLower(question), exact, " ")
	}
	dates, validDates := pollDateConstraints(dateQuestion, pollDateFieldwork)
	if exact == "" && number == "" && validDates && validNotice && (len(institutes) == 0 || len(dates) == 0 && fieldwork.start == "" && publication == "") {
		return nil, false
	}
	if !validNotice || !validFieldwork || !validDates || len(dates) > 3 || len(institutes) == 0 && answerHas(topic, pollInstituteNames...) ||
		c.contract.major("sondages") != dataMajor || c.pollNotices == nil {
		return nil, true
	}
	scenario, validScenario := requestedPollScenarioNumber(topic)
	if !validScenario {
		return nil, true
	}
	pages := answerNoticePage.FindAllStringSubmatch(topic, -1)
	var resultPage, factPage string
	if len(pages) > 0 {
		factPage = pages[0][1]
		if slices.ContainsFunc(pages[1:], func(match []string) bool { return match[1] != factPage }) {
			return nil, true
		}
		if fields.useful && answerHas(topic, "scenario", "hypothese") &&
			answerHas(topic, "presente a la page", "presentee a la page", "decrit a la page", "decrite a la page") {
			resultPage, factPage = factPage, ""
		}
	}
	year := ""
	if match := retrievalPollYear.FindStringSubmatch(topic); match != nil {
		year = match[1]
	}
	first := answerHas(topic, "premier tour")
	second := answerHas(topic, "second tour", "deuxieme tour")
	round := ""
	switch {
	case first && second:
		return nil, true
	case first:
		round = "premier"
	case second:
		round = "second"
	}
	var selected []record
	for _, row := range c.Polls {
		doc := c.pollPassageDocument(row)
		id := row.str("id")
		if doc.notice == "" || !documentaryNodeID.MatchString(id) || exact != "" && id != exact || number != "" && doc.notice != number ||
			len(institutes) != 0 && !institutes[row.str("institute")] || round != "" && row.str("round") != round ||
			resultPage != "" && string(row["noticePage"]) != resultPage ||
			commissioners[row.str("commissioner")] < bestCommissionerMatch ||
			year != "" && !pollPeriodMatches(row, year, true) || !fieldwork.matches(row) ||
			slices.ContainsFunc(dates, func(date pollDateConstraint) bool { return !date.matches(row) }) {
			continue
		}
		if scenario != 0 && c.pollPassageLocation(row, "usefulSample", string(row["usefulSample"])).scenarioNumber != scenario {
			continue
		}
		selected = append(selected, row)
	}
	if len(selected) == 0 {
		return nil, true
	}
	slices.SortFunc(selected, func(a, b record) int { return strings.Compare(a.str("id"), b.str("id")) })
	items := c.retrievalPollFacts(selected, fields, query.people, factPage)
	if factPage != "" {
		for i := range items {
			item := &items[i]
			item.Facts = slices.DeleteFunc(item.Facts, func(fact answerFact) bool {
				return !strings.HasSuffix(answerFactURL(fact, item.Sources), "#page="+factPage)
			})
			item.Sources = slices.DeleteFunc(item.Sources, func(source answerSource) bool {
				return !strings.HasSuffix(source.URL, "#page="+factPage)
			})
		}
		items = slices.DeleteFunc(items, func(item answerItem) bool { return len(item.Facts) == 0 })
	}
	return items, true
}

func requestedRetrievalPollNotice(topic string) (string, bool) {
	text := strings.ReplaceAll(" "+topic+" ", " notices ", " notice ")
	number := ""
	for _, match := range pollNoticeNumber.FindAllStringSubmatchIndex(text, -1) {
		current := text[match[2]:match[3]]
		if number != "" && number != current {
			return "", false
		}
		number = current
		tail := strings.Fields(text[match[1]:])
		if len(tail) > 1 && (tail[0] == "et" || tail[0] == "ou") && pollPassageNumber.MatchString(tail[1]) && tail[1] != number {
			return "", false
		}
	}
	return number, true
}

func (c *snapshot) retrievalPollFacts(rows []record, fields retrievalPollFields, people []candidate, page string) []answerItem {
	var items []answerItem
	row := rows[0]
	doc := c.pollPassageDocument(row)
	surveyID := row.str("surveyId")
	sameSurvey := func(other record) bool {
		return other.str("surveyId") == surveyID && c.pollPassageDocument(other) == doc &&
			other.str("fieldworkStart") == row.str("fieldworkStart") && other.str("fieldworkEnd") == row.str("fieldworkEnd")
	}
	if len(rows) == 1 || surveyID != "" && !slices.ContainsFunc(rows, func(other record) bool { return !sameSurvey(other) }) {
		surveyRows := rows
		if surveyID != "" {
			// A scenario selector can narrow the useful sample, but it does not
			// remove other records of the same survey from the scope of its facts.
			surveyRows = nil
			for _, other := range c.Polls {
				if other.str("surveyId") == surveyID && sameSurvey(other) {
					surveyRows = append(surveyRows, other)
				}
			}
		}
		sameField := func(field string) bool {
			return !slices.ContainsFunc(surveyRows, func(other record) bool { return string(other[field]) != string(row[field]) })
		}
		survey := fields.survey
		survey.start = survey.start && sameField("fieldworkStart")
		survey.end = survey.end && sameField("fieldworkEnd")
		survey.commissioners = survey.commissioners && sameField("commissioner")
		total := fields.total && sameField("sampleSize")
		registered := fields.registered && sameField("registeredSample")
		item := retrievalPollNoticeItem(row, doc.notice, "enquete")
		source := c.pollNoticeCitation(row, reference{SourceID: doc.sourceID, Locator: "Notice de l’enquête"})
		item.addSource(source)
		if len(item.Sources) != 0 {
			c.addPollSample(&item, row, pollPeriod(row), source.ID, total, registered)
			if fields.allRegistered && sameField("sampleSize") && sameField("registeredSample") {
				c.addAllRegistered(&item, row, pollPeriod(row), source.ID)
			}
			c.addPollSurveyFacts(&item, row, survey, source.ID)
			if survey.firstPublication && sameField("firstPublication") {
				c.addPollFirstPublication(&item, row)
			}
			if len(item.Facts) != 0 {
				items = append(items, item)
			}
		}
	}
	if fields.useful {
		scenarios := slices.DeleteFunc(slices.Clone(rows), func(row record) bool {
			return !retrievalPollScenarioIncludes(row, people) ||
				page != "" && strconv.Itoa(c.pollPassageLocation(row, "usefulSample", string(row["usefulSample"])).page) != page
		})
		if len(scenarios) == 1 {
			row = scenarios[0]
			value, err := strconv.ParseInt(string(row["usefulSample"]), 10, 64)
			if err == nil && value > 0 {
				sample := strconv.FormatInt(value, 10)
				source := c.pollPassageSource(row, "usefulSample", sample)
				if source.URL != "" {
					item := retrievalPollNoticeItem(row, c.pollPassageDocument(row).notice, "scenario")
					item.addSource(source)
					c.appendPollFact(&item, row, "usefulSample", source.ID, answerFact{Label: "Effectif utile de ce scénario", Value: sample, Unit: "personnes", Period: pollPeriod(row)})
					items = append(items, item)
				}
			}
		}
	}
	return items
}

func retrievalPollScenarioIncludes(row record, people []candidate) bool {
	if len(people) == 0 {
		return true
	}
	var results []struct{ ID string }
	return json.Unmarshal(row["results"], &results) == nil && !slices.ContainsFunc(people, func(person candidate) bool {
		return !slices.ContainsFunc(results, func(result struct{ ID string }) bool { return result.ID == person.ID })
	})
}

func retrievalPollNoticeItem(row record, number, scope string) answerItem {
	id := row.str("id")
	page := site + "/sondages/#" + (url.Values{"enquete": {id}}).Encode()
	title := "Notice " + number + " · Enquête " + row.str("institute")
	if scope == "scenario" {
		title = "Notice " + number + " · " + row.str("scenario")
	} else {
		if survey := row.str("surveyId"); documentaryNodeID.MatchString(survey) {
			id = survey
		}
		id += "-notice-" + number
	}
	item := newAnswerItem(id, title, page)
	item.Author, item.Status = row.str("institute"), scope
	item.Summary = answerText(row.str("population"), 720)
	return item
}
