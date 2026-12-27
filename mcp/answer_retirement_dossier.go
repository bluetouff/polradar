package main

import (
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

const (
	retirementQuestionID = "retraites-conditions-depart"
	retirementReform2023 = "2023-09-01"
	retirementTransition = "2026-09-01"
)

var retirementBirth = regexp.MustCompile(`\b(?:ne(?:e)?s?|naissance|generation(?: de)?) (?:en )?(?:(` + strings.Join(answerMonths, "|") + `) )?(19[6-9][0-9])\b`)

func (c *snapshot) answerRetirementDossier(question string) (documentaryAnswer, bool, error) {
	raw := splitBundleQuestions(question)
	if len(raw) < 3 {
		return documentaryAnswer{}, false, nil
	}
	first := normalize(raw[0])
	if bundleAxis(first) != "proposition" || !answerHas(first, "retraite", "retraites") {
		return documentaryAnswer{}, false, nil
	}
	people, topic := c.answerCandidates(first)
	if len(people) != 1 {
		return documentaryAnswer{}, false, nil
	}
	person := people[0]
	var vote, law bundleClause
	for _, text := range raw[1:] {
		text = strings.TrimSpace(text)
		normalized := normalize(text)
		switch {
		case vote.question == "" && answerHas(normalized, "vote", "votes", "scrutin", "scrutins"):
			vote = bundleClause{kind: "scrutin", question: text, topic: normalized, people: people}
		case law.question == "" && answerHas(normalized, "droit en vigueur", "droit applicable", "droit s applique", "droit s appliquait", "loi applicable", "regles en vigueur", "regles s appliquent", "bareme applicable"):
			law = bundleClause{kind: "juridique", question: text, topic: normalized}
		case answerHas(normalized, "quelle version", "reference", "references", "cite", "sources") && !answerVersion.MatchString(normalized):
			// The proposal carries its version link and every piece has its sources.
		default:
			return documentaryAnswer{}, false, nil
		}
	}
	if vote.question == "" || law.question == "" {
		return documentaryAnswer{}, false, nil
	}
	// The dossier compares the served proposal with a historical vote and
	// the pension-effective date. A dated proposal belongs to answerAsOf.
	if !validAnswerDates(raw[0]) || len(answerDates(raw[0])) != 0 ||
		answerHas(topic, "historique", "ancienne version", "a cette date", "version precedente") {
		return documentaryAnswer{}, false, nil
	}

	result := newDocumentaryAnswer("dossier")
	result.Title = "Retraites : proposition, scrutin et droit applicable"
	result.Coverage.URL = site + "/questions/" + retirementQuestionID + "/"
	result.Links[0] = answerLink{"Comparer les conditions de départ", result.Coverage.URL}
	dossiers, err := c.dossiers()
	if err != nil {
		return result, true, err
	}
	proposal := newDocumentaryAnswer("proposition")
	if err := c.retirementDossierProposal(&proposal, dossiers, raw[0], topic, person); err != nil {
		return result, true, err
	}
	result.appendBundlePart(bundleClause{kind: "proposition", people: people}, proposal)
	ballot := newDocumentaryAnswer("scrutin")
	voters, homonyms, _ := c.answerCandidateMatches(vote.topic)
	if len(homonyms) != 0 || len(voters) > 1 || len(voters) == 1 && voters[0].ID != person.ID {
		ballot.describe("ambigu", "votant_a_preciser", "Ce rapprochement porte sur le vote de la personne associée à la proposition.")
	} else if err := retirementDossierVote(&ballot, dossiers, vote, person, proposal.Results); err != nil {
		return result, true, err
	}
	result.appendBundlePart(vote, ballot)
	rule := newDocumentaryAnswer("juridique")
	if err := c.retirementDossierLaw(&rule, law); err != nil {
		return result, true, err
	}
	result.appendBundlePart(law, rule)
	result.finishBundle()
	return result, true, nil
}

func (c *snapshot) retirementDossierProposal(result *documentaryAnswer, d *dossiers, question, topic string, person candidate) error {
	qualifier := programmeAuthorQualifier(topic)
	if qualifier == "ambigu" {
		result.describe("ambigu", "auteur_a_preciser", "Précisez si vous souhaitez une prise de position personnelle ou un document du parti.")
		return nil
	}
	_, rows, err := questionByID(d, retirementQuestionID)
	if err != nil {
		return err
	}
	requested, named := c.requestedMeasure(question)
	versions := retirementVersionID.FindAllString(strings.ToLower(question), -1)
	versionNumbers := retirementVersionNumber.FindAllStringSubmatch(topic, -1)
	versionMatches := func(m measure, item answerItem) bool {
		for _, id := range versions {
			if item.Version != id {
				return false
			}
		}
		for _, number := range versionNumbers {
			if strconv.Itoa(m.Revision) != number[1] {
				return false
			}
		}
		return true
	}
	var candidates []answerItem
	for _, row := range rows {
		if row.str("candidate") != person.ID {
			continue
		}
		var positions []record
		if err := json.Unmarshal(row["positions"], &positions); err != nil {
			return invalidCorpus
		}
		for _, position := range positions {
			id := position.str("measureId")
			index, ok := c.byID[id]
			if !ok || (named && id != requested.ID) {
				continue
			}
			m := c.Measures[index]
			if qualifier != "" && !programmeAuthorMatches(m, person, qualifier) {
				continue
			}
			item := c.measureAnswer(m)
			if item.Version != "" && len(item.Sources) > 0 && versionMatches(m, item) {
				candidates = append(candidates, item)
			}
		}
	}
	if ages := retirementAgeClaim.FindAllString(topic, -1); len(ages) == 1 {
		candidates = slices.DeleteFunc(candidates, func(item answerItem) bool {
			return !answerHas(normalize(item.Title), ages[0])
		})
	}
	if len(candidates) != 1 {
		result.Results = candidates
		if len(candidates) > 1 {
			result.describe("ambigu", "proposition_a_preciser", "Plusieurs mesures correspondent. Précisez le titre exact ou l’âge proposé.")
		} else {
			result.describe("sans-resultat", "proposition_non_documentee", "Aucune version sourcée ne correspond à cette demande dans le dossier sur les conditions de départ.")
		}
		return nil
	}
	item := candidates[0]
	result.Results = candidates
	result.Links = []answerLink{{"Référence citable · " + item.Version, item.URL}}
	result.finish(1, "La référence citable désigne cette version de la proposition. Les sources ci-dessous établissent son attribution.")
	return nil
}

var (
	retirementAgeClaim      = regexp.MustCompile(`\b[0-9]{2} ans\b`)
	retirementVersionID     = regexp.MustCompile(`\b[a-z0-9]+(?:-[a-z0-9]+)+-v[1-9][0-9]*\b`)
	retirementVersionNumber = regexp.MustCompile(`\b(?:version |v)([1-9][0-9]*)\b`)
	retirementVotePeriod    = regexp.MustCompile(`\b(?:19|20)[0-9]{2}\b`)
	retirementVoteArticle   = regexp.MustCompile(`\barticle [0-9]+(?: bis| ter| quater)?\b`)
)

func retirementDossierVote(result *documentaryAnswer, d *dossiers, clause bundleClause, person candidate, proposals []answerItem) error {
	if len(proposals) != 1 {
		result.describe("partiel", "proposition_a_preciser", "Précisez la proposition avant de chercher un scrutin qui lui est relié.")
		return nil
	}
	dates := answerDates(clause.question)
	if !validAnswerDates(clause.question) || radarDaySlash.MatchString(clause.question) || len(dates) > 1 ||
		len(answerAsOfDate.FindAllString(clause.topic, -1)) > len(dates) {
		result.describe("ambigu", "date_scrutin_a_preciser", "Précisez une seule date de scrutin complète et valide.")
		return nil
	}
	year := ""
	if len(dates) == 0 {
		years := retirementVotePeriod.FindAllString(clause.topic, -1)
		if len(years) > 1 {
			result.describe("ambigu", "date_scrutin_a_preciser", "Précisez une seule année ou une date complète de scrutin.")
			return nil
		}
		if len(years) == 1 {
			year = years[0]
		}
	}
	chambers := []string{}
	for chamber, names := range map[string][]string{
		"senat": {"senat"}, "assemblee": {"assemblee", "assemblee nationale"}, "parlement-europeen": {"parlement europeen"},
	} {
		if answerHas(clause.topic, names...) {
			chambers = append(chambers, chamber)
		}
	}
	if len(chambers) > 1 {
		result.describe("ambigu", "chambre_a_preciser", "Précisez dans quelle chambre le scrutin a eu lieu.")
		return nil
	}
	article := retirementVoteArticle.FindString(clause.topic)
	motion := answerHas(clause.topic, "motion de censure")
	proposal := proposals[0]
	number := answerBallotNumber.FindStringSubmatch(clause.topic)
	requestedID := answerBallot.FindString(clause.question)
	var matches []record
	for _, row := range d.Votes {
		if row.str("candidate") != person.ID || row.str("measureId") != proposal.ID ||
			len(dates) != 0 && row.str("date") != dates[0] ||
			year != "" && !strings.HasPrefix(row.str("date"), year+"-") ||
			len(chambers) != 0 && row.str("chamber") != chambers[0] {
			continue
		}
		title := normalize(row.str("title"))
		if motion && !answerHas(title, "motion de censure") || article != "" && retirementVoteArticle.FindString(title) != article {
			continue
		}
		id := row.str("ballotId")
		if requestedID != "" && !strings.EqualFold(requestedID, id) ||
			len(number) != 0 && (number[2] != "" || !strings.HasSuffix(id, "-"+number[1])) {
			continue
		}
		matches = append(matches, row)
	}
	if len(matches) != 1 {
		if len(matches) > 1 {
			result.describe("ambigu", "scrutin_a_preciser", "Plusieurs scrutins sont reliés à cette mesure. Précisez une date ou le numéro officiel.")
		} else {
			result.describe("sans-resultat", "scrutin_non_relie", "Le dossier ne relie aucun scrutin nominatif à la proposition et aux critères demandés.")
		}
		return nil
	}
	row := matches[0]
	id, version, date := row.str("ballotId"), row.str("versionId"), row.str("date")
	var position struct{ Candidate, OfficialName, Choice string }
	var relation struct{ Relation, Context string }
	var rollCall struct{ Title, URL, Locator string }
	if !documentaryNodeID.MatchString(id) || !documentaryNodeID.MatchString(version) || !dayOK(date) ||
		json.Unmarshal(row["position"], &position) != nil || position.Candidate != person.ID || position.OfficialName == "" || position.Choice == "" ||
		json.Unmarshal(row["relation"], &relation) != nil || relation.Relation == "" || relation.Context == "" ||
		json.Unmarshal(row["rollCall"], &rollCall) != nil || rollCall.Locator == "" || answerDocumentURL(rollCall.URL) == "" {
		return invalidCorpus
	}
	source := answerSource{ID: id, Document: rollCall.Title, URL: rollCall.URL, Passage: rollCall.Locator}
	item := newAnswerItem(id, row.str("title"), row.str("url"))
	item.Person, item.Author, item.Date, item.Kind = person.ID, position.OfficialName, date, "scrutin"
	item.addSource(source)
	item.Facts = []answerFact{{Label: "Vote enregistré", Value: position.Choice, SourceID: id, URLSource: source.URL, SourcePassage: source.Passage}}
	item.Summary = relation.Context
	item.Relation = &answerRelation{ID: id, Qualification: relation.Relation, Justification: relation.Context,
		Status: "version-courante", CitedVersion: version, CurrentVersion: proposal.Version, VersionRule: "version-citee"}
	if version != proposal.Version {
		item.Relation.Status = "version-depassee"
		item.Summary += " Le rapprochement porte sur la version " + version + "."
	}
	result.Results = append(result.Results, item)
	result.finish(1, "Le registre nominatif établit le vote sur l’objet indiqué. La qualification du rapprochement figure avec le scrutin.")
	return nil
}

func (c *snapshot) retirementDossierLaw(result *documentaryAnswer, clause bundleClause) error {
	if outsideFrenchScope(clause.topic) || answerHas(clause.topic, "carriere longue", "carrieres longues", "regime special", "regimes speciaux", "fonction publique", "handicap", "inaptitude", "pension de reversion", "mayotte", "complementaire", "complementaires", "agirc", "arrco", "ircantec", "carsat alsace", "agricole", "independants") {
		result.describe("hors-perimetre", "regime_non_couvert", "Ce volet couvre le barème général français d’âge et de durée d’assurance.")
		return nil
	}
	dates := answerDates(clause.question)
	if len(dates) != 1 || !validAnswerDates(clause.question) {
		result.describe("ambigu", "date_effet_a_preciser", "Indiquez une seule date complète de prise d’effet de la pension.")
		return nil
	}
	date := dates[0]
	end := c.Meta.Edition
	if !dayOK(end) {
		end = c.Meta.Updated
	}
	if !dayOK(end) || date > end || date < retirementReform2023 {
		result.describe("hors-perimetre", "date_droit_non_documentee", "La date demandée dépasse l’intervalle couvert, du 1er septembre 2023 à l’édition documentaire.")
		return nil
	}
	birth := retirementBirth.FindAllStringSubmatch(withoutAnswerDates(clause.question, clause.topic), -1)
	if len(birth) != 1 {
		result.describe("ambigu", "generation_a_preciser", "Indiquez l’année de naissance. Pour les générations à cheval sur deux règles, précisez aussi le mois.")
		return nil
	}
	year := birth[0][2]
	cohort := year
	if month := strings.TrimSpace(birth[0][1]); month != "" {
		cohort = fmt.Sprintf("%s-%02d", year, slices.Index(answerMonths, month)+1)
	}
	if date < retirementTransition {
		retirementDossierPreviousLaw(result, date, cohort)
		return nil
	}
	data, err := c.economicScenarioData()
	if err != nil {
		return err
	}
	if data == nil || data.Retraites.EffectiveFrom != retirementTransition {
		result.describe("partiel", "collection_indisponible", "Le barème applicable à cette date manque dans cette édition.")
		return nil
	}
	if data.Retraites.cohortForBirth(cohort) == "" {
		result.describe("ambigu", "generation_a_preciser", "Le tableau commence en septembre 1961. Précisez le mois si l’année recouvre deux règles.")
		return nil
	}
	if err := data.Retraites.answer(result, economicScenarioArgs{births: []string{cohort}}); err != nil {
		return err
	}
	result.Explanation = "La date du " + date + " sert à sélectionner le barème général de la génération indiquée."
	for i := range result.Results[0].Facts {
		result.Results[0].Facts[i].Period = date
	}
	return nil
}

// Article 105 VI preserves the previous general age and duration thresholds
// for pensions taking effect before 1 September 2026.
func retirementDossierPreviousLaw(result *documentaryAnswer, date, cohort string) {
	if cohort < "1961-09" {
		result.describe("ambigu", "generation_a_preciser", "Le tableau commence en septembre 1961. Pour cette génération, précisez le mois.")
		return
	}
	year, _ := strconv.Atoi(cohort[:4])
	age := 62*12 + 3*min(year-1960, 8)
	quarters := [...]int{169, 169, 170, 171, 172}[min(year-1961, 4)]
	ageURL := "https://www.legifrance.gouv.fr/jorf/article_jo/JORFARTI000047625799"
	durationURL := "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000047452764/2024-01-17"
	transitionURL := "https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000053265456"
	item := newAnswerItem("retraite-regime-general-2023", "Barème général de la réforme de 2023", ageURL)
	item.Author, item.Status, item.Date, item.Kind = "Droit applicable", "Règle générale", retirementReform2023, "prise_effet_pension"
	item.Summary = "Barème pour les pensions prenant effet du 1er septembre 2023 au 31 août 2026. Pour 1961, ce barème couvre les naissances de septembre à décembre."
	item.addSource(answerSource{ID: "retraite-age-2023", Document: "Décret n° 2023-436 du 3 juin 2023 · article 1", URL: ageURL, Passage: "Article D. 161-2-1-9, 7° à 13°"})
	item.addSource(answerSource{ID: "retraite-duree-2023", Document: "Code de la sécurité sociale · L. 161-17-3", URL: durationURL, Passage: "Alinéas 3° à 6° et note d’application"})
	item.addSource(answerSource{ID: "retraite-transition-2026", Document: "Loi n° 2025-1403 du 30 décembre 2025 · article 105", URL: transitionURL, Passage: "VI · Date d’application aux pensions"})
	item.Facts = []answerFact{
		{Label: "Âge légal", Value: scenarioAge(age), Basis: cohort, Period: date, SourceID: "retraite-age-2023", URLSource: ageURL},
		{Label: "Durée requise pour le taux plein", Value: strconv.Itoa(quarters), Unit: "trimestres", Basis: cohort, Period: date, SourceID: "retraite-duree-2023", URLSource: durationURL},
	}
	result.Results = append(result.Results, item)
	result.finish(1, "La date du "+date+" sert à sélectionner le barème général de la génération indiquée.")
}
