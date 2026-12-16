package main

import (
	"encoding/json"
	"fmt"
	"net/url"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
)

const ballotNumber = `([1-9][0-9]{0,5})\b`
const ballotNumberPrefix = `(?:n |n[oºᵒ]s? |numeros? )?`

var answerBallotNumber = regexp.MustCompile(`\bscrutins? (?:publics? )?` + ballotNumberPrefix + ballotNumber +
	`(?: (et|ou|puis) (?:(?:au|aux|le|du) )?(?:scrutin (?:public )?)?` + ballotNumberPrefix + ballotNumber + `)?`)
var editorialBallotID = regexp.MustCompile(`^an(15|16|17)-` + ballotNumber + `$`)
var senateMention = regexp.MustCompile(`\bsenat(?:eurs)?\b`)
var answerVoteDayMonth = regexp.MustCompile(`\b(?:du|le) ([0-9]{1,2})(?:er)? (janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)\b`)
var answerVoteLegislature = regexp.MustCompile(`\b([1-9][0-9]?)\s*(?:e|eme)? legislature\b`)
var answerSenateBudgetArticle = regexp.MustCompile(`\b(?:sur|de) l article ([1-9][0-9]{0,2}(?: bis| ter| quater)?) (?:du|de la) (?:budget rectificatif|(?:projet de )?loi de financement rectificative) de la securite sociale\b`)
var answerEuropeanAmendment = regexp.MustCompile(`\b(?:amendement|amendements|am) (?:n |numero )?([1-9][0-9]{0,5})\b`)
var amendmentAnswerNoise = wordSet("chiffre chiffres deux donne donnes donnez nombre nombres nominal nominaux rapport registre total")
var numberedVoteNoise = wordSet("aussi cherche deputes eleve eu fallait favorables lors minimum necessaire necessaires obtenu obtenues obtenus public publics requise requis requises reunir reunie reunies reunis relatif relative resultat resultats seuil se soutenu texte total y")
var numberedVoteTopic = strings.NewReplacer(
	" budget ", " finances ",
	" aesh ", " accompagnants eleves handicap ",
	" cmp ", " commission mixte paritaire ",
	" reponse judiciaire ", " judiciaire ",
)
var numberedVoteFields = strings.NewReplacer(
	"majorite absolue des suffrages exprimes", "majorite absolue",
	"total des voix pour et contre", "suffrages exprimes",
	"total des votes pour et contre", "suffrages exprimes",
)

func validAnswerDates(question string) bool {
	for _, date := range answerISODate.FindAllString(question, -1) {
		if !dayOK(date) {
			return false
		}
	}
	for _, match := range answerLongDate.FindAllStringSubmatch(normalize(question), -1) {
		month := slices.Index(answerMonths, match[2]) + 1
		day, _ := strconv.Atoi(match[1])
		if month > 0 && !dayOK(fmt.Sprintf("%s-%02d-%02d", match[3], month, day)) {
			return false
		}
	}
	return true
}

type answerVote struct {
	Candidat   string
	Vote       string
	Delegation *bool
}

