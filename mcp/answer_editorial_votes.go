package main

import (
	"encoding/json"
	"fmt"
	"maps"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"
)

func assemblyBallotIdentity(id string) []string {
	if canonical := ballotPattern.FindStringSubmatch(id); canonical != nil {
		return canonical
	}
	return editorialBallotID.FindStringSubmatch(id)
}

func isCensureMotion(act *actRow) bool {
	return act.Institution == "assemblee" && answerHas(normalize(act.Titre), "motion de censure")
}

var censureRequestNoise = wordSet("deux obtenues obtenus requis requises seuil")

func asksDatedCensureResult(text string) bool {
	return answerHas(text, "motion de censure", "motions de censure") &&
		answerHas(text, "voix", "suffrages", "seuil", "majorite", "resultat", "resultats") &&
		(answerLongDate.MatchString(text) || answerISOWords.MatchString(text) || answerVoteDayMonth.MatchString(text))
}

func asksRollCallTally(text string) bool {
	return answerHas(text, "assemblee", "deputes", "senat", "senateurs", "vote senatorial", "parlement europeen", "scrutin", "du vote", "au vote", "mis aux voix") &&
		answerHas(text, "decompte", "decomptes", "abstentions", "se sont abstenus", "se sont abstenues",
			"combien de voix", "nombre de voix", "voix pour", "voix contre", "voix favorables", "voix defavorables",
			"suffrages favorables", "suffrages defavorables", "se sont prononces contre", "ont soutenu", "ont vote pour", "suffrages exprimes", "votes pour", "votes contre")
}

func normalizeRollCallSubjects(subjects [][]string) bool {
	if len(subjects) < 2 || len(subjects) > 4 {
		return false
	}
	for _, alternatives := range subjects {
		if len(alternatives) == 0 || len(alternatives) > 8 {
			return false
		}
		for i, phrase := range alternatives {
			normalized := normalize(phrase)
			if len(normalized) < 2 || utf8.RuneCountInString(phrase) > 80 {
				return false
			}
			alternatives[i] = normalized
		}
	}
	return true
}

func matchingEditorialBallots(index *actIndex, scope dataArgs, text, dayMonth string) []*actRow {
	if scope.Institution == "" {
		switch {
		case answerHas(text, "senat", "senateurs", "vote senatorial"):
			scope.Institution = "senat"
		case answerHas(text, "assemblee", "deputes"):
			scope.Institution = "assemblee"
		}
	}
	month := ""
	if scope.Debut == "" {
		if match := documentaryMonth.FindStringSubmatch(text); match != nil {
			month = fmt.Sprintf("%s-%02d", match[2], slices.Index(answerMonths, match[1])+1)
		}
	}
	var selected []*actRow
	for i := range index.Actes {
		row := &index.Actes[i]
		if len(row.AnswerSubjects) == 0 || !matchAct(row, scope, nil) ||
			!strings.HasPrefix(row.Date, month) || !strings.HasSuffix(row.Date, dayMonth) {
			continue
		}
		// Different readings can concern the same text.
		if answerHas(text, "premiere lecture") && answerHas(row.text, "deuxieme lecture", "seconde lecture") ||
			answerHas(text, "deuxieme lecture", "seconde lecture") && answerHas(row.text, "premiere lecture") {
			continue
		}
		if slices.ContainsFunc(row.AnswerSubjects, func(alternatives []string) bool {
			return !answerHas(text, alternatives...)
		}) {
			continue
		}
		selected = append(selected, row)
	}
	return selected
}

// Editorial and historical roll calls share the parliamentary search index.
// Recent editorial votes carry their official totals in the dossier export.
func (c *snapshot) editorialRollSummary(act *actRow) (answerVoteSummary, error) {
	out := answerVoteSummary{sourceID: act.ID}
	d, err := c.dossiers()
	if err != nil {
		return out, err
	}
	for _, vote := range d.Votes {
		if vote.str("ballotId") != act.ID {
			continue
		}
		var source struct{ URL string }
		var tally map[string]*int
		if vote.str("date") != act.Date || vote.str("chamber") != act.Institution ||
			json.Unmarshal(vote["source"], &source) != nil || source.URL != act.Source ||
			json.Unmarshal(vote["tally"], &tally) != nil || tally == nil {
			return out, invalidCorpus
		}
		var decision string
		switch vote.str("decision") {
		case "adopte":
			decision = "adopté"
		case "rejete":
			decision = "rejeté"
		default:
			return out, invalidCorpus
		}
		counts := map[string]*int{
			"votants": tally["voters"], "exprimes": tally["expressed"], "majorite": tally["majority"],
			"pour": tally["for"], "contre": tally["against"], "abstention": tally["abstained"],
		}
		if out.counts != nil && (out.decision != decision || !maps.EqualFunc(out.counts, counts, equalVoteCount)) {
			return out, invalidCorpus
		}
		out.counts, out.decision = counts, decision
	}
	return out, nil
}

