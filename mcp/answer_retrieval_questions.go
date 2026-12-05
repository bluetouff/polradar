package main

import (
	"encoding/json"
	"slices"
	"strings"
)

type retrievalQuestionDossier struct {
	Candidate, Status               string
	Positions, Complements, Reviews json.RawMessage
}

func (d retrievalQuestionDossier) hasMaterial() bool {
	for _, rows := range []json.RawMessage{d.Positions, d.Complements, d.Reviews} {
		if len(rows) > 2 && string(rows) != "null" {
			return true
		}
	}
	return false
}

// Store a single discovery entry per editorial question. Its candidate rows
// already live in the snapshot and are rendered only after the question ranks.
func (c *snapshot) appendRetrievalQuestionItems(emit func(retrievalItem)) {
	d, err := c.dossiers()
	if err != nil {
		return
	}
	for _, question := range d.Questions {
		id, title, page := question.str("id"), question.str("title"), answerPageURL(question.str("url"))
		if !documentaryNodeID.MatchString(id) || title == "" || page == "" {
			continue
		}
		complete, err := d.questionDocument(id)
		var candidates []retrievalQuestionDossier
		if err != nil || json.Unmarshal(complete["positions"], &candidates) != nil {
			continue
		}
		var names, aliases []string
		for _, row := range candidates {
			if person := c.people[row.Candidate]; row.hasMaterial() && person.Name != "" {
				names = append(names, person.Name)
			}
		}
		if raw := question["answerAliases"]; raw != nil && json.Unmarshal(raw, &aliases) != nil {
			continue
		}
		item := newAnswerItem("question:"+id, title, page)
		item.addSource(answerSource{ID: item.ID, Document: title, URL: page, Passage: "Dossier comparatif"})
		text := answerText(strings.Join(append([]string{id, question.str("theme"), strings.Join(names, " ")}, aliases...), " "), 2000)
		emit(retrievalItem{collection: "questions", item: item, text: text, recipe: "question", expand: func(people []candidate, archive bool) []answerItem {
			document, err := d.questionDocument(id)
			if err != nil {
				return nil
			}
			return c.expandRetrievalQuestion(document, people, archive)
		}})
	}
}

func (c *snapshot) expandRetrievalQuestion(question record, people []candidate, archive bool) []answerItem {
	var rows []retrievalQuestionDossier
	if len(people) == 0 || json.Unmarshal(question["positions"], &rows) != nil {
		return nil
	}
	id, title, page := question.str("id"), question.str("title"), answerPageURL(question.str("url"))
	limit := min(answerLimit, len(people))
	items := make([]answerItem, 0, limit)
	for _, person := range people {
		if person.ID == "" {
			continue
		}
		at := slices.IndexFunc(rows, func(row retrievalQuestionDossier) bool { return row.Candidate == person.ID })
		if at < 0 || !rows[at].hasMaterial() {
			continue
		}
		row := rows[at]
		allowArchive := archive || person.WithdrawnOn != ""
		item, found := c.retrievalQuestionPosition(id, person, "reponse", row.Positions, allowArchive)
		if !found && row.Status == "revue" {
			item, found = c.retrievalQuestionReview(id, title, page, person, row.Reviews)
		}
		if !found {
			item, found = c.retrievalQuestionPosition(id, person, "complement", row.Complements, allowArchive)
		}
		if found {
			items = append(items, item)
		}
		if len(items) == limit {
			break
		}
	}
	return items
}

func (c *snapshot) retrievalQuestionPosition(question string, person candidate, role string, raw json.RawMessage, archive bool) (answerItem, bool) {
	items, err := c.answerComparisonPositions(question, person, role, raw)
	if err != nil {
		return answerItem{}, false
	}
	for _, item := range items {
		archived := item.Status == "archive" || person.WithdrawnOn != "" || item.Relation != nil && item.Relation.Status == "version-depassee"
		if item.Version == "" || len(item.Sources) == 0 || archived && !archive {
			continue
		}
		if person.WithdrawnOn != "" {
			item.Status = "archive"
		}
		// Related passages do not establish the terms of a direct position.
		if role == "complement" {
			item.Facts = item.Facts[:0]
		} else if len(item.Facts) != 0 {
			// A curated subset of references cannot give a document-wide figure
			// a more precise citation than the full edition supports.
			m := c.Measures[c.byID[item.ID]]
			version, ok := findAnswerEdition(c.history[m.ID], item.Version)
			if !ok {
				item.Facts = item.Facts[:0]
			} else {
				full := c.measureAnswer(c.versionMeasure(m, version))
				item.Facts = slices.DeleteFunc(item.Facts, func(fact answerFact) bool {
					return answerFactURL(fact, item.Sources) == "" || !slices.Contains(full.Facts, fact)
				})
			}
		}
		return item, true
	}
	return answerItem{}, false
}

func (c *snapshot) retrievalQuestionReview(question, title, page string, person candidate, raw json.RawMessage) (answerItem, bool) {
	var reviews []struct{ ID, Title, URL string }
	// The public question page exposes the scope of the editorial review at
	// this anchor. The API lists the documents but omits the review date and locator.
	if page != site+"/questions/"+question+"/" || json.Unmarshal(raw, &reviews) != nil || len(reviews) != 1 {
		return answerItem{}, false
	}
	review := reviews[0]
	document := c.answerCitation(reference{SourceID: review.ID, Locator: "Document examiné selon le dossier Polradar"})
	if document.ID == "" || document.Document == "" || document.Document != review.Title || document.URL == "" || document.URL != answerDocumentURL(review.URL) {
		return answerItem{}, false
	}
	page += "#revue-" + person.ID
	item := newAnswerItem("revue:"+question+":"+person.ID, "Document examiné · "+title, page)
	item.Person, item.Author, item.Status = person.ID, "Polradar", "revue"
	item.Summary = "Pour " + person.Name + ", la revue du dossier « " + title + " » n’a relevé dans le document indiqué aucune proposition explicite répondant au sujet de ce dossier."
	item.addSource(answerSource{ID: item.ID, Document: title + " · Revue documentaire", URL: page, Passage: "Périmètre et date de la revue pour " + person.Name})
	item.addSource(document)
	return item, true
}