func (c *snapshot) answerScrutinies(result *documentaryAnswer, question, topic string, people []candidate, ballot string) error {
	a := dataArgs{Nature: "vote", Collection: "parlement"}
	asksDelegation := answerHas(topic, "delegation", "par delegation")
	asksNominal := answerHas(topic, "vote nominatif", "votes nominatifs", "vote personnel")
	if asksDelegation && len(people) == 0 {
		result.describe("ambigu", "personne_a_preciser", "Indiquez le nom de la personne dont vous cherchez la délégation de vote.")
		return nil
	}
	dates := answerDates(question)
	if len(dates) > 2 {
		result.describe("ambigu", "periode_a_preciser", "Indiquez une seule séance ou une période avec ses deux dates.")
		return nil
	}
	if len(dates) > 0 {
		a.Debut, a.Fin = dates[0], dates[len(dates)-1]
	}
	switch {
	case answerHas(topic, "parlement europeen"):
		a.Institution = "parlement-europeen"
		topic = strings.ReplaceAll(topic, "parlement europeen", " ")
	case answerHas(topic, "assemblee nationale", "assemblee"):
		a.Institution = "assemblee"
		topic = strings.ReplaceAll(topic, "assemblee nationale", " ")
	case answerHas(topic, "senat", "senateurs"):
		a.Institution = "senat"
		topic = senateMention.ReplaceAllString(topic, " ")
	case euroID.MatchString(ballot):
		a.Institution = "parlement-europeen"
	}
	topic = withoutAnswerDates(question, topic)
	num, secondNum, legislature, dayMonth := "", "", "", ""
	if matches := answerBallotNumber.FindAllStringSubmatch(topic, -1); len(matches) > 0 {
		num, secondNum = matches[0][1], matches[0][3]
		if secondNum == num {
			secondNum = ""
		}
		ambiguous := matches[0][2] == "ou" && secondNum != ""
		for _, match := range matches[1:] {
			ambiguous = ambiguous || match[1] != num || match[3] != "" && match[3] != num
		}
		if ambiguous {
			result.describe("ambigu", "scrutin_a_preciser", "Indiquez le numéro du scrutin à examiner.")
			return nil
		}
		topic = answerBallotNumber.ReplaceAllString(topic, " ")
		if matches := answerVoteLegislature.FindAllStringSubmatch(topic, -1); len(matches) > 0 {
			legislature = matches[0][1]
			for _, match := range matches[1:] {
				if match[1] != matches[0][1] {
					result.describe("ambigu", "legislature_a_preciser", "Indiquez la législature du scrutin demandé.")
					return nil
				}
			}
			topic = answerVoteLegislature.ReplaceAllString(topic, " ")
		}
	}
	questionText := normalize(question)
	bySubject := num == "" && ballot == "" && len(people) == 0 && !asksNominal && !asksDelegation
	editorialTally := bySubject && asksRollCallTally(questionText)
	if num != "" || bySubject || asksDatedVoteTotals(questionText) || asksDatedCensureResult(questionText) || len(people) > 0 {
		if !validAnswerDates(question) {
			result.describe("ambigu", "date_scrutin_invalide", "Indiquez une date valide pour le scrutin demandé.")
			return nil
		}
		if matches := answerVoteDayMonth.FindAllStringSubmatch(topic, -1); len(matches) > 0 {
			for _, match := range matches {
				day, _ := strconv.Atoi(match[1])
				part := fmt.Sprintf("-%02d-%02d", slices.Index(answerMonths, match[2])+1, day)
				if !dayOK("2000" + part) {
					result.describe("ambigu", "date_scrutin_invalide", "Indiquez une date valide pour le scrutin demandé.")
					return nil
				}
				if dayMonth != "" && part != dayMonth {
					result.describe("ambigu", "periode_a_preciser", "Indiquez la date complète du scrutin demandé.")
					return nil
				}
				dayMonth = part
			}
			topic = answerVoteDayMonth.ReplaceAllString(topic, " ")
		}
	}
	amendment := ""
	if a.Institution == "parlement-europeen" {
		matches := answerEuropeanAmendment.FindAllStringSubmatch(topic, 2)
		if len(matches) > 1 {
			result.describe("ambigu", "scrutin_a_preciser", "Indiquez l’amendement dont vous voulez le résultat.")
			return nil
		}
		if len(matches) == 1 {
			if len(dates) != 1 && ballot == "" {
				result.describe("ambigu", "periode_a_preciser", "Indiquez la date du vote sur cet amendement.")
				return nil
			}
			amendment = matches[0][1]
			topic = answerEuropeanAmendment.ReplaceAllString(topic, " ")
		}
	}
	articleTitle := ""
	if a.Institution == "senat" && len(dates) == 1 && ballot == "" && num == "" &&
		!answerHas(topic, "motion", "amendement", "amendements", "alinea", "suppression", "rejet") {
		if match := answerSenateBudgetArticle.FindStringSubmatch(topic); match != nil {
			articleTitle = "sur l article " + match[1] + " du projet de loi de financement rectificative de la securite sociale "
		}
	}
	// Use the official summary for aggregate questions even when no person is named.
	var totals []voteAnswerField
	wantsDecision, wantsNumberedResult := false, false
	if len(people) == 0 {
		query := topic
		if num != "" {
			// These expressions name an aggregate, rather than the subject of the vote.
			query = numberedVoteFields.Replace(query)
			wantsNumberedResult = answerHas(query, "quel resultat", "quel est le resultat")
		}
		for _, field := range voteAnswerFields {
			if answerHas(query, field.terms...) {
				totals = append(totals, field)
			}
		}
		wantsDecision = answerHas(query, "adopte", "adoptee", "rejete", "rejetee", "issue du vote", "issue du scrutin", "a t elle passe le vote", "a t il passe le vote") ||
			wantsNumberedResult
	}
	if num != "" {
		topic = strings.Join(strings.Fields(numberedVoteTopic.Replace(" "+topic+" ")), " ")
	}
	terms := []string{}
	for _, term := range answerTerms(topic) {
		if (amendment == "" || !amendmentAnswerNoise[term]) &&
			(num == "" || !numberedVoteNoise[term]) &&
			!answerHas("scrutin scrutins objet issue adopte adoptee adoption rejete rejetee position positionne seance enregistre nominatifs nominatif assemblee contre abstention abstentions abstenu abstenus abstenues releve indique delegation nombre votants exprimes suffrages voix majorite absolue favorables defavorables ete", term) {
			terms = append(terms, term)
		}
	}
	if ballot == "" && num == "" && len(terms) == 0 && a.Debut == "" && len(people) == 0 {
		result.describe("ambigu", "scrutin_a_preciser", "Indiquez une référence, une date, une candidature ou l’objet du scrutin.")
		return nil
	}
	if err := c.contract.check("parlement"); err != nil {
		return err
	}
	index, err := c.actIndex()
	if err != nil {
		return err
	}
	datedCensure := asksDatedCensureResult(questionText) && (a.Institution == "" || a.Institution == "assemblee")
	pluralMotions := datedCensure && num == "" && ballot == "" && len(dates) == 1 && answerHas(topic, "motions de censure")
	motionTotal := 0
	if pluralMotions {
		topic, motionTotal = requestedMotionCount(topic)
	}
	var editorialMatches []*actRow
	if bySubject && !(datedCensure && answerHas(questionText, "motions de censure")) {
		editorialMatches = matchingEditorialBallots(index, a, questionText, dayMonth)
	}
	if len(editorialMatches) > 1 {
		result.describe("ambigu", "scrutin_a_preciser", "Plusieurs scrutins correspondent. Précisez la date, la lecture ou la disposition mise aux voix.")
		for _, row := range editorialMatches[:min(len(editorialMatches), answerLimit)] {
			result.Links = append(result.Links, answerLink{row.Titre, row.Source})
		}
		return nil
	}
	if len(editorialMatches) == 0 && editorialTally && !datedCensure && !wantsDecision && amendment == "" && len(dates) <= 1 {
		if found, err := c.dossierTally(result, a, topic, dayMonth, totals); found || err != nil {
			return err
		}
	}
	if len(editorialMatches) == 0 && actCoverage(index, a) == "periode-hors-registre" {
		result.Coverage.URL = parliamentaryArchivePage
		result.Links = []answerLink{{"Index des périodes couvertes par le registre", parliamentaryArchiveIndex}}
		result.describe("hors-perimetre", "periode_hors_registre", "Date hors couverture du registre pour cette institution.")
		result.citeAbsence("registre", "Date hors couverture", parliamentaryArchiveIndex)
		return nil
	}
	if len(people) == 1 && ballot == "" && num == "" {
		if index.Candidats[people[0].ID] == "" {
			result.describe("hors-perimetre", "personne_hors_registre", "Le dossier demandé ne figure pas dans les suivis nominatifs du registre.")
			return nil
		}
		a.Candidat = people[0].ID
	}
	if articleTitle != "" || ballot != "" && num == "" {
		terms = nil
	}
	// Keep a month as a time constraint rather than requiring its name in the ballot title.
	voteMonth := ""
	if editorialTally && len(editorialMatches) == 0 && a.Institution == "assemblee" && len(dates) == 0 && dayMonth == "" && len(totals) > 0 {
		if months := documentaryMonth.FindAllStringSubmatch(topic, 2); len(months) == 1 {
			voteMonth = fmt.Sprintf("%s-%02d", months[0][2], slices.Index(answerMonths, months[0][1])+1)
			topic = strings.Replace(topic, months[0][0], " ", 1)
		}
	}
	datedTotals := num == "" && ballot == "" && (len(dates) == 1 || dayMonth != "" || voteMonth != "") &&
		(len(totals) > 0 || wantsDecision || datedCensure) && (a.Institution == "" || a.Institution == "assemblee")
	var subject []string
	var wholeBill bool
	datedNominal := false
	if datedTotals {
		subject, wholeBill = datedVoteSubject(topic)
		if datedCensure {
			subject = slices.DeleteFunc(subject, func(word string) bool { return censureRequestNoise[word] })
		}
		terms = nil
	} else if num == "" && ballot == "" && len(dates) == 1 && len(people) > 0 && articleTitle == "" && amendment == "" &&
		(a.Institution == "" || a.Institution == "assemblee") {
		subject, wholeBill = datedNominalSubject(topic)
		datedNominal = len(subject) >= 2
		if datedNominal {
			terms = nil
		}
	}
	total := 0
	selected := make([]*actRow, 0, answerLimit)
	rows := index.Actes
	if len(editorialMatches) == 1 {
		selected, total, rows = editorialMatches, 1, nil
	}
	var otherSubjects []*actRow
	var firstMatches, secondMatches int
	for i := range rows {
		r := &rows[i]
		if ballot != "" && r.ID != ballot || dayMonth != "" && !strings.HasSuffix(r.Date, dayMonth) || voteMonth != "" && !strings.HasPrefix(r.Date, voteMonth+"-") {
			continue
		}
		var number string
		if num != "" {
			number = numberedBallot(r, a.Institution, legislature)
			if number == "" || number != num && number != secondNum {
				continue
			}
		}
		if !matchAct(r, a, terms) {
			if num != "" && secondNum == "" && len(terms) > 0 && len(people) == 0 && len(otherSubjects) < 2 && matchAct(r, a, nil) {
				otherSubjects = append(otherSubjects, r)
			}
			continue
		}
		if datedCensure && !isCensureMotion(r) {
			continue
		}
		if (datedTotals || datedNominal) && !amendmentSubjectMatches(topic, r.text) {
			continue
		}
		if datedTotals && answerHas(topic, "article unique") && !answerHas(topic, "motion", "amendement") && !strings.HasPrefix(r.text, "l article unique ") {
			continue
		}
		if (datedTotals || datedNominal) && !matchesDatedVote(r, subject, wholeBill) {
			// A date can identify the precise Assembly sitting and a documented
			// motion can carry the rest of the evidence.
			if !datedCensure || len(subject) >= 2 || !matchAct(r, a, subject) {
				continue
			}
		}
		// A vote on the article itself is distinct from a motion or amendment that mentions it.
		if articleTitle != "" && !strings.HasPrefix(normalize(r.Titre)+" ", articleTitle) {
			continue
		}
		if amendment != "" && !slices.ContainsFunc(answerEuropeanAmendment.FindAllStringSubmatch(r.text, -1), func(m []string) bool {
			return m[1] == amendment
		}) {
			continue
		}
		total++
		switch {
		case num != "" && number == num:
			firstMatches++
		case secondNum != "" && number == secondNum:
			secondMatches++
		}
		if len(selected) < answerLimit {
			selected = append(selected, r)
		}
	}

	if a.Institution == "senat" && (firstMatches > 1 || secondMatches > 1) {
		result.describe("ambigu", "numero_reutilise", "Ce numéro revient dans plusieurs sessions du Sénat. Précisez la date ou l’objet du vote.")
		for _, row := range selected {
			result.Links = append(result.Links, answerLink{row.Date + " · " + row.Titre, row.Source})
		}
		return nil
	}

	// An unambiguous numbered reference can establish its own tally even when
	// the question misidentifies the subject. Keep the scope on each fact.
	condition := ""
	if total == 0 && len(otherSubjects) == 1 && len(totals) > 0 && !wantsDecision && !asksNominal &&
		answerDocumentURL(otherSubjects[0].Source) != "" {
		selected = append(selected, otherSubjects[0])
		total = 1
		condition = "Uniquement pour le scrutin n°" + num + ", dont l’objet officiel diffère du sujet indiqué."
	}
	namedVoteMissing := false
	delegationMissing := false
	summaryMissing := false
	for _, r := range selected {
		var official answerSource
		linked := len(editorialMatches) == 1 && r.EditorialID != ""
		if linked {
			d, err := c.dossiers()
			if err != nil {
				return err
			}
			r, official, err = resolveEditorialBallot(r, d.Votes)
			if err != nil {
				return err
			}
		}
		item := newAnswerItem(r.ID, r.Titre, result.Coverage.URL)
		labels := map[string]string{"assemblee": "Assemblée nationale", "senat": "Sénat", "parlement-europeen": "Parlement européen"}
		item.Author, item.Date, item.Status, item.Kind = labels[r.Institution], r.Date, "scrutin", "scrutin"
		if official.ID == "" {
			official = answerSource{ID: r.ID, Document: item.Author, URL: answerDocumentURL(r.Source), Passage: r.Titre}
		}
		item.addSource(official)
		fields, decision := totals, wantsDecision
		censure := isCensureMotion(r)
		numberedResult := wantsNumberedResult && secondNum == "" && total == 1 && r.EditorialID != "" &&
			!asksNominal && !asksDelegation
		if (len(editorialMatches) == 1 || numberedResult) && !censure {
			fields = appendRequiredVoteFields(totals,
				voteAnswerField{key: "pour", label: "Voix pour"},
				voteAnswerField{key: "contre", label: "Voix contre"},
				voteAnswerField{key: "abstention", label: "Abstentions"})
			decision = true
		}
		if len(people) == 0 && censure && (num != "" || ballot != "" || datedCensure || len(editorialMatches) == 1) {
			if r.sessionURL != "" {
				item.addSource(answerSource{ID: r.ID + "-seance", Document: "Assemblée nationale · compte rendu de séance", URL: r.sessionURL, Passage: "Majorité requise pour l’adoption de la motion de censure"})
			}
			fields = appendRequiredVoteFields(totals, voteAnswerField{key: "pour", label: "Voix pour"}, voteAnswerField{key: "majorite", label: "Seuil requis"})
			decision = true
		}
		if len(fields) > 0 || decision {
			var summary answerVoteSummary
			if linked {
				summary, err = c.editorialRollSummary(r)
			} else {
				summary, err = c.answerRollSummary(r, &item)
			}
			if err != nil {
				return err
			}
			for _, field := range fields {
				label := field.label
				if field.key == "majorite" && censure {
					label = "Seuil requis"
				}
				if count := summary.counts[field.key]; count != nil && *count >= 0 {
					item.Facts = append(item.Facts, answerFact{Label: label, Value: strconv.Itoa(*count), Period: r.Date, SourceID: summary.sourceID, Condition: condition})
				} else {
					summaryMissing = true
				}
			}
			if decision {
				if summary.decision != "" && len(item.Facts) < answerFactLimit {
					item.Facts = append(item.Facts, answerFact{Label: "Issue du scrutin", Value: summary.decision, Period: r.Date, SourceID: summary.sourceID})
				} else {
					summaryMissing = true
				}
			}
		}
		var positions map[string]answerVote
		if asksDelegation || asksNominal && ballotPattern.MatchString(r.ID) {
			var err error
			positions, err = c.answerRollPositions(r)
			if err != nil {
				return err
			}
		}
		foundVotes := 0
		foundDelegations := 0
		for _, person := range people {
			if len(item.Facts) == answerFactLimit {
				break
			}
			for _, mention := range r.Mentions {
				if mention[0] == person.ID && mention[2] == "vote" {
					fact := answerFact{Label: person.Name, Value: mention[1], Period: r.Date, SourceID: r.ID}
					foundVotes++
					if position, ok := positions[person.ID]; ok {
						if position.Vote != mention[1] {
							return invalidCorpus
						}
						if asksNominal && position.Delegation != nil && *position.Delegation {
							fact.Condition = "Vote par délégation"
						}
					}
					item.Facts = append(item.Facts, fact)
					if asksDelegation && len(item.Facts) < answerFactLimit {
						if position, ok := positions[person.ID]; ok && position.Delegation != nil {
							value := "non"
							if *position.Delegation {
								value = "oui"
							}
							item.Facts = append(item.Facts, answerFact{Label: "Délégation de vote · " + person.Name, Value: value, Period: r.Date, SourceID: r.ID})
							foundDelegations++
						}
					}
					break
				}
			}
		}
		namedVoteMissing = namedVoteMissing || foundVotes < len(people)
		delegationMissing = delegationMissing || asksDelegation && foundDelegations < len(people)
		result.Results = append(result.Results, item)
	}
	result.finish(total, "Les résultats donnent l’objet du scrutin et son lien officiel.")
	if pluralMotions && total > len(result.Results) {
		params := url.Values{"query": {"censure"}, "debut": {a.Debut}, "fin": {a.Fin}, "institution": {"assemblee"}, "nature": {"vote"}, "edition": {index.Empreinte}}
		result.Coverage.URL = site + "/votes/recherche/#" + params.Encode()
		result.Links = []answerLink{{"Voir les scrutins de censure de cette séance", result.Coverage.URL}}
		result.Explanation = fmt.Sprintf("%d motions affichées sur %d dans ce registre. Retrouvez les autres scrutins et leurs sources dans la séance.", len(result.Results), total)
	}
	switch {
	case condition != "":
		state := "documente"
		message := "L’intitulé officiel diffère du sujet de la question. Les chiffres se rapportent au scrutin n°" + num + " présenté dans le résultat."
		if summaryMissing {
			state = "partiel"
			message += " Certains totaux demandés sont indisponibles dans le registre."
		}
		result.describe(state, "sujet_scrutin_incompatible", message)
	case total == 0 && len(otherSubjects) == 1:
		r := otherSubjects[0]
		if href := answerDocumentURL(r.Source); href != "" {
			result.Explanation = "Le registre associe ce numéro à « " + r.Titre + " ». Vérifiez l’intitulé du texte recherché."
			result.Links = append(result.Links, answerLink{r.Titre, href})
		}
	case firstMatches > 1 || secondMatches > 1:
		result.describe("ambigu", "numero_reutilise", "Plusieurs scrutins portent un numéro demandé. Indiquez la législature avec la date ou la référence officielle.")
	case pluralMotions && motionTotal > 0 && total > 0 && motionTotal != total:
		result.describe("partiel", "nombre_scrutins_different", fmt.Sprintf("Le nombre de motions indiqué dans la question diffère du total documenté (%d).", total))
	case secondNum != "" && total == 1:
		result.describe("partiel", "scrutin_non_documente", "Un seul des deux scrutins est documenté dans le périmètre demandé.")
	case (datedTotals || datedNominal) && total > 1 && !pluralMotions:
		result.describe("ambigu", "scrutin_a_preciser", "Plusieurs scrutins correspondent à l’objet et à la date. Indiquez la référence officielle ou la disposition examinée.")
	case articleTitle != "" && total > 1:
		result.describe("ambigu", "scrutin_a_preciser", "Plusieurs scrutins portent sur cet article à cette date. Indiquez la référence officielle.")
	case amendment != "" && total > 1:
		result.describe("ambigu", "scrutin_a_preciser", "Plusieurs textes portent un amendement de ce numéro à cette date. Indiquez le rapport ou la référence officielle.")
	case namedVoteMissing:
		result.describe("partiel", "votes_nominatifs_non_documentes", "Les scrutins sont documentés. Seuls les votes nominatifs présents dans le registre sont indiqués.")
	case delegationMissing:
		result.describe("partiel", "delegation_non_documentee", "Le vote est documenté. Le relevé disponible ne précise pas la délégation demandée.")
	case summaryMissing:
		result.describe("partiel", "total_non_documente", "Le scrutin est identifié. Une partie des totaux ou de l’issue demandés reste à vérifier dans le relevé officiel.")
	}
	return nil
}

