package main

import (
	"encoding/json"
	"fmt"
	"maps"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"
)

// Assembly numbers are scoped to a legislature and Senate numbers to a
// session. An unqualified number keeps the Assembly default.
func numberedBallot(row *actRow, chamber, legislature string) string {
	if chamber == "senat" {
		if row.Institution == "senat" && legislature == "" {
			if ref := senateID.FindStringSubmatch(row.ID); ref != nil {
				return ref[2]
			}
		}
		return ""
	}
	if row.Institution != "assemblee" || chamber != "" && chamber != "assemblee" {
		return ""
	}
	ref := ballotPattern.FindStringSubmatch(row.ID)
	if ref == nil {
		ref = editorialBallotID.FindStringSubmatch(row.ID)
	}
	if ref == nil || legislature != "" && ref[1] != legislature {
		return ""
	}
	return ref[2]
}

func isCensureMotion(act *actRow) bool {
	return act.Institution == "assemblee" && answerHas(normalize(act.Titre), "motion de censure")
}

var censureRequestNoise = wordSet("resultats sort obtenues obtenus requis requises seuil")
var motionCount = regexp.MustCompile(`\b(deux|trois|quatre|cinq|six|sept|huit|neuf|dix|[0-9]{1,2}) motions de censure\b`)

func requestedMotionCount(topic string) (string, int) {
	m := motionCount.FindStringSubmatch(topic)
	if m == nil {
		return topic, 0
	}
	n, err := strconv.Atoi(m[1])
	if err != nil {
		n = 2 + slices.Index([]string{"deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix"}, m[1])
	}
	return strings.Replace(topic, m[0], "motions de censure", 1), n
}

func asksDatedCensureResult(text string) bool {
	return answerHas(text, "motion de censure", "motions de censure") &&
		answerHas(text, "voix", "suffrages", "seuil", "majorite", "resultat", "resultats", "sort") &&
		(answerLongDate.MatchString(text) || answerISOWords.MatchString(text) || answerVoteDayMonth.MatchString(text))
}

func asksRollCallTally(text string) bool {
	return answerHas(text, "assemblee", "deputes", "senat", "senateurs", "vote senatorial", "parlement europeen", "scrutin", "du vote", "au vote", "mis aux voix") &&
		answerHas(text, "decompte", "decomptes", "abstentions", "se sont abstenus", "se sont abstenues",
			"combien de voix", "nombre de voix", "voix pour", "voix contre", "voix favorables", "voix defavorables",
			"suffrages favorables", "suffrages defavorables", "se sont prononces contre", "ont soutenu", "ont vote pour", "suffrages exprimes", "votes pour", "votes contre")
}

