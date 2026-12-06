package main

import (
	"encoding/json"
	"slices"
	"strings"
	"time"
)

var chronologyQueryWords = wordSet(`
	radar chronos chronologie frise campagne repere reperes situe situer date dates datation
	publication publications publie publiee publiees publier publiait paru parue parait
	mise jour annonce annonces annoncee annoncees annonceur invitation communique document source sources
	meeting meetings reunion reunions publique publiques evenement evenements rencontre conference
	jour jours heure heures prevu prevue attendu attendue programme programmee programmation
	quel quelle quels quelles quand situee difference distingue distinguer detail details indique indiquer
	verifie verifiee donne donnees renseigne touche concernant relatif relate mentionne
	elle elles il ils est etait ete ont a eu lieu tenu tenue vraiment effectivement reellement deroule deroulee
	avant apres pendant meme precis precise precisement information prochaine prochain`)

func chronologyQueryTerms(text string, people []candidate) []string {
	ignored := tokenSet(answerMonths)
	for _, person := range people {
		for _, word := range lexicalTokens(person.Name) {
			ignored[word] = true
		}
	}
	return slices.DeleteFunc(retrievalTerms(text), func(word string) bool {
		return len(word) < 3 || word[0] >= '0' && word[0] <= '9' || ignored[word] || chronologyQueryWords[word]
	})
}

func radarChronologyEntry(source record) answerSource {
	return answerSource{
		ID: source.str("id"), Document: source.str("title"), URL: answerDocumentURL(source.str("url")),
		Passage: "Datation dans le document original", Publication: source.str("published"),
	}
}

func radarChronologyItem(row record) answerItem {
	item := newAnswerItem(row.str("id"), row.str("title"), site+"/radar/#evenement-"+row.str("id"))
	item.Date, item.Kind, item.Status = row.str("date"), row.str("dateKind"), row.str("status")
	for _, source := range radarRows(row, "sources") {
		ref := radarChronologyEntry(source)
		if ref.ID != "" && ref.Document != "" && ref.URL != "" {
			item.addSource(ref)
		}
	}
	if len(item.Sources) == 0 {
		return item
	}
	eventLabel := "Date annoncée de l’événement"
	if item.Kind == "evenement" && item.Status == "tenu" {
		eventLabel = "Date de l’événement tenu"
	} else if item.Kind == "evenement" && item.Status == "documente" {
		eventLabel = "Date documentée de l’événement"
	}
	for _, field := range []struct{ key, label string }{
		{"publicationDate", "Date de publication du document"},
		{"eventDate", eventLabel},
		{"updatedDate", "Date de mise à jour"},
	} {
		date := row.str(field.key)
		if !dayOK(date) {
			continue
		}
		ref := item.Sources[0]
		if field.key == "publicationDate" {
			for _, source := range item.Sources {
				if source.Publication == date {
					ref = source
					break
				}
			}
		}
		item.Facts = append(item.Facts, answerFact{Label: field.label, Value: date, SourceID: ref.ID})
	}
	return item
}

func radarChronologyDateMatch(row record, days []string, announcements [][]string, key string) bool {
	for _, date := range days {
		if key != "" {
			if date != row.str(key) {
				return false
			}
			continue
		}
		if date != row.str("publicationDate") && date != row.str("eventDate") && date != row.str("updatedDate") {
			return false
		}
	}
	return agendaEditionDatesMatch("", row.str("eventDate"), row.str("publicationDate"), nil, announcements)
}