type voteAnswerField struct {
	key, label string
	terms      []string
}

func appendRequiredVoteFields(fields []voteAnswerField, required ...voteAnswerField) []voteAnswerField {
	fields = slices.Clone(fields)
	for _, wanted := range required {
		if !slices.ContainsFunc(fields, func(field voteAnswerField) bool { return field.key == wanted.key }) {
			fields = append(fields, wanted)
		}
	}
	return fields
}

var voteAnswerFields = []voteAnswerField{
	{"votants", "Nombre de votants", []string{"nombre de votants", "combien de votants", "combien y a t il eu de votants"}},
	{"exprimes", "Suffrages exprimés", []string{"suffrages exprimes", "suffrages ont ete exprimes"}},
	{"majorite", "Majorité absolue", []string{"majorite absolue", "seuil requis", "seuil d adoption", "seuil pour adopter", "voix requises"}},
	{"pour", "Voix pour", []string{"voix pour", "votes pour", "voix favorables", "suffrages favorables", "etaient favorables", "voix ont approuve", "deputes ont soutenu", "ont vote pour", "voix se sont portees pour"}},
	{"contre", "Voix contre", []string{"voix contre", "votes contre", "combien d oppositions", "voix pour et contre", "votes pour et contre", "voix pour contre", "votes pour contre", "voix defavorables", "suffrages defavorables", "se sont prononces contre", "ont vote contre"}},
	{"abstention", "Abstentions", []string{"abstentions", "se sont abstenus", "se sont abstenues"}},
}