func equalVoteCount(a, b *int) bool {
	return a == nil && b == nil || a != nil && b != nil && *a == *b
}

// Dossiers also contain older roll calls and votes outside the nominal
// register. Require a chamber, a date and a unique title before reading the
// tally. Context can qualify the subject, never replace the ballot title.
var rollPage = regexp.MustCompile(`(?i)^pages? ([1-9][0-9]{0,3})\b`)
var rollVocabulary = strings.NewReplacer(
	" ia ", " intelligence artificielle ", " outre mer ", " ultramarins ",
	" continuite ", " continu ", " repoussait ", " relevement ",
	" depart a la retraite ", " retraite ",
)
var tallyFraming = wordSet("senateurs senat parlement europeen approuve soutenu prononces reuni relatif relative etaient")

func (c *snapshot) dossierTally(result *documentaryAnswer, a dataArgs, topic, dayMonth string, fields []voteAnswerField) (bool, error) {
	if len(fields) == 0 || a.Institution == "" || a.Debut != a.Fin || c.contract.major("dossiers") != dataMajor {
		return false, nil
	}
	month := ""
	if a.Debut == "" && dayMonth == "" {
		matches := documentaryMonth.FindAllStringSubmatch(topic, -1)
		if len(matches) != 1 {
			return false, nil
		}
		month = fmt.Sprintf("%s-%02d", matches[0][2], slices.Index(answerMonths, matches[0][1])+1)
		topic = strings.Replace(topic, matches[0][0], " ", 1)
	}
	terms, whole := datedVoteSubject(rollVocabulary.Replace(" " + topic + " "))
	terms = slices.DeleteFunc(terms, func(word string) bool { return tallyFraming[word] })
	if len(terms) < 2 {
		return false, nil
	}
	d, err := c.dossiers()
	if err != nil {
		return false, err
	}
	var chosen *actRow
	var source answerSource
	for _, vote := range d.Votes {
		date, title := vote.str("date"), vote.str("title")
		if vote.str("chamber") != a.Institution || !dayOK(date) || !strings.HasPrefix(date, a.Debut+month) || !strings.HasSuffix(date, dayMonth) {
			continue
		}
		name := normalize(title)
		if whole && !strings.HasPrefix(name, "l ensemble ") ||
			answerHas(name, "amendement") != answerHas(topic, "amendement") ||
			!amendmentSubjectMatches(topic, name) ||
			answerHas(name, "motion") != answerHas(topic, "motion") {
			continue
		}
		words := indexedTerms(name)
		context := indexedTerms(vote.str("context") + " " + vote.str("theme"))
		hits := 0
		for _, term := range terms {
			if programmePassageTerm(words, term) {
				hits++
			} else if !programmePassageTerm(context, term) || answerHas("article amendement motion lecture", term) || strings.ContainsAny(term, "0123456789") {
				hits = 0
				break
			}
		}
		if hits < 2 {
			continue
		}
		var ref struct{ Title, URL, Locator string }
		id := vote.str("ballotId")
		if id == "" || json.Unmarshal(vote["source"], &ref) != nil || answerDocumentURL(ref.URL) == "" || ref.Locator == "" || ref.Title == "" {
			return false, nil
		}
		if chosen != nil && (chosen.ID != id || chosen.Source != ref.URL || chosen.Titre != title || chosen.Date != date) {
			return false, nil
		}
		chosen = &actRow{ID: id, Titre: title, Institution: a.Institution, Date: date, Source: ref.URL}
		link := ref.URL
		if page := rollPage.FindStringSubmatch(ref.Locator); page != nil && strings.HasSuffix(strings.ToLower(link), ".pdf") {
			link += "#page=" + page[1]
		}
		if source.URL != "" && source.URL != link {
			return false, nil
		}
		if source.ID == "" || source.Passage > ref.Locator || source.Passage == ref.Locator && source.Document > ref.Title {
			source = answerSource{ID: id, Document: ref.Title, URL: link, Passage: ref.Locator}
		}
	}
	if chosen == nil {
		return false, nil
	}
	summary, err := c.editorialRollSummary(chosen)
	if err != nil {
		return false, err
	}
	item := newAnswerItem(chosen.ID, chosen.Titre, site+"/votes/")
	item.Date, item.Kind, item.Status = chosen.Date, "scrutin", "scrutin"
	item.Author = source.Document
	item.addSource(source)
	for _, field := range fields {
		count := summary.counts[field.key]
		if count == nil || *count < 0 {
			return false, nil
		}
		item.Facts = append(item.Facts, answerFact{Label: field.label, Value: strconv.Itoa(*count), Period: chosen.Date, SourceID: chosen.ID})
	}
	result.Results = []answerItem{item}
	result.finish(1, "Le décompte porte sur le scrutin indiqué dans le dossier de vote.")
	return true, nil
}