func answerRadarChronology(a *documentaryAnswer, dataset record, question, text string, people []candidate) bool {
	days := answerDates(question)
	validDates := validAnswerDates(question)
	for _, raw := range radarDaySlash.FindAllString(question, -1) {
		day, err := time.Parse("2/1/2006", raw)
		if err != nil || day.Year() == 0 {
			validDates = false
			continue
		}
		days = append(days, day.Format(time.DateOnly))
	}
	announcements := agendaAnnouncementDate.FindAllStringSubmatch(text, -1)
	terms := chronologyQueryTerms(text, people)
	exactIDs := answerID.FindAllString(strings.ToLower(question), -1)
	identifiesDate := !validDates || len(days) > 0 || len(announcements) > 0 || answerAsOfDate.MatchString(text)
	if len(people) == 0 && len(terms) == 0 && len(exactIDs) == 0 && !identifiesDate {
		return false
	}
	a.Title = "Dates et sources de Chronos"
	a.Coverage.Scope = "Repères de campagne et leurs documents dans la frise du Radar"
	a.Links[0].Label = "Ouvrir Chronos et ses sources"
	if !validDates || len(days) == 0 && len(announcements) == 0 && identifiesDate {
		a.describe("ambigu", "date_a_preciser", "Indiquez le jour, le mois et l’année du document ou de l’événement recherché.")
		return true
	}
	mentionsEvent := answerHas(text, "reunion", "meeting", "evenement", "conference", "rencontre")
	asksPublication := answerHas(text, "publication", "publie", "publiee", "publiees", "paru", "parue")
	asksEventDate := mentionsEvent && !asksPublication
	scope := ""
	if len(days) == 1 {
		switch {
		case answerHas(text, "mise a jour"):
			scope = "updatedDate"
		case asksPublication && !mentionsEvent:
			scope = "publicationDate"
		case asksEventDate && !answerHas(text, "annonce", "invitation", "communique"):
			scope = "eventDate"
		}
	}
	var matching []answerItem
	var hasEventDate, hasPublicationDate bool
	for _, row := range radarRows(dataset, "events") {
		if !radarChronologyDateMatch(row, days, announcements, scope) {
			continue
		}
		var candidates []string
		_ = json.Unmarshal(row["candidates"], &candidates)
		if slices.ContainsFunc(people, func(person candidate) bool { return !slices.Contains(candidates, person.ID) }) {
			continue
		}
		if !slices.Contains(exactIDs, row.str("id")) {
			indexed := indexedTerms(row.str("title"))
			if slices.ContainsFunc(terms, func(word string) bool { return !indexed[word] }) {
				continue
			}
		}
		if item := radarChronologyItem(row); len(item.Sources) > 0 && len(item.Facts) > 0 {
			matching = append(matching, item)
			hasEventDate = hasEventDate || dayOK(row.str("eventDate"))
			hasPublicationDate = hasPublicationDate || dayOK(row.str("publicationDate"))
		}
	}
	if len(matching) == 0 {
		a.describe("partiel", "repere_chronos_non_etabli", "Chronos donne les repères sourcés de la période. Le document ou l’événement demandé reste à identifier dans ce périmètre.")
		return true
	}
	a.Results = matching[:min(answerLimit, len(matching))]
	a.finish(len(matching), "Les dates du document et de l’événement sont restituées selon la nature du repère et les sources citées.")
	asksOccurrence := answerHas(text, "a eu lieu", "a bien eu lieu", "a t il eu lieu", "a t elle eu lieu",
		"s est tenu", "s est tenue", "s est il tenu", "s est elle tenue", "s est deroule", "s est deroulee")
	asksDate := answerHas(text, "date", "dates", "quand", "quel jour")
	switch {
	case asksOccurrence && !slices.ContainsFunc(matching, func(item answerItem) bool { return item.Status == "tenu" }):
		a.describe("partiel", "tenue_non_etablie", "Les sources citées documentent les dates disponibles. La tenue de l’événement reste à établir.")
	case asksDate && asksPublication && !hasPublicationDate:
		a.describe("partiel", "date_publication_non_etablie", "Le repère a été retrouvé. La date de publication du document reste inconnue.")
	case asksDate && asksEventDate && !hasEventDate:
		a.describe("partiel", "date_evenement_non_etablie", "Le document a été retrouvé. La date de l’événement reste inconnue.")
	}
	return true
}