type answerVoteSummary struct {
	counts   map[string]*int
	decision string
	sourceID string
}

func (c *snapshot) answerRollSummary(act *actRow, item *answerItem) (answerVoteSummary, error) {
	summary := answerVoteSummary{sourceID: act.ID}
	if act.Institution == "assemblee" && editorialBallotID.MatchString(act.ID) ||
		act.Institution == "senat" && len(act.AnswerSubjects) > 0 && (act.EditorialID == "" || act.EditorialID == act.ID) {
		return c.editorialRollSummary(act)
	}
	if act.Institution != "parlement-europeen" || !euroID.MatchString(act.ID) {
		row, err := c.answerRollRecord(act)
		if err == nil && len(row["totaux"]) > 0 && json.Unmarshal(row["totaux"], &summary.counts) != nil {
			err = invalidCorpus
		}
		summary.decision = row.str("decision")
		return summary, err
	}
	if c.contract.major("parlement-europeen") == 0 {
		return summary, nil
	}
	value, empty, err := c.publicData(dataArgs{Collection: "parlement-europeen", ID: act.ID})
	if err != nil || empty {
		return summary, err
	}
	row, ok := value.(map[string]any)["publication"].(record)
	if !ok || row.str("id") != act.ID || row.str("date") != act.Date || row.str("source") != act.Source {
		return summary, invalidCorpus
	}
	summary.decision = row.str("decision")
	summary.counts = make(map[string]*int, 3)
	for _, field := range [][2]string{{"pour", "pour"}, {"contre", "contre"}, {"abstention", "abstentions"}} {
		if raw := row[field[1]]; len(raw) > 0 {
			var count *int
			if json.Unmarshal(raw, &count) != nil || count != nil && *count < 0 {
				return summary, invalidCorpus
			}
			summary.counts[field[0]] = count
		}
	}
	var minutes []string
	if raw := row["procesVerbal"]; len(raw) > 0 && json.Unmarshal(raw, &minutes) != nil {
		return summary, invalidCorpus
	}
	for _, raw := range minutes {
		u, err := url.Parse(raw)
		if err != nil || u.Scheme != "https" || u.Host != "data.europarl.europa.eu" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
			continue
		}
		if id, ok := strings.CutPrefix(u.Path, "/eli/dl/doc/"); ok && documentaryNodeID.MatchString(id) && strings.Contains(id, "-RCV-ITM-") {
			summary.sourceID = id
			item.addSource(answerSource{ID: summary.sourceID, Document: "Procès-verbal du Parlement européen", URL: u.String(), Passage: act.Titre})
			break
		}
	}
	return summary, nil
}

func (c *snapshot) answerRollRecord(act *actRow) (record, error) {
	if !ballotPattern.MatchString(act.ID) {
		return nil, nil
	}
	value, empty, err := c.parliamentaryData(dataArgs{Collection: "parlement", ID: act.ID})
	if err != nil || empty {
		return nil, err
	}
	switch row := value.(map[string]any)["publication"].(type) {
	case record:
		if row.str("id") != act.ID || row.str("date") != act.Date || row.str("source") != act.Source {
			return nil, invalidCorpus
		}
		return row, nil
	case map[string]any:
		if row["id"] != act.ID || row["date"] != act.Date || row["source"] != act.Source {
			return nil, invalidCorpus
		}
		result := record{}
		for _, field := range []string{"positions", "decision", "totaux"} {
			result[field], _ = row[field].(json.RawMessage)
		}
		return result, nil
	}
	return nil, invalidCorpus
}

func (c *snapshot) answerRollPositions(act *actRow) (map[string]answerVote, error) {
	row, err := c.answerRollRecord(act)
	if row == nil || err != nil {
		return nil, err
	}
	var positions []answerVote
	if json.Unmarshal(row["positions"], &positions) != nil {
		return nil, invalidCorpus
	}
	byPerson := make(map[string]answerVote, len(positions))
	for _, pos := range positions {
		if _, known := byPerson[pos.Candidat]; pos.Candidat == "" || known {
			return nil, invalidCorpus
		}
		byPerson[pos.Candidat] = pos
	}
	return byPerson, nil
}

func withoutAnswerDates(question, text string) string {
	for _, date := range answerDates(question) {
		text = strings.ReplaceAll(text, normalize(date), " ")
	}
	for _, match := range answerLongDate.FindAllString(normalize(question), -1) {
		text = strings.ReplaceAll(text, match, " ")
	}
	return strings.Join(strings.Fields(text), " ")
}

var answerNoticePage = regexp.MustCompile(`\bpage ([1-9][0-9]{0,3})\b`)

func namedPollField(text, field string) bool {
	value := normalize(field)
	if answerHas(text, value) {
		return true
	}
	// The published institute can include the company’s partner in a wave.
	for _, token := range strings.Fields(value) {
		if slices.Contains(pollInstituteNames, token) && answerHas(text, token) {
			return true
		}
	}
	return false
}