// A question about the fate of a bill may never use the word "vote".
// Keep campaign proposals and voting intentions out of this route.
func asksLegislativeOutcome(text string) bool {
	chamber := answerHas(text, "assemblee", "deputes", "senat", "senateurs", "parlement")
	bill := answerHas(text, "loi", "texte", "ppl", "commission mixte paritaire", "cmp")
	// An urban renewal programme is itself the subject of legislation.
	context := strings.ReplaceAll(text, "programme national de renouvellement urbain", "renouvellement urbain")
	context = strings.ReplaceAll(context, "programme de renouvellement urbain", "renouvellement urbain")
	if (!chamber && !bill) || answerHas(context, "programme", "programmes", "intention de vote", "intentions de vote") {
		return false
	}
	if chamber && specifiedArticle.MatchString(text) && answerHas(text, "supprime", "retire", "maintenu", "retabli") {
		return true
	}
	return answerHas(text, "adopte", "adoptee", "rejete", "rejetee", "approuve", "approuvee",
		"vote", "votee", "scrutin", "est il passe", "est elle passee", "quel sort", "ont tranche", "a tranche", "a t il tranche", "a t elle tranche", "ont ils tranche",
		"qu ont decide", "qu a decide", "que s est il passe", "ont ils valide", "a t elle valide")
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

var rollCallYear = regexp.MustCompile(`\b(?:en|de l annee) ((?:19|20)[0-9]{2})\b`)

func matchingEditorialBallots(index *actIndex, scope dataArgs, text, dayMonth string) []*actRow {
	if scope.Institution == "" {
		switch {
		case answerHas(text, "senat", "senateurs", "vote senatorial"):
			scope.Institution = "senat"
		case answerHas(text, "assemblee", "deputes"):
			scope.Institution = "assemblee"
		}
	}
	datePrefix := ""
	if scope.Debut == "" {
		if match := documentaryMonth.FindStringSubmatch(text); match != nil {
			datePrefix = fmt.Sprintf("%s-%02d", match[2], slices.Index(answerMonths, match[1])+1)
		} else if match := rollCallYear.FindStringSubmatch(text); match != nil {
			datePrefix = match[1]
		}
	}
	var selected []*actRow
	for i := range index.Actes {
		row := &index.Actes[i]
		if len(row.AnswerSubjects) == 0 || !matchAct(row, scope, nil) ||
			!strings.HasPrefix(row.Date, datePrefix) || !strings.HasSuffix(row.Date, dayMonth) {
			continue
		}
		if slices.ContainsFunc(row.AnswerSubjects, func(alternatives []string) bool {
			return !answerHas(text, alternatives...)
		}) {
			continue
		}
		// An amendment, an article and the entire bill can share a subject.
		// A specified stage must be documented for this particular ballot.
		if !matchesEditorialVoteScope(text, row.text) {
			continue
		}
		selected = append(selected, row)
	}
	return selected
}

var specifiedArticle = regexp.MustCompile(`\barticle (?:[0-9]+(?: bis| ter| quater)?|premier|unique|liminaire)\b`)

func matchesEditorialVoteScope(text, title string) bool {
	if articles := specifiedArticle.FindAllString(text, -1); len(articles) > 0 {
		listed := specifiedArticle.FindAllString(title, -1)
		for _, article := range articles {
			if !slices.Contains(listed, article) {
				return false
			}
		}
	}
	for _, terms := range [][]string{
		{"premiere lecture"}, {"seconde lecture", "deuxieme lecture"}, {"nouvelle lecture"},
		{"lecture definitive"}, {"commission mixte paritaire", "cmp"}, {"motion", "motions"},
		{"amendement", "amendements"}, {"article", "articles"}, {"ensemble du projet", "ensemble de la proposition", "ensemble du texte"},
		{"premiere partie"}, {"deuxieme partie", "seconde partie"}, {"troisieme partie"}, {"motion de rejet"}, {"motion de censure"},
	} {
		if answerHas(text, terms...) && !answerHas(title, terms...) {
			return false
		}
	}
	return amendmentSubjectMatches(text, title)
}

// A roll call can have a different identifier in the nominal register. Read
// the exact title and primary reference from the same dossiers as the totals.
// Never mutate the shared row or substitute the register's permalink for a PDF.
func resolveEditorialBallot(row *actRow, votes []record) (*actRow, answerSource, error) {
	var source answerSource
	resolved := *row
	for _, vote := range votes {
		if vote.str("ballotId") != row.EditorialID {
			continue
		}
		var ref struct{ Title, URL, Locator string }
		title := vote.str("title")
		if vote.str("date") != row.Date || vote.str("chamber") != row.Institution || title == "" || len(title) > 5000 ||
			json.Unmarshal(vote["source"], &ref) != nil || ref.Title == "" || ref.Locator == "" {
			return nil, answerSource{}, invalidCorpus
		}
		u, err := url.Parse(ref.URL)
		if err != nil || u.Scheme != "https" || u.User != nil || !slices.Contains(actHosts, u.Host) {
			return nil, answerSource{}, invalidCorpus
		}
		link := rollSourceURL(ref.URL, ref.Locator)
		if source.ID != "" && (source.URL != link || resolved.Titre != title || resolved.Source != ref.URL) {
			return nil, answerSource{}, invalidCorpus
		}
		resolved.ID, resolved.Titre, resolved.Source = row.EditorialID, title, ref.URL
		if source.ID == "" || ref.Locator < source.Passage || ref.Locator == source.Passage && ref.Title < source.Document {
			source = answerSource{ID: resolved.ID, Document: ref.Title, URL: link, Passage: ref.Locator}
		}
	}
	if source.ID == "" {
		return nil, answerSource{}, invalidCorpus
	}
	return &resolved, source, nil
}

func rollSourceURL(link, locator string) string {
	if page := rollPage.FindStringSubmatch(locator); page != nil && strings.HasSuffix(strings.ToLower(link), ".pdf") {
		return link + "#page=" + page[1]
	}
	return link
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
		link := rollSourceURL(ref.URL, ref.Locator)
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
