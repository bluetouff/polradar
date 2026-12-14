package main

import (
	"encoding/json"
	"slices"
)

var briefQuestionWords = wordSet("breve breves evenement evenements rendez dates deux separement celle celles " +
	"parution parue paru parues publication publiee publies documentaire " +
	"originale prevu prevue annonce annoncee annoncees initiale initial origine " +
	"polradar reuni reunion reunions publique publiques meeting meetings rencontre rencontres " +
	"lieu exactement jour ete eu tenue tenu tient aura annoncait donnez porte portant")

func briefMeeting(text string) bool {
	return answerHas(text, "meeting", "meetings", "reunion publique", "reunions publiques", "rencontre litteraire")
}

func asksBrief(text string) bool {
	return answerHas(text, "breve", "breves") ||
		answerHas(text, "presentation", "reunion") && (agendaAsksTime(text) || answerHas(text, "quel lieu", "ou aura lieu")) ||
		(briefMeeting(text) || answerHas(text, "rendez vous")) &&
			(answerHas(text, "date", "quand", "quel jour") || agendaAsksTime(text))
}

func (c *snapshot) answerBriefs(result *documentaryAnswer, question, topic string, people []candidate) error {
	if c.contract.major("breves") != dataMajor {
		result.describe("hors-perimetre", "breves_indisponibles", "Cette édition du corpus ne fournit pas le relevé des brèves.")
		return nil
	}
	text := normalize(question)
	dates := answerDates(question)
	if len(dates) > 0 && answerHas(text, "avant le", "apres le", "jusqu au", "entre le", "a compter du", "au plus tard le") {
		result.describe("ambigu", "periode_a_preciser", "Indiquez une date précise, un lieu ou le titre de la brève. Cette recherche filtre les dates par jour exact.")
		return nil
	}
	rows, err := c.answerRecords("breves")
	if err != nil {
		return err
	}
	terms := slices.DeleteFunc(answerTerms(withoutAnswerDates(question, topic)), func(term string) bool {
		return briefQuestionWords[term]
	})
	// A date is a filter against the export. The text of a question never supplies a fact.
	var exact, matches []record
	for _, row := range rows {
		id, title := row.str("id"), row.str("title")
		if id == "" || title == "" || !briefDatesMatch(row, dates) {
			continue
		}
		if answerHas(text, normalize(id), normalize(title)) {
			exact = append(exact, row)
			continue
		}
		if briefMeeting(text) && row.str("category") != "meeting" ||
			len(terms) == 0 && len(people) == 0 && len(dates) == 0 {
			continue
		}
		keys := indexedTerms(title + " " + row.str("description"))
		if slices.ContainsFunc(terms, func(term string) bool { return !keys[term] }) {
			continue
		}
		var candidates []string
		if json.Unmarshal(row["candidats"], &candidates) != nil {
			return invalidCorpus
		}
		if slices.ContainsFunc(people, func(person candidate) bool { return !slices.Contains(candidates, person.ID) }) {
			continue
		}
		matches = append(matches, row)
	}
	// An explicit edition or exact title can resolve a set of broader matches.
	if len(exact) > 0 {
		matches = exact
	}
	if len(matches) != 1 {
		total := len(matches)
		result.Coverage.Total = &total
		if len(terms) == 0 && len(people) == 0 && len(dates) == 0 || total > 1 {
			result.describe("ambigu", "breve_a_preciser", "Précisez le lieu, une personne, la date ou le titre de la brève.")
			for _, row := range matches[:min(total, answerLimit)] {
				if href := briefPage(row); href != "" {
					result.Links = append(result.Links, answerLink{row.str("title"), href})
				}
			}
		} else {
			result.finish(0, "")
		}
		return nil
	}
	return c.answerBriefItem(result, matches[0], text)
}

func briefPage(row record) string {
	id := row.str("id")
	href := answerPageURL(row.str("page"))
	if documentaryNodeID.MatchString(id) && href == site+"/breves/"+id+"/" {
		return href
	}
	return ""
}

func briefDatesMatch(row record, dates []string) bool {
	typed := row.str("typeDateDocumentaire") != ""
	return !slices.ContainsFunc(dates, func(day string) bool {
		return day != row.str("date") && (!typed || day != row.str("evenement") && day != row.str("dateDocumentaire"))
	})
}

func (c *snapshot) answerBriefItem(result *documentaryAnswer, row record, question string) error {
	href := briefPage(row)
	if href == "" {
		return invalidCorpus
	}
	item := newAnswerItem(row.str("id"), row.str("title"), href)
	item.Summary = answerText(row.str("description"), 720)
	var refs []struct{ ID string }
	if json.Unmarshal(row["sources"], &refs) != nil {
		return invalidCorpus
	}
	if dayOK(row.str("date")) {
		item.Date, item.Kind = row.str("date"), "publication"
	}
	wantDocument := answerHas(question, "date documentaire", "date de la source", "date de l annonce", "publication originale", "publication de la source")
	wantPublication := answerHas(question, "publication sur polradar", "publiee sur polradar", "publie sur polradar", "date de la breve", "deux dates") ||
		!wantDocument && answerHas(question, "publication", "publiee", "publie", "parue", "parution")
	wantEvent := answerHas(question, "date de l evenement", "deux dates", "date du rendez vous") ||
		!wantPublication && !wantDocument && answerHas(question, "date", "dates", "quand", "quel jour")
	sourceLimit := answerSourceLimit
	if wantPublication && item.Date != "" {
		sourceLimit--
	}
	for _, ref := range refs {
		item.addSource(c.answerCitation(reference{SourceID: ref.ID}))
		if len(item.Sources) == sourceLimit {
			break
		}
	}
	requested := 0
	if wantEvent {
		requested++
		if day := row.str("evenement"); row.str("typeDateDocumentaire") != "" && dayOK(day) && len(refs) == 1 && len(item.Sources) == 1 {
			item.Facts = append(item.Facts, answerFact{Label: "Date de l’événement", Value: day, SourceID: item.Sources[0].ID})
		}
	}
	if wantDocument {
		requested++
		if day := row.str("dateDocumentaire"); row.str("typeDateDocumentaire") == "publication" && dayOK(day) {
			var matching []answerSource
			for _, source := range item.Sources {
				if source.Publication == day {
					matching = append(matching, source)
				}
			}
			if len(matching) == 1 {
				item.Facts = append(item.Facts, answerFact{Label: "Date de publication de la source", Value: day, SourceID: matching[0].ID})
			}
		}
	}
	if wantPublication {
		requested++
		if item.Date != "" {
			ref := answerSource{ID: "polradar-breve:" + item.ID, Document: item.Title, URL: href, Passage: "Date affichée sous le titre", Publication: item.Date}
			item.addSource(ref)
			item.Facts = append(item.Facts, answerFact{Label: "Date de publication sur Polradar", Value: item.Date, SourceID: ref.ID})
		}
	}
	result.Title, result.Coverage.URL = item.Title, href
	result.Links = []answerLink{{"Lire la brève et ses sources", href}}
	result.Results = append(result.Results, item)
	result.finish(1, "La brève distingue la date de publication sur Polradar et les dates indiquées par ses sources.")
	if len(item.Facts) < requested {
		result.describe("partiel", "date_non_etablie", "La brève est identifiée. Une date demandée manque dans cette édition ou ne peut pas être rattachée à une source unique.")
	}
	return nil
}