func (c *snapshot) answerPolls(result *documentaryAnswer, question, topic string, people []candidate) error {
	return c.answerPollsWhere(result, question, topic, people, nil)
}

func (c *snapshot) answerPollsWhere(result *documentaryAnswer, question, topic string, people []candidate, f *answerConstraints) error {
	if err := c.contract.check("sondages"); err != nil {
		return err
	}
	var noticeScenarios map[string]bool
	if matches := pollNoticeNumber.FindAllStringSubmatch(topic, -1); len(matches) > 0 {
		number := matches[0][1]
		if slices.ContainsFunc(matches, func(match []string) bool { return match[1] != number }) {
			result.describe("ambigu", "notice_a_preciser", "Indiquez le numéro de la notice à examiner.")
			return nil
		}
		if c.pollNotices == nil {
			result.describe("partiel", "catalogue_notices_indisponible", "Le catalogue des notices de cette édition est indisponible. Essayez le nom de l’institut et les dates du terrain.")
			return nil
		}
		noticeScenarios = c.pollNotices.scenarios[number]
		if len(noticeScenarios) == 0 {
			result.finish(0, "")
			return nil
		}
	}
	exact := ""
	lowerQuestion := strings.ToLower(question)
	requestedIDs := answerID.FindAllString(lowerQuestion, -1)
	for _, r := range c.Polls {
		if id := r.str("id"); slices.Contains(requestedIDs, id) {
			exact = id
			// The scenario identifier locates the row. Its candidate names and date
			// are independent of any scores or dates explicitly requested.
			question = answerID.ReplaceAllStringFunc(lowerQuestion, func(token string) string {
				if token == id {
					return " "
				}
				return token
			})
			named, subject := c.answerCandidates(normalize(question))
			topic = subject
			if f == nil {
				people = named
			}
			break
		}
	}
	publication, dateTopic, validPublication := pollPublicationConstraint(topic)
	if !validPublication {
		result.describe("ambigu", "publication_a_preciser", "Indiquez une seule date de publication complète et valide pour identifier l’enquête.")
		return nil
	}
	if f != nil && publication != "" && !f.matchesPublication(publication) {
		result.contradictoryConstraints("La date de publication demandée ne correspond pas à la période sélectionnée.")
		return nil
	}
	survey := requestedPollSurveyFields(topic)
	terrainDates := survey.start || survey.end
	var noticeQuery pollNoticeQuery
	if terrainDates {
		noticeQuery = requestedPollNoticeQuery(topic)
		if noticeQuery.label != "" {
			result.specificScope = true
		}
	}
	terrain := terrainDates || answerHas(topic, "terrain", "realise du", "realisee du", "mene du", "menee du")
	defaultRole := pollDateUnqualified
	if terrain {
		defaultRole = pollDateFieldwork
	}
	dates, validDates := pollDateConstraints(question, defaultRole)
	if !validDates || len(dates) > 3 {
		result.describe("ambigu", "terrain_a_preciser", "Précisez les dates valides du terrain ou de la publication à examiner.")
		return nil
	}
	names := map[string]bool{}
	if exact == "" {
		for _, r := range c.Polls {
			if id := r.str("id"); id != "" && answerHas(topic, normalize(id)) {
				exact = id
				break
			}
			if v := r.str("institute"); namedPollField(topic, v) {
				names[v] = true
			}
		}
	}
	page := ""
	if match := answerNoticePage.FindStringSubmatch(topic); match != nil {
		page = match[1]
	}
	if exact == "" && noticeScenarios == nil && len(names) == 0 && len(dates) == 0 && publication == "" && (f == nil || !f.publicationFiltered() && f.Author == "") {
		result.describe("ambigu", "sondage_a_preciser", "Indiquez un institut, une date de terrain ou la référence du scénario.")
		return nil
	}
	round := ""
	if answerHas(topic, "premier tour") {
		round = "premier"
	} else if answerHas(topic, "second tour", "deuxieme tour", "duel") || len(people) == 2 && answerHas(topic, "face a") {
		round = "second"
	}
	scenarioNumber, validScenario := requestedPollScenarioNumber(topic)
	if !validScenario {
		result.describe("ambigu", "scenario_a_preciser", "Indiquez un seul numéro de scénario.")
		return nil
	}
	lineup := pollLineup{track: answerHas(topic, "presitrack")}
	if f == nil && exact == "" && !terrainDates && round == "premier" {
		var valid bool
		lineup, people, valid = requestedPollLineup(question, people)
		if !valid {
			result.describe("ambigu", "scenario_a_preciser", "Précisez la liste des candidatures testées et celles dont vous cherchez le score.")
			return nil
		}
	}
	joint := f == nil && exact == "" && !terrainDates && jointPollScenario(topic, people)
	noChoice := answerHas(topic, "sans intention exprimee", "sans intention de vote", "sans choix", "aucun choix", "ne se prononcent pas")
	selected := []record{}
	totalSample, registeredSample := pollSampleFields(topic)
	allRegistered := asksWhetherAllRegistered(topic)
	sampleRequested := totalSample || registeredSample || allRegistered
	usefulRequested := answerHas(topic, "effectif utile", "base utile") ||
		answerHas(topic, "effectif", "effectifs", "base", "bases") && answerHas(topic, "scenario", "scenarios", "hypothese", "hypotheses")
	sampleOnly := sampleRequested && len(people) == 0 &&
		!usefulRequested && !answerHas(topic, "scenario", "scenarios", "score", "resultat", "resultats")
	var fieldwork pollFieldworkRange
	if sampleRequested || usefulRequested || terrain {
		var valid bool
		fieldwork, valid = requestedPollFieldwork(dateTopic)
		if !valid {
			result.describe("ambigu", "terrain_a_preciser", "Précisez les deux dates valides du terrain de l’enquête.")
			return nil
		}
	}
	terrainOnly := (terrainDates || survey.firstPublication) && !sampleRequested && exact == "" && round == "" && page == "" && len(people) == 0 &&
		!answerHas(topic, "scenario", "scenarios", "effectif", "echantillon", "score", "resultat", "resultats")
	commissionersOnly := survey.commissioners && !sampleRequested && len(people) == 0 && !usefulRequested &&
		!answerHas(topic, "scenario", "scenarios", "score", "resultat", "resultats")
	surveyListing := publication != "" && asksPublishedPresidentialSurveys(topic) && len(people) == 0 &&
		!sampleRequested && !usefulRequested && !terrainDates && !survey.commissioners && round == "" && page == "" &&
		!answerHas(topic, "scenario", "scenarios", "score", "scores", "resultat", "resultats")
	surveyOnly := scenarioNumber == 0 && (terrainOnly || sampleOnly || commissionersOnly || surveyListing)
	if surveyListing {
		result.Title = "Enquêtes d’intentions de vote"
		result.Coverage.Scope = "Enquêtes d’intentions de vote indexées et notices correspondantes"
	}
	period := ""
	if len(dates) == 0 {
		period = economyPeriod(question)
	}
	commissioners := map[string]int{}
	bestCommissionerMatch := 0
	for _, r := range c.Polls {
		name := r.str("commissioner")
		if _, checked := commissioners[name]; !checked {
			matches := pollCommissionerMatches(topic, name)
			commissioners[name] = matches
			bestCommissionerMatch = max(bestCommissionerMatch, matches)
		}
	}
	periodIsFieldwork := terrain && (noticeQuery.publicationMonth == "" || period != noticeQuery.publicationMonth)
	outOfPeriod := false
	for _, r := range c.Polls {
		if !noticeQuery.matches(c, r) || noticeScenarios != nil && !noticeScenarios[r.str("id")] ||
			exact != "" && r.str("id") != exact || exact == "" && len(names) != 0 && !names[r.str("institute")] ||
			commissioners[r.str("commissioner")] < bestCommissionerMatch || round != "" && r.str("round") != round ||
			page != "" && string(r["noticePage"]) != page {
			continue
		}
		if f != nil {
			if f.Author != "" && normalize(r.str("institute")) != normalize(f.Author) || !f.matchesPublication(r.str("published")) {
				continue
			}
			if len(people) != 0 {
				var candidates []struct{ ID string }
				if json.Unmarshal(r["results"], &candidates) != nil {
					return invalidCorpus
				}
				if !slices.ContainsFunc(candidates, func(row struct{ ID string }) bool {
					return slices.ContainsFunc(people, func(person candidate) bool { return person.ID == row.ID })
				}) {
					continue
				}
			}
		}
		if publication != "" && r.str("published") != publication || !fieldwork.matches(r) || period != "" && !pollPeriodMatches(r, period, periodIsFieldwork) ||
			slices.ContainsFunc(dates, func(date pollDateConstraint) bool { return !date.matches(r) }) {
			outOfPeriod = true
			continue
		}
		if !lineup.matches(c, r, people) || joint && !retrievalPollScenarioIncludes(r, people) {
			continue
		}
		selected = append(selected, r)
	}
	if len(selected) == 0 && outOfPeriod {
		result.finish(0, "")
		result.describe("sans-resultat", "sondage_hors_periode", "Les notices correspondant aux autres critères ne documentent pas de terrain ou de publication aux dates demandées.")
		return nil
	}
	if scenarioNumber != 0 && len(selected) != 0 {
		selected = slices.DeleteFunc(selected, func(row record) bool {
			return c.pollPassageLocation(row, "usefulSample", string(row["usefulSample"])).scenarioNumber != scenarioNumber
		})
		if len(selected) == 0 {
			result.finish(0, "")
			result.describe("partiel", "scenario_non_documente", "Le lien avec ce numéro de scénario n’est pas vérifié. Indiquez la page de résultats ou l’identifiant du scénario.")
			return nil
		}
	}
	sort.Slice(selected, func(i, j int) bool {
		x, y := selected[i], selected[j]
		if x.str("published") != y.str("published") {
			return x.str("published") > y.str("published")
		}
		if x.str("noticeSource") != y.str("noticeSource") {
			return x.str("noticeSource") < y.str("noticeSource")
		}
		var a, b int
		json.Unmarshal(x["noticePage"], &a)
		json.Unmarshal(y["noticePage"], &b)
		if a != b {
			return a < b
		}
		return x.str("id") < y.str("id")
	})
	if surveyOnly {
		seen := map[[9]string]bool{}
		selected = slices.DeleteFunc(selected, func(row record) bool {
			id := row.str("surveyId")
			if id == "" {
				return false
			}
			key := [9]string{id, row.str("noticeSource"), row.str("fieldworkStart"), row.str("fieldworkEnd"), row.str("published")}
			if totalSample || allRegistered {
				key[5] = string(row["sampleSize"])
			}
			if registeredSample || allRegistered {
				key[6] = string(row["registeredSample"])
			}
			if survey.commissioners {
				key[7] = row.str("commissioner")
			}
			if survey.firstPublication {
				key[8] = string(row["firstPublication"])
			}
			if seen[key] {
				return true
			}
			seen[key] = true
			return false
		})
	}
	namedResultMissing, sampleMissing, surveyMissing := false, false, false
	for _, r := range selected[:min(answerLimit, len(selected))] {
		id := r.str("id")
		item := newAnswerItem(id, r.str("scenario"), result.Coverage.URL+"#"+(url.Values{"enquete": {id}}).Encode())
		item.Author, item.Status = r.str("institute"), "scenario"
		item.Date, item.Kind = r.str("published"), "publication"
		item.Summary = answerText(r.str("population"), 720)
		if surveyOnly {
			label, status := "Terrain", "terrain"
			if sampleOnly {
				label, status = "Échantillon", "echantillon"
			} else if commissionersOnly {
				label, status = "Commanditaires", "enquete"
			} else if survey.firstPublication {
				label, status = "Dates", "enquete"
			}
			item.Title, item.Status, item.Summary = label+" de l’enquête "+item.Author, status, ""
			if surveyListing {
				item.Title, item.Status = "Enquête "+item.Author, "enquete"
			}
			if commissioner := r.str("commissioner"); commissioner != "" && !survey.commissioners {
				item.Title += " pour " + commissioner
			}
		}
		id = r.str("noticeSource")
		var n int
		fragment, passage := "", ""
		if surveyOnly {
			passage = "Présentation et méthodologie de l’enquête"
		} else if json.Unmarshal(r["noticePage"], &n) == nil && n > 0 {
			fragment, passage = "page="+strconv.Itoa(n), "Page "+strconv.Itoa(n)+" de la notice"
		}
		notice := c.pollNoticeCitation(r, reference{SourceID: id, Locator: passage, Fragment: fragment})
		item.addSource(notice)
		resultSource := c.pollResultSource(r, notice)
		if !surveyOnly {
			item.addSource(resultSource)
			if !slices.Contains(item.Sources, resultSource) {
				resultSource = answerSource{}
			}
		}
		period := pollPeriod(r)
		var sample json.Number
		hasUsefulSample := !surveyOnly && json.Unmarshal(r["usefulSample"], &sample) == nil && sample != ""
		metadataRequested := sampleRequested || usefulRequested || hasUsefulSample || terrainDates || survey.commissioners
		var surveySource string
		if metadataRequested {
			switch {
			case fragment == "" && len(item.Sources) > 0:
				surveySource = id
			case fragment != "":
				locator := "Présentation et méthodologie de l’enquête"
				if hasUsefulSample || usefulRequested {
					locator = "Notice de l’enquête"
				}
				notice := c.pollNoticeCitation(r, reference{SourceID: id, Locator: locator})
				if notice.ID != "" && notice.URL != "" && notice.Document != "" {
					notice.ID += ":enquete"
					item.addSource(notice)
					surveySource = notice.ID
				}
			}
		}
		if sampleRequested {
			missing := c.addPollSample(&item, r, period, surveySource, totalSample, registeredSample)
			if allRegistered && !c.addAllRegistered(&item, r, period, surveySource) {
				missing = true
			}
			sampleMissing = sampleMissing || missing
		}
		sampleSource := surveySource
		if r.str("noticeRole") == "methodologie" {
			sampleSource = resultSource.ID
		}
		if hasUsefulSample {
			if !c.appendPollFact(&item, r, "usefulSample", sampleSource, answerFact{
				Label: "Effectif utile de ce scénario", Value: sample.String(), Unit: "personnes", Period: period,
			}) {
				sampleMissing = sampleMissing || usefulRequested
			}
		} else if usefulRequested {
			sampleMissing = true
		}
		if noChoice && !surveyOnly {
			var share *json.Number
			if json.Unmarshal(r["noIntention"], &share) == nil && share != nil &&
				resultSource.ID != "" && resultSource.URL != "" && resultSource.Passage != "" && len(item.Facts) < answerFactLimit {
				item.Facts = append(item.Facts, answerFact{Label: "Sans intention de vote exprimée", Value: share.String(), Unit: "%", Period: period, Basis: r.str("noIntentionNote"), SourceID: resultSource.ID, URLSource: resultSource.URL})
			} else {
				surveyMissing = true
			}
		}
		if resultSource.ID != "" && resultSource.URL != "" {
			id = resultSource.ID
			// The published scores and the base can be on different pages, even
			// in different documents. Honour explicit requests for the notice.
			if len(people) > 0 && answerHas(topic, "score", "scores", "rapport") && !answerHas(topic, "notice", "notices") && page == "" && r.str("resultSource") != "" {
				if report := c.pollReportPage(r); report.URL != "" && report.Document != "" {
					if key := item.retainPollCitation(report); key != "" {
						id = key
					}
				}
			}
			var shares []struct {
				ID         string
				Percentage *json.Number
				Below      *json.Number
			}
			if len(people) > 0 && json.Unmarshal(r["results"], &shares) != nil {
				return invalidCorpus
			}
			found := 0
			for _, person := range people {
				if len(item.Facts) == answerFactLimit {
					break
				}
				for _, share := range shares {
					if share.ID != person.ID {
						continue
					}
					value := ""
					switch {
					case share.Percentage != nil:
						value = share.Percentage.String()
					case share.Below != nil:
						value = "< " + share.Below.String()
					}
					if value != "" {
						item.Facts = append(item.Facts, answerFact{Label: person.Name, Value: value, Unit: "%", Period: period, SourceID: id})
						found++
					}
					break
				}
			}
			namedResultMissing = namedResultMissing || len(people) > found
		} else if len(people) > 0 {
			namedResultMissing = true
		}
		missing := c.addPollSurveyFacts(&item, r, survey, surveySource)
		if survey.firstPublication && !c.addPollFirstPublication(&item, r) {
			missing = true
		}
		surveyMissing = surveyMissing || missing
		result.Results = append(result.Results, item)
	}
	explanation := "Les valeurs se lisent avec le scénario, le terrain et la base d’enquête indiqués par la notice."
	if survey.firstPublication {
		explanation = "La première publication vérifiée et les dates du terrain sont des informations distinctes dans la notice."
	} else if terrainOnly {
		explanation = "Les dates de terrain sont données pour chaque enquête, avec la notice qui les documente."
	} else if sampleOnly {
		explanation = "Les effectifs se rapportent à l’enquête entière. La base utile varie selon les scénarios."
	} else if commissionersOnly {
		explanation = "Les commanditaires sont indiqués dans la notice de l’enquête."
	} else if surveyListing {
		explanation = "Chaque enquête d’intentions de vote est présentée avec sa notice et sa date de publication."
	}
	result.finish(len(selected), explanation)
	if namedResultMissing {
		result.describe("partiel", "resultat_non_documente", "Une candidature demandée n’a pas de valeur documentée dans au moins un scénario affiché.")
	} else if sampleMissing {
		result.describe("partiel", "effectif_non_documente", "Au moins un effectif demandé manque dans la notice disponible.")
	} else if surveyMissing {
		result.describe("partiel", "metadonnees_non_documentees", "Au moins une information sur l’enquête manque dans la notice disponible.")
	} else if (sampleOnly || commissionersOnly || survey.firstPublication && terrainOnly) && len(selected) > 1 {
		result.describe("ambigu", "enquete_a_preciser", "Plusieurs enquêtes correspondent à la demande. Précisez le terrain ou la notice.")
	} else if (len(people) != 0 || scenarioNumber != 0) && len(selected) > 1 {
		result.describe("ambigu", "scenario_a_preciser", "Plusieurs scénarios correspondent à la demande. Choisissez la notice ou la page avant d’interpréter un chiffre isolé.")
	}
	return nil
}

