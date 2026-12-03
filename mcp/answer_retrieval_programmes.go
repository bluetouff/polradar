package main

import (
	"slices"
	"strings"
)

const retrievalProgrammeTextLimit = 1600

type retrievalProgrammeDocument struct {
	candidate string
	shared    bool
	current   bool
}

func (c *snapshot) appendRetrievalProgrammeItems(emit func(retrievalItem)) {
	documents := make(map[string]retrievalProgrammeDocument)
	associate := func(sourceID, candidateID string, current bool) {
		if sourceID == "" {
			return
		}
		link := documents[sourceID]
		if link.candidate == "" {
			link.candidate = candidateID
		} else if link.candidate != candidateID {
			link.shared = true
		}
		link.current = link.current || current
		documents[sourceID] = link
	}

	for _, m := range c.Measures {
		person := c.people[m.Candidate]
		if person.ID == "" || m.ID == "" || strings.TrimSpace(m.DisplayAuthor) == "" {
			continue
		}
		collection := "mesures"
		switch m.Scope {
		case "archive":
			collection = "archives"
		case "campagne", "orientation", "parti":
			if person.WithdrawnOn != "" {
				collection = "archives"
			}
		default:
			continue
		}
		item := c.measureAnswer(m)
		if len(item.Sources) == 0 {
			continue
		}
		if collection == "archives" {
			item.Status = "archive"
		}
		item.Facts = slices.DeleteFunc(item.Facts, func(fact answerFact) bool {
			return answerFactURL(fact, item.Sources) == ""
		})
		text := []string{person.Name, m.Edition, item.Status}
		for _, field := range []*string{m.Beneficiaries, m.Timing, m.Financing} {
			if field != nil {
				text = append(text, *field)
			}
		}
		for _, ref := range m.SourceRefs {
			associate(ref.SourceID, person.ID, collection != "archives")
		}
		for _, fact := range item.Facts {
			text = append(text, fact.Value, fact.Unit, fact.Basis)
		}
		emit(retrievalItem{collection: collection, item: item, text: answerText(strings.Join(text, " "), retrievalProgrammeTextLimit)})
	}

	authors := make(map[string]string, len(c.Candidates))
	for _, person := range c.Candidates {
		name := normalize(person.Name)
		if name == "" || person.ID == "" {
			continue
		}
		if _, present := authors[name]; present {
			authors[name] = ""
		} else {
			authors[name] = person.ID
		}
		result := newDocumentaryAnswer("candidature")
		c.answerCandidateProfile(&result, person, "")
		item := result.Results[0]
		if len(item.Sources) == 0 && (len(item.Biography) == 0 || person.WithdrawnOn != "") {
			continue
		}
		collection := "candidatures"
		if person.WithdrawnOn != "" {
			collection = "archives"
		}
		text := []string{item.Status}
		for _, source := range item.Sources {
			associate(source.ID, person.ID, collection != "archives")
		}
		for _, fact := range item.Biography {
			associate(fact.Source.ID, person.ID, collection != "archives")
			text = append(text, fact.Text, fact.Source.Passage)
		}
		emit(retrievalItem{collection: collection, item: item, text: answerText(strings.Join(text, " "), retrievalProgrammeTextLimit)})
	}

	for _, source := range c.Sources {
		link, present := documents[source.ID]
		signature := c.DocumentAuthors[source.ID]
		author, locator := strings.TrimSpace(signature.Author), strings.TrimSpace(signature.Locator)
		if author == "" || locator == "" {
			author, locator = "", ""
		}
		if !present {
			// Only a unique, documented signatory can link a document that no fiche cites.
			person := c.people[authors[normalize(author)]]
			if person.ID == "" {
				continue
			}
			link = retrievalProgrammeDocument{candidate: person.ID, current: person.WithdrawnOn == ""}
		}
		item := newAnswerItem(source.ID, source.Title, site+"/documents/")
		item.Author = author
		item.addSource(c.answerCitation(reference{SourceID: source.ID, Locator: locator}))
		if len(item.Sources) == 0 {
			continue
		}
		collection := "documents"
		if !link.current {
			collection, item.Status = "archives", "archive"
		}
		if !link.shared {
			item.Person = link.candidate
		}
		if date := item.Sources[0].Publication; dayOK(date) {
			item.Date, item.Kind = date, "publication"
		}
		text := strings.Join([]string{item.Status, c.people[item.Person].Name}, " ")
		emit(retrievalItem{collection: collection, item: item, text: answerText(text, retrievalProgrammeTextLimit)})
	}
}
