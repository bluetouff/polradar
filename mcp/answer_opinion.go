package main

import (
	"cmp"
	"encoding/json"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

var opinionQueryWords = wordSet("attribue barometre base chiffre chiffres citation cite citer combien document enquete etude interroge interrogee interroges institut " +
	"libelle lire methode notice page part perimetre personnes plus population pourcentage precise preciser presenter proportion question rapport repondant repondants resultat resultats " +
	"sondage sondes source tableau voir consulter")

const opinionAudienceLead = `\b(?:parmi|chez|(?:part|proportion|pourcentage|combien) (?:de|des|du|d)) (?:les |l ensemble des |des )?`

var opinionAudience = regexp.MustCompile(opinionAudienceLead + `(femmes|hommes|mineurs|jeunes|seniors|sympathisants(?: [a-z]+)?|electeurs (?:de|du) [a-z]+|actifs|retraites|agents publics|fonctionnaires|usagers|personnes agees dependantes|personnes en perte d autonomie|personnes dependantes|personnes agees)\b`)
var opinionAgeBand = regexp.MustCompile(opinionAudienceLead + `(?:personnes |ages? de |de )*((?:moins de |plus de )?[0-9]{1,3} (?:(?:a|et) [0-9]{1,3} )?ans(?: et (?:plus|moins))?)\b`)

const opinionHypertrucage = "hypertrucage"

var opinionAlteredVideo = regexp.MustCompile(`\b(?:deep ?fakes?|hypertrucages?|videos? truquees?)\b`)
var opinionDeclaredAggregate = regexp.MustCompile(`(?i)\b([0-9]{1,3}(?:[.,][0-9]+)?)[ \x{00a0}\x{202f}]*%[^.!?;]*\bbeaucoup ou assez\b`)

func opinionKeywords(text string) map[string]bool {
	terms := make(map[string]bool)
	text = opinionAlteredVideo.ReplaceAllString(strings.Join(lexicalTokens(text), " "), opinionHypertrucage)
	for _, word := range canonicalWords(strings.Fields(text)) {
		if len(word) > 1 && !lexicon.stop[word] && !lexicon.question[word] && !opinionQueryWords[word] {
			terms[word] = true
		}
	}
	return terms
}

func opinionOverlap(query, target map[string]bool) int {
	count := 0
	for term := range query {
		if target[term] {
			count++
		}
	}
	return count
}

type opinionMatch struct {
	study         *opinionStudy
	table         *opinionTable
	tablePosition int
	score         int
}

func (c *snapshot) answerOpinion(question string) (documentaryAnswer, bool) {
	if c.pollNotices == nil || len(c.pollNotices.studies) == 0 {
		return documentaryAnswer{}, false
	}
	text := normalize(question)
	fields := requestedPollSurveyFields(text)
	if (fields.start || fields.end) && requestedPollNoticeQuery(text).label != "" {
		return documentaryAnswer{}, false
	}
	notice, validNotice := requestedRetrievalPollNotice(text)
	ids := tokenSet(answerID.FindAllString(strings.ToLower(question), -1))
	studies := c.pollNotices.studies
	explicit := slices.ContainsFunc(studies, func(study opinionStudy) bool {
		return notice != "" && study.Number == notice || ids[study.ID]
	})
	if !validNotice || notice != "" && !explicit {
		return documentaryAnswer{}, false
	}
	hasOpinionCue := answerHas(text, "etude", "enquete", "sondage", "barometre", "pourcentage", "proportion", "quelle part", "quel part", "combien de personnes")
	hasInstitute := slices.ContainsFunc(studies, func(study opinionStudy) bool {
		return namedPollField(text, study.Institute)
	})
	// A named pollster can introduce campaign issues without the word
	// “survey”. Distinguish voting priorities from a parliamentary vote.
	if hasInstitute && answerHas(text, "priorites", "themes", "sujets", "enjeux") &&
		answerHas(text, "campagne", "candidats", "vote presidentiel", "priorites de vote", "presidentielle") &&
		!answerHas(text, "deputes", "assemblee", "senat", "senateurs", "parlement", "scrutin", "scrutins", "amendement") &&
		!answerBallot.MatchString(question) {
		hasOpinionCue = true
	}
	if !explicit && (asksPollScenario(text) || (!hasOpinionCue && !answerHas(text, "combien")) ||
		answerHas(text, "intentions de vote", "intention de vote", "premier tour", "second tour", "deuxieme tour", "1er tour", "2e tour")) {
		return documentaryAnswer{}, false
	}
	// A named institute lets a count request reach the table matcher.
	// Explicit ballot questions still use the parliamentary route.
	if !explicit && !hasOpinionCue &&
		(!hasInstitute || answerIntent(text, nil, answerBallot.FindString(question)) == "scrutin") {
		return documentaryAnswer{}, false
	}
	// Identifiers locate an edition, not the subject of its question.
	focus := answerID.ReplaceAllStringFunc(question, func(id string) string {
		if slices.ContainsFunc(studies, func(study opinionStudy) bool { return id == study.ID }) {
			return " "
		}
		return id
	})
	publication, _, validPublication := pollPublicationConstraint(text)
	focus = pollNoticeNumber.ReplaceAllString(normalize(focus), " ")
	focus = answerNoticePage.ReplaceAllString(focus, " ")
	query := opinionKeywords(focus)
	seeksHypertrucage := query[opinionHypertrucage]
	hasTopic := false
	for term := range query {
		if term[0] < '0' || term[0] > '9' {
			hasTopic = true
			break
		}
	}
	dates, validDates := pollDateConstraints(question, pollDateUnqualified)
	if !explicit && !hasInstitute && answerHas(text, pollInstituteNames...) {
		return documentaryAnswer{}, false
	}
	page := 0
	if match := answerNoticePage.FindStringSubmatch(text); match != nil {
		page, _ = strconv.Atoi(match[1])
	}
	var matches []opinionMatch
	for i := range studies {
		study := &studies[i]
		named := namedPollField(text, study.Institute)
		exact := notice != "" && study.Number == notice || ids[study.ID]
		if explicit && !exact || !explicit && hasInstitute && !named {
			continue
		}
		studyTerms := opinionKeywords(study.Title + " " + study.Scope)
		for j := range study.Tables {
			table := &study.Tables[j]
			tableTerms := opinionKeywords(table.Title + " " + table.Question)
			if seeksHypertrucage && !tableTerms[opinionHypertrucage] {
				continue
			}
			relevance := opinionOverlap(query, tableTerms)
			labelMatch := 0
			for _, row := range table.Results {
				labelTerms := opinionKeywords(row.Label)
				for term := range tableTerms {
					delete(labelTerms, term)
				}
				labelMatch = max(labelMatch, opinionOverlap(query, labelTerms))
			}
			minimum := 3
			if named && seeksHypertrucage {
				minimum = 1
			} else if named && relevance >= 2 {
				// A named institute and two words from the question can identify the table
				// even when the answer is paraphrased (e.g. « plus de » for « augmenter »).
				minimum = 2
			}
			if exact && hasTopic && relevance+labelMatch == 0 ||
				!exact && (relevance+min(labelMatch, 2) < minimum || !named && relevance < 2) {
				continue
			}
			score := 4*(relevance+labelMatch) + min(3, opinionOverlap(query, studyTerms))
			if named {
				score += 4
			}
			matches = append(matches, opinionMatch{study: study, table: table, tablePosition: j + 1, score: score})
		}
	}
	if len(matches) == 0 && !explicit && !(hasInstitute && seeksHypertrucage) {
		return documentaryAnswer{}, false
	}
	result := newDocumentaryAnswer("opinion")
	// Once the question identifies an opinion study, generic retrieval must
	// not fill a missing page, date or subgroup with unrelated evidence.
	result.specificScope = true
	if !validPublication || !validDates || len(dates) > 3 || len(answerNoticePage.FindAllString(text, -1)) > 1 {
		result.describe("ambigu", "enquete_a_preciser", "Précisez une seule page et les dates de l’enquête recherchée.")
		return result, true
	}
	var sourced []opinionMatch
	for _, match := range matches {
		study, table := match.study, match.table
		fieldwork, validFieldwork := closedDocumentaryDays(study.FieldworkStart, study.FieldworkEnd)
		if (publication == "" || publication == study.Published) &&
			!slices.ContainsFunc(dates, func(date pollDateConstraint) bool {
				return !date.matchesPeriod(study.Published, fieldwork, validFieldwork)
			}) &&
			(page == 0 || table.Page == page) {
			sourced = append(sourced, match)
		}
	}
	if len(sourced) == 0 {
		result.describe("sans-resultat", "perimetre_enquete_non_documente", "Aucun tableau vérifié ne correspond à la page, aux dates ou à la population demandées.")
		return result, true
	}
	slices.SortFunc(sourced, func(a, b opinionMatch) int {
		return cmp.Or(cmp.Compare(b.score, a.score),
			cmp.Compare(a.study.ID, b.study.ID),
			cmp.Compare(a.table.SourceURL, b.table.SourceURL),
			cmp.Compare(a.table.Title, b.table.Title))
	})
	bestScore := sourced[0].score
	scoped := slices.DeleteFunc(sourced, func(match opinionMatch) bool {
		return bestScore-match.score >= 3 || !opinionBaseMatches(text, match.table.Base)
	})
	if len(scoped) == 0 {
		result.describe("sans-resultat", "population_enquete_non_documentee", "Le tableau retrouvé ne documente pas la population demandée.")
		return result, true
	}
	if len(scoped) > 1 {
		result.describe("ambigu", "tableau_enquete_a_preciser", "Plusieurs tableaux correspondent. Précisez l’enquête ou la question avant de citer un résultat.")
		for _, match := range scoped[:min(len(scoped), answerLimit)] {
			result.Leads = append(result.Leads, answerLink{match.study.Institute + " · " + match.table.Title, match.study.URL})
		}
		return result, true
	}
	best := scoped[0]
	item, truncated := opinionAnswerItem(best, query)
	result.Results = append(result.Results, item)
	result.Coverage.Scope = best.table.Base
	result.finish(1, "Les chiffres reprennent les réponses à la question affichée, sur la base de ce tableau.")
	if truncated {
		result.describe("partiel", "tableau_borne", "Les réponses les plus proches de la demande sont affichées. Le tableau source donne le détail complet.")
	}
	return result, true
}

func opinionBaseMatches(question, base string) bool {
	normalized := normalize(base)
	for _, target := range [][]string{opinionAudience.FindStringSubmatch(question), opinionAgeBand.FindStringSubmatch(question)} {
		if len(target) > 1 && !answerHas(normalized, target[1]) {
			return false
		}
	}
	if answerHas(question, "tous les francais", "ensemble des francais", "tous les adultes", "ensemble des adultes") {
		return !answerHas(normalized, "parmi", "uniquement", "inscrits", "sous echantillon", "qui", "ayant", "suivent l actualite")
	}
	return true
}

// Only surface the positive total if the published note declares it and
// the two identically labelled rows verify its value.
func opinionAggregate(table *opinionTable) (opinionResult, bool) {
	matches := opinionDeclaredAggregate.FindAllStringSubmatch(table.Note, 2)
	if len(matches) != 1 {
		return opinionResult{}, false
	}
	value := strings.ReplaceAll(matches[0][1], ",", ".")
	total, err := strconv.ParseFloat(value, 64)
	if err != nil || total > 100 {
		return opinionResult{}, false
	}
	parts := make(map[string]float64, 2)
	for _, row := range table.Results {
		label := normalize(row.Label)
		if label != "beaucoup" && label != "assez" {
			continue
		}
		part, err := row.Percentage.Float64()
		if _, duplicate := parts[label]; duplicate || err != nil || part < 0 || part > 100 {
			return opinionResult{}, false
		}
		parts[label] = part
	}
	if len(parts) != 2 || math.Abs(total-parts["beaucoup"]-parts["assez"]) > 1e-8 {
		return opinionResult{}, false
	}
	return opinionResult{Label: "Beaucoup ou assez", Percentage: json.Number(value)}, true
}

func opinionAnswerItem(match opinionMatch, query map[string]bool) (answerItem, bool) {
	study, table := match.study, match.table
	item := newAnswerItem("enquete-"+study.ID+"-"+strconv.Itoa(match.tablePosition), table.Title, study.URL)
	item.Summary = table.Question
	item.Content = strings.TrimSpace(study.Population + " " + study.Method + " " + study.Scope)
	item.Author = study.Institute + " pour " + study.Commissioner
	if study.Published != "" {
		item.Date, item.Kind = study.Published, "publication"
	}
	ref := "Page " + strconv.Itoa(table.Page)
	item.Sources = append(item.Sources, answerSource{
		ID: table.SourceID, Document: study.Title, URL: table.SourceURL, Passage: ref,
	})
	if table.QuestionURL != "" && table.QuestionURL != table.SourceURL {
		item.Sources = append(item.Sources, answerSource{
			ID: table.SourceID + "-question", Document: study.Title, URL: table.QuestionURL, Passage: "Question et base",
		})
	}
	if table.MethodURL != "" && table.MethodURL != table.SourceURL && table.MethodURL != table.QuestionURL {
		item.Sources = append(item.Sources, answerSource{
			ID: table.SourceID + "-methode", Document: study.Title, URL: table.MethodURL, Passage: "Méthode",
		})
	}
	condition := strings.TrimSpace(table.Question + " " + table.Note)
	rows := table.Results
	aggregate, hasAggregate := opinionAggregate(table)
	remaining := answerFactLimit
	// A question about one component still gets the original rows.
	if hasAggregate && query["beaucoup"] == query["assez"] {
		remaining--
	} else {
		hasAggregate = false
	}
	truncated := len(rows) > remaining
	if truncated {
		rows = slices.Clone(rows)
		slices.SortStableFunc(rows, func(a, b opinionResult) int {
			return cmp.Compare(opinionOverlap(query, opinionKeywords(b.Label)), opinionOverlap(query, opinionKeywords(a.Label)))
		})
		rows = rows[:remaining]
	}
	if hasAggregate {
		rows = append([]opinionResult{aggregate}, rows...)
	}
	period := study.FieldworkStart + " – " + study.FieldworkEnd
	for _, row := range rows {
		value := row.Percentage.String()
		item.Facts = append(item.Facts, answerFact{
			Label: row.Label, Value: value, Unit: "%", ValeurCitable: strings.ReplaceAll(value, ".", ",") + "\u00a0%",
			Basis: table.Base, Condition: condition, Period: period,
			SourceID: table.SourceID, URLSource: table.SourceURL, SourcePassage: ref,
		})
	}
	return item, truncated
}