func pollPeriod(r record) string {
	start, end := r.str("fieldworkStart"), r.str("fieldworkEnd")
	if start != "" && end != "" && start != end {
		return start + " – " + end
	}
	if start != "" {
		return start
	}
	return end
}

var (
	answerMonthPeriod   = regexp.MustCompile(`\b[0-9]{4}-[0-9]{2}\b`)
	answerQuarterPeriod = regexp.MustCompile(`(?i)\b([0-9]{4})-Q([1-4])\b`)
	answerNamedQuarter  = regexp.MustCompile(`\b(premier|1er|deuxieme|second|2e|2eme|troisieme|3e|3eme|quatrieme|4e|4eme) trimestre (?:de |de l annee )?([0-9]{4})\b`)
	answerPeriodInText  = regexp.MustCompile(`\b(?:t([1-4]) ([0-9]{4})|([a-z]+) ([0-9]{4}))\b`)
	answerYear          = regexp.MustCompile(`\b[0-9]{4}\b`)
)

func economyPeriod(question string) string {
	if match := answerQuarterPeriod.FindString(question); match != "" {
		return strings.ToUpper(match)
	}
	if match := answerMonthPeriod.FindString(question); match != "" {
		return match
	}
	if match := answerNamedQuarter.FindStringSubmatch(normalize(question)); match != nil {
		order := map[string]string{"premier": "1", "1er": "1", "deuxieme": "2", "second": "2", "2e": "2", "2eme": "2", "troisieme": "3", "3e": "3", "3eme": "3", "quatrieme": "4", "4e": "4", "4eme": "4"}
		return match[2] + "-Q" + order[match[1]]
	}
	for _, match := range answerPeriodInText.FindAllStringSubmatch(normalize(question), -1) {
		if match[1] != "" {
			return match[2] + "-Q" + match[1]
		}
		if month := slices.Index(answerMonths, match[3]) + 1; month > 0 {
			if month < 10 {
				return match[4] + "-0" + strconv.Itoa(month)
			}
			return match[4] + "-" + strconv.Itoa(month)
		}
	}
	return answerYear.FindString(question)
}

func economyMetadataFields(text string) (unit, frequency bool) {
	return answerHas(text, "unite", "unites"),
		answerHas(text, "frequence", "periodicite", "quel rythme", "rythme de publication", "a quelle cadence")
}

func (c *snapshot) answerEconomy(result *documentaryAnswer, question, topic string) error {
	rows, err := c.answerRecords("economie")
	if err != nil {
		return err
	}
	period, validPeriod := economicObservationPeriod(question)
	if quarterPair.MatchString(topic) {
		subject, to, ok := consecutiveQuarterChange(topic)
		if !ok || !validPeriod || period != to[:4] {
			result.describe("ambigu", "periode_a_preciser", "Indiquez deux trimestres consécutifs de la même année pour lire la variation publiée.")
			return nil
		}
		period, topic = to, subject
		rows = slices.DeleteFunc(slices.Clone(rows), func(row record) bool {
			return row.str("frequency") != "Q" || row.str("unit") != "%" || !seriesMatchesRequestedScope(topic, row)
		})
	}
	if !validPeriod {
		result.describe("ambigu", "periode_a_preciser", "Indiquez une seule période valide pour l’observation cherchée.")
		return nil
	}
	unitRequested, frequencyRequested := economyMetadataFields(topic)
	topic = withoutAnswerDates(question, topic)
	if period != "" {
		topic = strings.ReplaceAll(topic, normalize(period), " ")
		topic = answerPeriodInText.ReplaceAllStringFunc(topic, func(text string) string {
			if economyPeriod(text) == period {
				return " "
			}
			return text
		})
	}
	topic = strings.Join(strings.Fields(topic), " ")
	selected := answerChoose(rows, topic)
	if len(selected) == 1 {
		row := selected[0]
		terms := indexedTerms(row.str("id") + " " + row.str("title"))
		framing := "dernier derniere actuel actuelle evolution courbe graphique taux indicateur indicateurs eurostat chiffre valeur pourcentage points t1 t2 t3 t4 emploi perimetre"
		if unitRequested || frequencyRequested {
			framing += " unite unites frequence periodicite rythme cadence serie publiee publication vient source"
		}
		if slices.ContainsFunc(answerTerms(topic), func(term string) bool {
			return !terms[term] && !answerHas(framing, term)
		}) {
			selected = nil
		}
	}
	if len(selected) != 1 && answerHas(normalize(question), "eurostat") {
		selected = scopedEconomicSeries(rows, normalize(question))
	}
	if len(selected) != 1 && !unitRequested && !frequencyRequested && answerHas(topic, "eurostat", "ipch") {
		if resolved := definedObservationSeries(rows, topic, period); len(resolved) == 1 {
			selected = resolved
		}
	}
	if len(selected) != 1 {
		result.describe("ambigu", "serie_a_preciser", "Précisez la série, l’unité et la période. Les indicateurs distinguent la France, les unités et les fréquences publiées.")
		for _, row := range selected[:min(len(selected), answerLimit)] {
			result.Links = append(result.Links, answerLink{row.str("title"), result.Coverage.URL})
		}
		return nil
	}
	row := selected[0]
	item, err := economicSeriesItem(row)
	if err != nil {
		return err
	}
	if unitRequested || frequencyRequested {
		answerSeriesMetadata(result, item, row, unitRequested, frequencyRequested)
		return nil
	}
	if len(period) == 4 && row.str("frequency") != "A" {
		result.describe("ambigu", "periode_a_preciser", "Sélectionnez le mois ou le trimestre à consulter pour cette série.")
		result.Links = append(result.Links, answerLink{"Voir la série", item.URL})
		return nil
	}
	if err := addSeriesObservation(&item, row, period); err != nil {
		return err
	}
	presentSeriesObservation(&item, normalize(question))
	result.Coverage.URL = item.URL
	result.Title = item.Title
	result.Links = append(result.Links, answerLink{"Voir la série et le graphique", item.URL})
	if len(item.Facts) == 0 {
		result.Coverage.Total = new(int)
		result.describe("sans-resultat", "observation_absente", "La série est documentée. Cette édition ne donne pas d’observation chiffrée pour la période demandée.")
		if period != "" {
			result.citeAbsence("série", "Observation absente pour "+period, item.URL)
		}
		return nil
	}
	result.Results = append(result.Results, item)
	result.finish(1, "La valeur est celle de cette édition de la série, pour l’unité et la période indiquées.")
	return nil
}

func economicSeriesItem(row record) (answerItem, error) {
	id := row.str("id")
	item := newAnswerItem(id, row.str("title"), site+"/economie/"+id+"/")
	item.Author, item.Status, item.Summary = "Eurostat", "observation", answerText(row.str("description"), 720)
	var table struct{ Table string }
	if json.Unmarshal(row["links"], &table) != nil {
		return answerItem{}, invalidCorpus
	}
	if code := row.str("dataset"); code != "" {
		item.addSource(answerSource{ID: code, Document: "Eurostat · " + item.Title, URL: answerDocumentURL(table.Table), Passage: code})
	}
	return item, nil
}

func addSeriesObservation(item *answerItem, row record, period string) error {
	if period == "" {
		var latest []string
		if json.Unmarshal(row["latest"], &latest) == nil {
			addObservation(item, latest, row)
		}
		return nil
	}
	if len(period) == 4 && row.str("frequency") != "A" {
		return nil
	}
	var values [][]string
	if json.Unmarshal(row["observations"], &values) != nil {
		return invalidCorpus
	}
	for _, value := range values {
		if len(value) > 0 && value[0] == period {
			addObservation(item, value, row)
			return nil
		}
	}
	return nil
}

func answerSeriesMetadata(result *documentaryAnswer, item answerItem, row record, unitRequested, frequencyRequested bool) {
	result.Coverage.URL, result.Title = item.URL, item.Title
	result.Links = append(result.Links, answerLink{"Voir la série et le graphique", item.URL})
	item.Status = "serie"
	requested := 0
	if unitRequested {
		requested++
		if unit := row.str("unit"); unit != "" && len(item.Sources) != 0 {
			item.Facts = append(item.Facts, answerFact{Label: "Unité", Value: unit, Basis: item.Summary, SourceID: item.Sources[0].ID})
		}
	}
	if frequencyRequested {
		requested++
		frequency := map[string]string{"M": "mensuelle", "Q": "trimestrielle", "A": "annuelle"}[row.str("frequency")]
		if frequency != "" && len(item.Sources) != 0 {
			item.Facts = append(item.Facts, answerFact{Label: "Fréquence", Value: frequency, SourceID: item.Sources[0].ID})
		}
	}
	result.Results = append(result.Results, item)
	result.finish(1, "L’unité et la fréquence suivent les métadonnées de la série publiée.")
	if len(item.Facts) < requested {
		result.describe("partiel", "metadonnee_absente", "La série est identifiée. Une métadonnée demandée manque dans cette édition.")
	}
}

func addObservation(item *answerItem, value []string, row record) {
	if len(value) < 3 || value[0] == "" || value[1] == "" || len(item.Sources) == 0 {
		return
	}
	item.Facts = append(item.Facts, answerFact{Label: item.Title, Value: value[1], Unit: row.str("unit"), Period: value[0], Basis: value[2], SourceID: item.Sources[0].ID})
}

var answerCommuneCode = regexp.MustCompile(`(?i)\b(?:[0-9]{2}|2[ab])[0-9]{3}\b`)

func (c *snapshot) answerTerritory(result *documentaryAnswer, question string) error {
	codes := answerCommuneCode.FindAllString(question, -1)
	if len(codes) == 0 {
		topic := normalize(question)
		switch {
		case asksSRURateBasis(topic):
			return c.answerSRURateBasis(result)
		case asksAPLUnit(topic):
			return c.answerAPLUnit(result, topic)
		}
	}
	if len(codes) != 1 {
		result.describe("ambigu", "commune_a_preciser", "Indiquez le code Insee d’une commune. La rubrique permet aussi une recherche par nom.")
		return nil
	}
	code := strings.ToUpper(codes[0])
	value, empty, err := c.territory(territoryArgs{Code: code})
	if err != nil {
		return err
	}
	if empty {
		result.finish(0, "")
		return nil
	}
	row := value.(map[string]any)
	name := row["commune"].(string)
	definitions := row["definitions"].(record)
	page := result.Coverage.URL + "#commune=" + code
	item := newAnswerItem(code, name, page)
	var sru struct{ Rate string }
	if raw, ok := row["inventaireSRU"].(json.RawMessage); ok && len(raw) != 0 && json.Unmarshal(raw, &sru) != nil {
		return invalidCorpus
	}
	var apl json.Number
	if raw, ok := row["accessibiliteGeneralistes"].(json.RawMessage); ok && len(raw) != 0 && json.Unmarshal(raw, &apl) != nil {
		return invalidCorpus
	}
	for _, metric := range []struct{ id, label, value, dateField string }{
		{"sru", "Part de logements sociaux", strings.TrimSuffix(sru.Rate, "%"), "inventaire"},
		{"apl", "Accessibilité aux médecins généralistes", apl.String(), "millesime"},
	} {
		var def record
		if metric.value == "" || json.Unmarshal(definitions[metric.id], &def) != nil {
			continue
		}
		link := answerDocumentURL(def.str("source"))
		if link == "" {
			continue
		}
		period := def.str(metric.dateField)
		if period == "" && metric.id == "apl" {
			var year json.Number
			if json.Unmarshal(def[metric.dateField], &year) == nil {
				period = year.String()
			}
		}
		item.addSource(answerSource{ID: metric.id, Document: metric.label, URL: link, Passage: name + ", code Insee " + code})
		item.Facts = append(item.Facts, answerFact{Label: metric.label, Value: metric.value, Unit: def.str("unite"), Period: period, Basis: def.str("champ"), SourceID: metric.id})
	}
	result.Links = append(result.Links, answerLink{"Voir les chiffres et leur périmètre pour cette commune", page})
	result.Coverage.URL = page
	result.Results = append(result.Results, item)
	result.finish(1, "L’inventaire des logements sociaux et l’accès aux soins ont chacun leur source, leur périmètre et leur millésime.")
	if len(item.Facts) < 2 {
		result.describe("partiel", "releve_communal_incomplet", "La commune est identifiée. Les chiffres sont affichés pour les relevés disponibles.")
	}
	return nil
}
