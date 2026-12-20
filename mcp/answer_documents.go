package main

import (
	"cmp"
	"encoding/json"
	"net/url"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"
)

const answerSourceLimit = 6
const answerComparisonLimit = 6
const answerComparisonSupplementLimit = 3

func answerDocumentURL(raw string) string {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil {
		return ""
	}
	return u.String()
}

func answerPageURL(raw string) string {
	u, err := url.Parse(raw)
	if err != nil || u.User != nil {
		return ""
	}
	if u.Scheme == "https" && u.Host == "polradar.fr" {
		return u.String()
	}
	if !u.IsAbs() && u.Host == "" && strings.HasPrefix(u.Path, "/") && !strings.HasPrefix(u.Path, "//") && !strings.Contains(u.Path, "\\") {
		return site + u.String()
	}
	return ""
}

func answerText(s string, limit int) string {
	if utf8.RuneCountInString(s) <= limit {
		return s
	}
	return strings.TrimSpace(string([]rune(s)[:limit])) + "…"
}

func (c *snapshot) answerCitation(ref reference) answerSource {
	s := c.bySource[ref.SourceID]
	cited := c.cited(ref)
	v := answerSource{ID: s.ID, Document: s.Title, URL: answerDocumentURL(cited["url"].(string)), Passage: ref.Locator, Consultation: s.Checked}
	if s.Published != nil {
		v.Publication = *s.Published
	}
	if s.PublishedYear != nil {
		v.PublicationYear = *s.PublishedYear
	}
	if s.PublicationReference != nil {
		v.PublicationReference = *s.PublicationReference
	}
	return v
}

func (item *answerItem) addSource(source answerSource) {
	if source.ID != "" && source.URL != "" && source.Document != "" && len(item.Sources) < answerSourceLimit &&
		!slices.ContainsFunc(item.Sources, func(p answerSource) bool {
			return p.ID == source.ID && p.URL == source.URL && p.Passage == source.Passage
		}) {
		item.Sources = append(item.Sources, source)
	}
}

func (c *snapshot) measureAnswer(m measure) answerItem {
	item := newAnswerItem(m.ID, m.Title, measureURL(m.ID, 0))
	for _, v := range c.history[m.ID] {
		if v.Number == m.Revision {
			item.Version, item.URL = v.ID, measureURL(m.ID, v.Number)
			break
		}
	}
	item.Person = m.Candidate
	item.Summary, item.Author, item.Status = answerText(m.Description, 720), m.DisplayAuthor, m.Scope
	if dayOK(m.Checked) {
		item.Date, item.Kind = m.Checked, "consultation"
	}
	c.addMeasureEvidence(&item, m)
	return item
}

// Resolve fact citations against the full set before limiting the response.
// Otherwise a discarded passage can hide an ambiguity or leave a precise fact
// without the passage that supports it.
func (c *snapshot) addMeasureEvidence(item *answerItem, m measure) {
	sources := make([]answerSource, 0, len(m.SourceRefs))
	retain := func(fact answerFact, support answerSource) {
		if len(item.Facts) == answerFactLimit || slices.Contains(item.Facts, fact) {
			return
		}
		item.addSource(support)
		if slices.Contains(item.Sources, support) {
			item.Facts = append(item.Facts, fact)
		}
	}
	for _, ref := range m.SourceRefs {
		source := c.answerCitation(ref)
		if source.ID == "" || source.URL == "" || source.Document == "" {
			continue
		}
		sources = append(sources, source)
		if fact := ref.documentedFact(source.URL); fact != nil {
			retain(*fact, source)
		}
	}
	passageFacts := item.Facts
	for _, group := range [][]json.RawMessage{m.Metrics, m.Amounts} {
		for _, raw := range group {
			if len(item.Facts) == answerFactLimit {
				break
			}
			var value struct {
				Key, Label, Unit, Period, Basis, Condition string
				SourceID                                   string `json:"sourceId"`
				Value                                      json.Number
			}
			if json.Unmarshal(raw, &value) != nil || value.Value == "" || value.Label == "" {
				continue
			}
			fact := answerFact{Label: value.Label, Value: value.Value.String(), Unit: value.Unit, Period: value.Period, Basis: value.Basis, Condition: value.Condition, SourceID: value.SourceID}
			// A metric can display the same fact as an annotated passage.
			// Keep the passage's citation and any basis absent from the metric.
			if slices.ContainsFunc(passageFacts, func(proof answerFact) bool {
				return proof.SourceID == fact.SourceID && proof.Label == fact.Label &&
					proof.Value == fact.Value && proof.Unit == fact.Unit && proof.Period == fact.Period &&
					proof.Condition == fact.Condition && (fact.Basis == "" || proof.Basis == fact.Basis)
			}) {
				continue
			}
			at := slices.IndexFunc(sources, func(s answerSource) bool { return s.ID == value.SourceID })
			if at < 0 {
				continue
			}
			if binding, ok := metricPages[m.ID]; ok && binding.Source == fact.SourceID {
				resolved := false
				for _, src := range sources {
					if support, found := binding.match(m.Revision, value.Key, src); found {
						fact.URLSource, fact.SourcePassage = support.URL, support.Passage
						retain(fact, support)
						resolved = true
						break
					}
				}
				if resolved {
					continue
				}
			}
			fact.URLSource = answerFactURL(fact, sources)
			if fact.URLSource == "" {
				// The metric identifies the document, while several passages
				// remain possible. Cite the registered document URL.
				support := c.answerCitation(reference{SourceID: value.SourceID})
				fact.URLSource = support.URL
				retain(fact, support)
			} else {
				retain(fact, sources[at])
			}
		}
	}
	for _, source := range sources {
		item.addSource(source)
	}
}

func (c *snapshot) answerMeasureFunding(result *documentaryAnswer, m measure) {
	item := c.measureAnswer(m)
	if m.Financing != nil && *m.Financing != "" {
		item.Summary = answerText(*m.Financing, 720)
		result.Results = append(result.Results, item)
		result.finish(1, "Le financement et les montants éventuels reprennent la fiche et ses sources.")
		return
	}
	result.Results = append(result.Results, item)
	result.describe("partiel", "financement_non_documente", "La fiche et ses sources sont disponibles. Aucun financement précis n’y est renseigné.")
}

func (c *snapshot) answerSavingsHorizon(result *documentaryAnswer, person candidate) (bool, error) {
	rows, err := c.answerRecords("financements")
	if err != nil {
		return false, err
	}
	var selected, entry record
	for _, row := range rows {
		if row.str("candidate") != person.ID || row.str("relation") != "affectation" {
			continue
		}
		var budget record
		if json.Unmarshal(row["entry"], &budget) != nil {
			return false, invalidCorpus
		}
		if budget.str("kind") != "economie" {
			continue
		}
		if selected != nil {
			return false, nil
		}
		selected, entry = row, budget
	}
	period, horizon := entry.str("period"), entry.str("horizon")
	if selected == nil || period == "" || horizon == "" {
		return false, nil
	}
	href := answerPageURL(selected.str("page"))
	if href == "" {
		return false, invalidCorpus
	}
	item := newAnswerItem(selected.str("id"), selected.str("title"), href)
	item.Person = person.ID
	source := entry.str("source")
	item.addSource(c.answerCitation(reference{SourceID: source, Locator: entry.str("locator")}))
	if len(item.Sources) == 0 {
		return false, nil
	}
	var additional []string
	if raw := entry["additionalSources"]; raw != nil && json.Unmarshal(raw, &additional) != nil {
		return false, invalidCorpus
	}
	for _, id := range additional {
		if id != source {
			item.addSource(c.answerCitation(reference{SourceID: id}))
		}
	}
	item.Facts = append(item.Facts, answerFact{Label: "Périodicité des économies annoncées", Value: period, Period: horizon, SourceID: source})
	result.Coverage.URL = href
	result.Links = []answerLink{{"Consulter la fiche d’affectation", href}}
	result.Results = append(result.Results, item)
	result.finish(1, "La fiche d’affectation indique la périodicité et l’horizon des économies annoncées.")
	return true, nil
}

func (c *snapshot) versionMeasure(m measure, version edition) measure {
	s := version.Snapshot
	s.ID, s.Candidate, s.Theme, s.DisplayAuthor, s.Revision = m.ID, m.Candidate, m.Theme, version.Author, version.Number
	return s
}

func (c *snapshot) requestedMeasure(question string) (measure, bool) {
	for _, id := range answerID.FindAllString(strings.ToLower(question), -1) {
		if i, ok := c.byID[id]; ok {
			return c.Measures[i], true
		}
	}
	quote := answerQuote.FindAllStringSubmatch(question, -1)
	if len(quote) != 1 {
		return measure{}, false
	}
	title := normalize(quote[0][1] + quote[0][2])
	var selected measure
	for _, m := range c.Measures {
		if normalize(m.Title) == title {
			if selected.ID != "" {
				return measure{}, false
			}
			selected = m
		}
	}
	return selected, selected.ID != ""
}

func (c *snapshot) answerProposals(result *documentaryAnswer, question, topic string, people []candidate) error {
	if result.Intent == "proposition" {
		if len(people) == 0 && c.answerCollectiveFollowUp(result, question) {
			return nil
		}
		if collective, ok := collectiveProgrammeQuestion(topic); ok &&
			(len(people) == 0 || !c.collectiveProgrammeHasNamedCandidate(question)) {
			result.specificScope = true
			return c.answerCollectiveProgramme(result, question, collective)
		}
	}
	qualifier := ""
	var person candidate
	if result.Intent == "proposition" && len(people) == 1 && people[0].WithdrawnOn == "" {
		person = people[0]
		qualifier = programmeAuthorQualifier(topic)
	}
	if qualifier == "ambigu" {
		result.describe("ambigu", "auteur_a_preciser", "Précisez si vous cherchez une prise de position personnelle ou un document du parti.")
		return nil
	}
	if qualifier == "parti" && strings.Contains(person.Party, "·") {
		result.describe("ambigu", "parti_a_preciser", "Plusieurs formations sont associées à ce dossier. Précisez le nom du parti dont vous cherchez la proposition.")
		return nil
	}
	if m, ok := c.requestedMeasure(question); ok {
		if qualifier != "" && (m.Candidate != person.ID || !programmeAuthorMatches(m, person, qualifier)) {
			result.describe("sans-resultat", "attribution_non_documentee", "La fiche désignée ne correspond pas à l’attribution demandée.")
			return nil
		}
		result.Results = append(result.Results, c.measureAnswer(m))
		result.finish(1, "La fiche indique l’auteur et le passage qui documente cette proposition.")
		return nil
	}
	if result.Intent == "source" {
		for _, s := range c.Sources {
			if s.URL != "" && strings.Contains(question, s.URL) {
				item := newAnswerItem(s.ID, s.Title, site+"/sources/")
				item.addSource(c.answerCitation(reference{SourceID: s.ID}))
				result.Results = append(result.Results, item)
				result.finish(1, "Ce document figure dans le catalogue de Polradar. Les passages des fiches se consultent dans le corpus.")
				return nil
			}
		}
		if len(people) == 1 && c.answerProgrammeAnnualSchedule(result, people[0], topic) {
			return nil
		}
	}
	if person.ID != "" && qualifier != "parti" && c.answerRetirementTerms(result, person, topic) {
		return nil
	}
	if qualifier != "" {
		result.specificScope = true
		err := c.answerRefinedProgramme(result, person, programmeWords(naturalProgrammeTopic(topic, qualifier)), qualifier)
		result.qualifyProgrammeClaims(question, topic)
		return err
	}
	if person.ID != "" && c.answerInstitutionalProgramme(result, question, topic, person, nil) {
		return nil
	}
	if len(people) <= 1 && c.answerReviewedProgramme(result, question, topic, person, nil) {
		return nil
	}
	if person.ID != "" {
		if c.answerSchoolAssessmentLevels(result, person, question, topic) {
			return nil
		}
		c.answerProgrammeMetrics(result, person, topic)
		if len(result.Results) > 0 {
			result.qualifyProgrammeClaims(question, topic)
			return nil
		}
	}
	words := programmeWords(topic)
	if words == "" && len(people) != 1 || utf8.RuneCountInString(words) > 160 {
		result.describe("ambigu", "sujet_a_preciser", "Précisez le sujet, le nom de la candidature ou l’identifiant de la fiche.")
		return nil
	}
	if len(people) > 1 {
		result.describe("ambigu", "dossier_a_preciser", "Choisissez la candidature pour laquelle vous souhaitez retrouver le passage.")
		return nil
	}
	if len(people) == 1 && people[0].WithdrawnOn == "" {
		if found, err := c.answerCandidateQuestion(result, topic, people[0]); found || err != nil {
			result.qualifyProgrammeClaims(question, topic)
			return err
		}
	}
	if result.Intent == "proposition" && len(people) == 0 {
		key := programmeWords(answerQuestionKey(topic))
		if key == "nucleaire" || key == "nucleaires" {
			return c.answerUnspecifiedNuclear(result)
		}
	}
	if handled, err := c.answerProgrammeTopic(result, words, people); handled {
		return err
	}
	args := searchArgs{Query: words, Limit: answerLimit}
	if len(people) == 1 {
		args.Candidate = people[0].ID
		result.Coverage.Scope = "Fiches de campagne, de parti et d’orientation du dossier " + people[0].Name
	}
	if err := c.answerMatchedProposals(result, args); err != nil {
		return err
	}
	if result.qualifyProgrammeClaims(question, topic) {
		return nil
	}
	if person.ID == "" || result.State != "sans-resultat" {
		return nil
	}
	refinedTopic := naturalProgrammeTopic(topic, "")
	if refinedTopic != topic {
		if found, err := c.answerCandidateQuestion(result, refinedTopic, person); found || err != nil {
			return err
		}
		if refinedWords := programmeWords(refinedTopic); refinedWords != words {
			if err := c.answerRefinedProgramme(result, person, refinedWords, ""); err != nil || result.State != "sans-resultat" {
				return err
			}
		}
	}
	c.answerProgrammePassage(result, person, topic)
	if result.State == "sans-resultat" {
		c.answerRelatedPersonalPassages(result, person, refinedTopic)
	}
	return nil
}

func (c *snapshot) answerUnspecifiedNuclear(result *documentaryAnswer) error {
	if err := c.answerMatchedProposals(result, searchArgs{Query: "nucleaire", Limit: answerLimit}); err != nil {
		return err
	}
	result.Title = "Propositions sur le nucléaire"
	result.Coverage.Scope = "Fiches courantes retrouvées pour le nucléaire, dont la production d’électricité et la dissuasion militaire"
	result.Explanation = "Cherchez-vous la production d’électricité nucléaire ou la dissuasion militaire ? L’aperçu couvre les deux sujets, par proximité avec le mot-clé."
	result.Links = append(result.Links,
		answerLink{"Production d’électricité nucléaire", site + "/questions/climat-production-nucleaire/"},
		answerLink{"Dissuasion nucléaire et moyens de défense", site + "/questions/europe-defense-moyens/"})
	result.Clarifications = []answerLink{
		{"Production d’électricité nucléaire", searchQuestionURL("Quelles propositions sur l’électricité nucléaire ?")},
		{"Dissuasion militaire", searchQuestionURL("Quelles propositions sur la dissuasion nucléaire ?")},
	}
	result.Coverage.URL = site + "/recherche/#" + url.Values{"q": {"nucléaire"}}.Encode()
	result.Links[0] = answerLink{"Élargir la recherche sur le nucléaire", result.Coverage.URL}
	return nil
}

func (c *snapshot) answerMatchedProposals(result *documentaryAnswer, args searchArgs) error {
	data, _, err := c.matchMeasures(args)
	if err != nil {
		return err
	}
	page := data.(map[string]any)
	for _, row := range page["resultats"].([]map[string]any) {
		m := c.Measures[c.byID[row["id"].(string)]]
		result.Results = append(result.Results, c.measureAnswer(m))
	}
	result.finish(page["total"].(int), "Chaque fiche indique le document et le passage qui l’étayent.")
	return nil
}

// Titles and identifiers are public editorial data. A tied match requires a
// choice from the reader rather than an arbitrary selection by candidate.
func answerTopicScore(terms []string, id, title string) int {
	score := 0
	name := normalize(title)
	keys := indexedTerms(id + " " + title)
	for _, term := range terms {
		if keys[term] {
			score++
			if answerHas(name, term) {
				score++
			}
		}
	}
	return score
}

func answerChoose(rows []record, topic string) []record {
	best := 0
	selected := []record{}
	terms := answerTerms(topic)
	for _, row := range rows {
		id, title := row.str("id"), row.str("title")
		if id == "" || title == "" {
			continue
		}
		score := answerTopicScore(terms, id, title)
		if answerHas(topic, normalize(id), normalize(title)) {
			score += 100
		}
		if score == 0 || score < best {
			continue
		}
		if score > best {
			best = score
			selected = nil
		}
		selected = append(selected, row)
	}
	return selected
}

type answerComparisonCoverage struct {
	Requested       *int `json:"candidaturesDemandees"`
	Identified      int  `json:"candidaturesIdentifiees"`
	Processed       int  `json:"candidaturesTraitees"`
	WithPosition    int  `json:"avecPosition"`
	WithoutPosition int  `json:"sansPosition"`
	ContextOnly     int  `json:"complementsSeuls"`
	Omitted         int  `json:"resultatsTronques"`
}

type answerComparisonSupplement struct {
	ID       string          `json:"id"`
	Version  string          `json:"versionId"`
	Title    string          `json:"titre"`
	URL      string          `json:"url"`
	Author   string          `json:"auteur"`
	Scope    string          `json:"statut"`
	Summary  string          `json:"resume"`
	Source   *answerSource   `json:"source,omitempty"`
	Relation *answerRelation `json:"relation,omitempty"`
}

type answerCandidateComparison struct {
	State       string                       `json:"etat"`
	Positions   int                          `json:"nombrePositions"`
	Complements int                          `json:"nombreComplements"`
	Omitted     int                          `json:"resultatsTronques"`
	URL         string                       `json:"url"`
	Supplements []answerComparisonSupplement `json:"supplementaires"`
}

var (
	comparisonSentence  = regexp.MustCompile(`(?i)^(?:compare(?:r|z)?|comparaison (?:entre|de)|comparatif (?:entre|de)) (.+?) (?:sur|concernant|à propos de) (.+)$`)
	comparisonSeparator = regexp.MustCompile(`(?i)[,;]| et | & `)
)

// Count a distinct, explicit enumeration. Other phrasings keep the requested
// count unknown. The selection only retains names resolved from the corpus.
func (c *snapshot) comparisonSelection(question string) ([]candidate, *int, string) {
	match := comparisonSentence.FindStringSubmatch(strings.Join(strings.Fields(question), " "))
	if match == nil {
		return nil, nil, ""
	}
	parts := comparisonSeparator.Split(match[1], -1)
	if len(parts) < 2 {
		return nil, nil, ""
	}
	identified := []candidate{}
	names := map[string]bool{}
	for _, entry := range parts {
		name := strings.TrimPrefix(normalize(entry), "et ")
		for _, prefix := range []string{"les objectifs de ", "les engagements de ", "les propositions de ", "les positions de ", "les mesures de "} {
			name = strings.TrimPrefix(name, prefix)
		}
		if name == "" {
			continue
		}
		matches, residual := c.answerCandidates(name)
		// In « les positions de A et de B », the preposition can recur.
		// Resolve the full name first in case the same words belong to it.
		if len(matches) != 1 || residual != "" {
			for _, prefix := range []string{"de ", "d "} {
				if candidateName, ok := strings.CutPrefix(name, prefix); ok {
					matches, residual = c.answerCandidates(candidateName)
					break
				}
			}
		}
		if len(matches) != 1 || residual != "" {
			names["non-identifie:"+name] = true
			continue
		}
		person := matches[0]
		if !names[person.ID] {
			identified = append(identified, person)
			names[person.ID] = true
		}
	}
	count := len(names)
	return identified, &count, normalize(match[2])
}

func (c *snapshot) answerComparison(result *documentaryAnswer, topic string, people []candidate, question string) error {
	explicit, requested, subject := c.comparisonSelection(question)
	if requested != nil {
		people, topic = explicit, subject
	} else if len(people) == 2 {
		if handled, err := c.answerSeparateProposals(result, question); handled || err != nil {
			return err
		}
	}
	coverage := &answerComparisonCoverage{Requested: requested, Identified: len(people)}
	result.Coverage.Comparison = coverage
	result.Coverage.Limit = answerComparisonLimit
	if len(people) < 2 || len(people) > answerComparisonLimit ||
		requested != nil && *requested > answerComparisonLimit || len(answerTerms(topic)) == 0 {
		result.describe("ambigu", "comparaison_a_preciser", "Indiquez un sujet et les deux à six candidatures à comparer.")
		return nil
	}
	if housingSupplyScope(topic, people) && (requested == nil || *requested == len(people)) {
		if handled, err := c.answerHousingScope(result, people); handled || err != nil {
			return err
		}
	}
	d, err := c.dossiers()
	if err != nil {
		return err
	}
	var selected []record
	if exact := d.questionIndex[answerQuestionKey(topic)]; exact != nil {
		selected = []record{exact}
	} else if encryption := comparisonEncryptionSubject(topic, d.questionIndex); len(encryption) != 0 {
		selected = encryption
	} else {
		selected = answerChoose(d.Questions, topic)
	}
	if len(selected) != 1 {
		result.describe("ambigu", "question_comparative_a_preciser", "Choisissez une question documentée dans le comparateur.")
		for _, q := range selected[:min(len(selected), answerLimit)] {
			if href := answerPageURL(q.str("url")); href != "" {
				result.Links = append(result.Links, answerLink{q.str("title"), href})
			}
		}
		return nil
	}
	q := selected[0]
	ids := make([]string, len(people))
	for i, person := range people {
		ids[i] = person.ID
	}
	result.Title = q.str("title")
	result.Links = append(result.Links, answerLink{"Retrouver cette sélection dans le comparateur", comparisonURL(ids, q.str("id"), "")})
	// The question page is a canonical entry independent of client state.
	if href := answerPageURL(q.str("url")); href != "" {
		result.Coverage.URL = href
		result.Links = append(result.Links, answerLink{"Lire la question et toutes ses positions", href})
	}
	result.Links = append(result.Links, answerLink{"Ouvrir cette sélection dans la même édition", comparisonURL(ids, q.str("id"), c.commit)})
	claim := requestedProgrammeClaim(question, topic)
	rows, err := c.answerComparisonRows(q.str("id"), ids)
	if err != nil {
		return err
	}
	otherPositions := false
	outdated := false
	unqualified := false
	for i, row := range rows {
		response, _ := row["reponse"].(record)
		item, err := c.answerComparisonCandidate(q.str("id"), result.Coverage.URL, people[i], response, claim)
		if err != nil {
			return err
		}
		detail := item.Comparison
		coverage.Processed++
		coverage.Omitted += detail.Omitted
		if detail.Positions > 0 {
			coverage.WithPosition++
			unqualified = unqualified || item.Relation == nil
		} else {
			coverage.WithoutPosition++
			if detail.Complements > 0 {
				coverage.ContextOnly++
			}
		}
		otherPositions = otherPositions || detail.Positions+detail.Complements > 1
		outdated = outdated || item.Relation != nil && item.Relation.Status == "version-depassee"
		for _, supplement := range detail.Supplements {
			unqualified = unqualified || supplement.Relation == nil
			outdated = outdated || supplement.Relation != nil && supplement.Relation.Status == "version-depassee"
		}
		result.Results = append(result.Results, item)
	}
	result.finish(len(people), "Les positions restent rattachées à la question et à l’auteur du passage cité.")
	switch {
	case requested != nil && *requested != len(people):
		result.describe("partiel", "candidatures_non_identifiees", "Certaines candidatures demandées restent à préciser. Les dossiers identifiés sont présentés ci-dessous.")
	case coverage.Omitted > 0:
		result.describe("partiel", "comparaison_tronquee", "Le nombre de passages affichés est limité. Le lien de chaque dossier donne les positions et compléments supplémentaires.")
	case unqualified:
		result.describe("partiel", "qualification_relation_indisponible", "Cette édition fournit les passages cités. La qualification des liens en réponse ou complément reste indisponible pour cette édition.")
	case coverage.WithoutPosition > 0:
		result.describe("partiel", "positions_non_documentees", "La grille indique les réponses documentées. Les propositions de contexte portent la mention « complément ».")
	case outdated:
		result.describe("partiel", "version_depassee", "Certains passages citent une version antérieure. Le lien vers chaque version courante permet de vérifier les précisions apportées depuis la citation.")
	case otherPositions:
		result.describe("partiel", "autres_positions", "Les passages supplémentaires sont résumés. La page de la question donne les positions, les conditions et les sources complètes.")
	case requested == nil:
		result.describe("partiel", "selection_non_confirmee", "La comparaison présente les candidatures identifiées dans la question. Une liste explicite permet de confirmer la sélection.")
	}
	if q.str("id") == "retraites-conditions-depart" && c.contract.major("indicateurs-documentaires") == dataMajor {
		return c.attachComparisonIndicators(result)
	}
	return nil
}

func (c *snapshot) answerComparisonRows(question string, ids []string) ([]map[string]any, error) {
	rows := make([]map[string]any, 0, len(ids))
	for offset := 0; offset < len(ids); {
		data, _, err := c.compare(compareArgs{Question: question, Candidates: ids, pageArgs: pageArgs{Offset: offset, ExpectedRevision: c.commit}})
		if err != nil {
			return nil, err
		}
		page := data.(map[string]any)
		part, ok := page["resultats"].([]map[string]any)
		if !ok || len(part) == 0 || len(part) > len(ids)-offset || page["total"] != len(ids) {
			return nil, invalidCorpus
		}
		for i, row := range part {
			if row["candidate"] != ids[offset+i] {
				return nil, invalidCorpus
			}
		}
		rows = append(rows, part...)
		offset += len(part)
		next, ok := page["suivant"].(*int)
		if !ok || next == nil && offset != len(ids) || next != nil && (*next != offset || offset >= len(ids)) {
			return nil, invalidCorpus
		}
	}
	return rows, nil
}

func (c *snapshot) answerComparisonCandidate(question, href string, person candidate, response record, claim programmeClaim) (answerItem, error) {
	positions, err := c.answerComparisonPositions(question, person, "reponse", response["positions"])
	if err != nil {
		return answerItem{}, err
	}
	complements, err := c.answerComparisonPositions(question, person, "complement", response["complements"])
	if err != nil {
		return answerItem{}, err
	}
	if claim.required() {
		positions = slices.DeleteFunc(positions, func(item answerItem) bool { return !claim.supports(item) })
		// Complementary material does not prove a specific assertion.
		complements = nil
	}
	detail := &answerCandidateComparison{
		State: "non-documente", Positions: len(positions), Complements: len(complements),
		URL: href + "#couverture", Supplements: []answerComparisonSupplement{},
	}
	item := newAnswerItem(person.ID, person.Name, detail.URL)
	item.Person, item.Status, item.Summary = person.ID, "non-documente", "Aucun passage correspondant n’est documenté ici pour ce dossier."
	var extra []answerItem
	switch {
	case len(positions) != 0:
		item, detail.State = positions[0], "position"
		positionLimit := answerComparisonSupplementLimit
		if len(complements) != 0 {
			positionLimit--
		}
		extra = append(extra, positions[1:min(len(positions), 1+positionLimit)]...)
		extra = append(extra, complements[:min(len(complements), answerComparisonSupplementLimit-len(extra))]...)
	case len(complements) != 0:
		item, detail.State = complements[0], "complement-seul"
		extra = complements[1:min(len(complements), 1+answerComparisonSupplementLimit)]
	}
	if detail.State != "non-documente" {
		detail.URL = href + "#candidat-" + person.ID
		detail.Omitted = detail.Positions + detail.Complements - 1 - len(extra)
	}
	for _, v := range extra {
		supplement := answerComparisonSupplement{
			ID: v.ID, Version: v.Version, Title: v.Title, URL: v.URL, Author: v.Author, Scope: v.Status,
			Summary: answerText(v.Summary, 360), Relation: v.Relation,
		}
		if len(v.Sources) != 0 {
			supplement.Source = &v.Sources[0]
		}
		detail.Supplements = append(detail.Supplements, supplement)
	}
	item.Comparison = detail
	return item, nil
}

func (c *snapshot) answerComparisonPositions(question string, person candidate, role string, raw json.RawMessage) ([]answerItem, error) {
	if raw == nil {
		return nil, nil
	}
	var rows []record
	if json.Unmarshal(raw, &rows) != nil {
		return nil, invalidCorpus
	}
	items := make([]answerItem, 0, len(rows))
	for _, row := range rows {
		item, err := c.answerQuestionPosition(question, person.ID, person.Name, role, row)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	// Prefer a current citation and the most direct type of attribution.
	// Stable version identifiers only break ties among equally qualified documents.
	priority := func(item answerItem) int {
		rank := 0
		if item.Relation != nil && item.Relation.Status == "version-courante" {
			rank += 4
		}
		switch item.Status {
		case "campagne":
			rank += 3
		case "parti":
			rank += 2
		case "orientation":
			rank++
		}
		return rank
	}
	slices.SortFunc(items, func(left, right answerItem) int {
		if difference := cmp.Compare(priority(right), priority(left)); difference != 0 {
			return difference
		}
		return cmp.Compare(left.Version, right.Version)
	})
	return items, nil
}

func (c *snapshot) answerQuestionPosition(question, candidateID, name, qualification string, position record) (answerItem, error) {
	index, ok := c.byID[position.str("measureId")]
	if !ok || c.Measures[index].Candidate != candidateID {
		return answerItem{}, invalidCorpus
	}
	m := c.Measures[index]
	history := c.history[m.ID]
	version, ok := findAnswerEdition(history, position.str("versionId"))
	if !ok {
		return answerItem{}, invalidCorpus
	}
	versioned := c.versionMeasure(m, version)
	// Use the passages curated for this question. The complete measure can
	// include other references, for example a secondary report.
	if raw := position["sources"]; raw != nil {
		var cited []struct{ ID, URL, Locator string }
		if json.Unmarshal(raw, &cited) != nil || len(cited) == 0 {
			return answerItem{}, invalidCorpus
		}
		selected := make([]reference, 0, len(cited))
		for _, evidence := range cited {
			at := slices.IndexFunc(versioned.SourceRefs, func(ref reference) bool {
				return ref.SourceID == evidence.ID && ref.Locator == evidence.Locator &&
					c.cited(ref)["url"] == evidence.URL
			})
			if at < 0 {
				return answerItem{}, invalidCorpus
			}
			selected = append(selected, versioned.SourceRefs[at])
		}
		versioned.SourceRefs = selected
	}
	item := c.measureAnswer(versioned)
	titlePrefix := name
	if item.Author != "" && item.Author != name {
		titlePrefix = "Dossier de " + name + " · " + item.Author
	}
	item.Title = titlePrefix + " · " + position.str("title")
	item.Summary = answerText(position.str("description"), 720)
	if raw := position["relation"]; raw != nil {
		var relation answerRelation
		expectStatus := "version-courante"
		current := history[len(history)-1]
		if m.Revision != version.Number {
			expectStatus = "version-depassee"
		}
		if json.Unmarshal(raw, &relation) != nil || relation.Qualification != qualification ||
			relation.ID != "question-proposition:"+question+":"+version.ID ||
			relation.CitedVersion != version.ID || relation.CurrentVersion != current.ID ||
			relation.VersionRule != "version-citee" || relation.Status != expectStatus || strings.TrimSpace(relation.Justification) == "" {
			return answerItem{}, invalidCorpus
		}
		if expectStatus == "version-depassee" {
			relation.CitedObserved, relation.CurrentObserved = version.Observed, current.Observed
		}
		item.Relation = &relation
	} else if qualification == "complement" {
		return answerItem{}, invalidCorpus
	}
	return item, nil
}

func findAnswerEdition(versions []edition, id string) (edition, bool) {
	for _, v := range versions {
		if v.ID == id {
			return v, true
		}
	}
	return edition{}, false
}

func (c *snapshot) answerHistory(result *documentaryAnswer, question, topic string, people []candidate) error {
	if m, ok := c.requestedMeasure(question); ok {
		list := c.history[m.ID]
		n := 0
		if match := answerVersion.FindStringSubmatch(strings.ToLower(question)); match != nil {
			n, _ = strconv.Atoi(match[1])
		} else {
			text := normalize(question)
			switch {
			case answerHas(text, "premiere version"):
				n = 1
			case answerHas(text, "deuxieme version", "seconde version"):
				n = 2
			case answerHas(text, "troisieme version"):
				n = 3
			}
		}
		total := 0
		for i := len(list) - 1; i >= 0; i-- {
			v := list[i]
			if n != 0 && n != v.Number {
				continue
			}
			total++
			if len(result.Results) < answerLimit {
				item := c.measureAnswer(c.versionMeasure(m, v))
				item.Title = "Version " + strconv.Itoa(v.Number) + " · " + item.Title
				item.Date, item.Kind = v.Observed, "observation"
				result.Results = append(result.Results, item)
			}
		}
		result.Coverage.Scope = "Versions conservées pour la fiche"
		result.finish(total, "La version citée reprend le texte et les références de l’édition documentaire correspondante.")
		return nil
	}
	dates := answerDates(question)
	if len(dates) == 0 || len(people) > 1 {
		result.describe("ambigu", "periode_a_preciser", "Indiquez une période avec des dates ou l’identifiant d’une fiche à examiner.")
		return nil
	}
	words := strings.Join(answerTerms(topic), " ")
	// Keep unsupported topic filters visible through the full archive instead
	// of returning revisions from unrelated subjects.
	args := changeArgs{Kind: "programme", DateBasis: "observation", From: dates[0], To: dates[len(dates)-1]}
	for _, subject := range c.Themes {
		if answerHas(words, normalize(subject.ID), normalize(subject.Label)) {
			if args.Theme != "" {
				result.describe("ambigu", "theme_historique_a_preciser", "Sélectionnez un seul thème pour examiner ses changements dans la période.")
				return nil
			}
			args.Theme = subject.ID
		}
	}
	recognized := "changement changements change changes programme programmes evolution evolutions archives version versions cette semaine quels entre jour du au et depuis corrections correction en enregistre derniers dernier annee ont"
	remaining := normalize(topic)
	for _, date := range dates {
		remaining = strings.ReplaceAll(remaining, normalize(date), " ")
	}
	for _, match := range answerLongDate.FindAllString(normalize(question), -1) {
		remaining = strings.ReplaceAll(remaining, match, " ")
	}
	if args.Theme == "" {
		for _, term := range answerTerms(remaining) {
			if !answerHas(recognized, term) {
				result.describe("partiel", "theme_historique_a_preciser", "L’historique est indexé par période, candidature et thème. Sélectionnez un thème du corpus dans la rubrique.")
				return nil
			}
		}
	}
	if len(people) == 1 {
		args.Candidate = people[0].ID
	}
	if answerHas(normalize(question), "depuis") && len(dates) == 1 {
		args.To = ""
	}
	if answerHas(normalize(question), "corrections", "correction") {
		args.Kind = "correction"
	}
	data, _, err := c.changes(args)
	if err != nil {
		return err
	}
	page := data.(map[string]any)
	for _, row := range page["resultats"].([]any) {
		if len(result.Results) >= answerLimit {
			break
		}
		value, ok := row.(map[string]any)
		if !ok {
			return invalidCorpus
		}
		id := answerString(value, "versionId")
		suffix := strings.LastIndex(id, "-v")
		if suffix < 0 {
			continue
		}
		measureID := id[:suffix]
		index, ok := c.byID[measureID]
		if !ok {
			continue
		}
		v, ok := findAnswerEdition(c.history[measureID], id)
		if !ok {
			continue
		}
		item := c.measureAnswer(c.versionMeasure(c.Measures[index], v))
		item.Date, item.Kind = answerString(value, "dateFiltre"), "observation"
		result.Results = append(result.Results, item)
	}
	result.finish(page["total"].(int), "Les dates correspondent à l’observation des changements dans le corpus.")
	return nil
}

func answerString(row map[string]any, field string) string {
	value, _ := row[field].(string)
	return value
}

func (c *snapshot) answerRecords(collection string) ([]record, error) {
	def := collections[collection]
	if def.file == "" {
		return nil, invalidCorpus
	}
	if err := c.contract.check(collection); err != nil {
		return nil, err
	}
	if indexedCollection(collection) {
		data, err := c.publishedCollection(collection, def, answerCollectionLimit)
		if err != nil {
			return nil, err
		}
		return data.rows, nil
	}
	var raw map[string]json.RawMessage
	var rows []record
	if readData(filepath.Join(c.root, "api", def.file), answerCollectionLimit, &raw) != nil || json.Unmarshal(raw[def.key], &rows) != nil || rows == nil {
		return nil, invalidCorpus
	}
	return rows, nil
}

func (c *snapshot) answerLaw(result *documentaryAnswer, topic string) error {
	rows, err := c.answerRecords("droit")
	if err != nil {
		return err
	}
	for _, phrase := range []string{"droit en vigueur", "regles en vigueur", "autorise par la loi"} {
		topic = strings.ReplaceAll(topic, phrase, " ")
	}
	topic = strings.Join(strings.Fields(topic), " ")
	selected := answerChoose(rows, topic)
	if len(selected) == 0 {
		result.describe("hors-perimetre", "droit_non_documente", "Aucun dossier de droit en vigueur ne correspond à cette question dans le corpus.")
		return nil
	}
	if len(selected) == 1 && selected[0].str("id") == "retraite-regime-general" {
		if href := answerPageURL(selected[0].str("page")); href != "" {
			result.Coverage.URL = href
			result.Links = nil
		}
	}
	if len(selected) > 1 || !answerLegalTopicMatches(topic, selected[0]) {
		result.describe("ambigu", "contexte_juridique_a_preciser", "Précisez le dispositif juridique à examiner.")
		for _, row := range selected[:min(len(selected), answerLimit)] {
			if href := answerPageURL(row.str("page")); href != "" {
				result.Links = append(result.Links, answerLink{row.str("title"), href})
			}
		}
		return nil
	}
	row := selected[0]
	path := answerPageURL(row.str("page"))
	result.Title = row.str("title")
	if path != "" {
		result.Coverage.URL = path
		result.Links = append(result.Links, answerLink{"Lire le dossier et ses limites", path})
	}
	var rules []lawRule
	if json.Unmarshal(row["rules"], &rules) != nil || len(rules) == 0 {
		result.describe("partiel", "regles_a_consulter", "La rubrique renvoie vers les règles, exceptions et références applicables.")
		return nil
	}
	limit := answerLimit
	if answerHas(topic, "premier article", "article cite en premier", "en premier") {
		limit = 1
	}
	selectFact := lawDossierFact(topic)
	for i, rule := range rules[:min(len(rules), limit)] {
		item := c.lawRuleEvidence(row.str("id")+"-"+strconv.Itoa(i+1), row, rule, selectFact, true)
		result.Results = append(result.Results, item)
	}
	total := len(rules)
	if limit == 1 {
		total = 1
	}
	result.finish(total, "Les références sont présentées dans l’ordre du dossier de droit en vigueur.")
	return nil
}

func answerLegalTopicMatches(topic string, row record) bool {
	terms := indexedTerms(row.str("id") + " " + row.str("title"))
	if row.str("id") == "retraite-regime-general" {
		return !slices.ContainsFunc(answerTerms(topic), func(term string) bool {
			return !terms[term] && !answerHas("depart droit droits ouverture france francais", term)
		})
	}
	return !slices.ContainsFunc(answerTerms(topic), func(term string) bool {
		return !terms[term] && !answerHas("qui article lcen premier regle regles legal legale loi legislation applicable autorise autorisation usage utilisation utiliser a t il possible", term)
	})
}

func asksPublishedVerificationValue(text string) bool {
	return answerHas(text, "declaration", "affirmation") &&
		answerHas(text, "taux officiel", "chiffre officiel", "montant officiel", "valeur officielle", "chiffre publie", "valeur publiee")
}

func (c *snapshot) answerVerification(result *documentaryAnswer, question string) error {
	rows, err := c.answerRecords("verifications")
	if err != nil {
		return err
	}
	text := normalize(question)
	observedOnly := asksPublishedVerificationValue(text)
	var selected []record
	for _, row := range rows {
		if answerHas(text, normalize(row.str("quote")), normalize(row.str("id"))) {
			selected = append(selected, row)
		}
	}
	if len(selected) == 0 && observedOnly {
		// Resolve the speaker and subject before surfacing a value. Natural wording
		// can locate a published check, but it cannot create a new verification.
		terms := answerTerms(text)
		terms = slices.DeleteFunc(terms, func(term string) bool {
			return answerHas("declaration affirmation taux chiffre montant valeur officiel officielle affiche publiee", term)
		})
		for _, row := range rows {
			name, _, _ := strings.Cut(row.str("speaker"), " · ")
			if !answerHas(text, normalize(name)) {
				continue
			}
			keys := indexedTerms(name + " " + row.str("title") + " " + row.str("period"))
			if slices.ContainsFunc(terms, func(term string) bool { return !keys[term] }) {
				continue
			}
			subject, speaker := indexedTerms(row.str("title")), indexedTerms(name)
			if slices.ContainsFunc(terms, func(term string) bool { return subject[term] && !speaker[term] }) {
				selected = append(selected, row)
			}
		}
	}
	if len(selected) == 0 && !observedOnly {
		selected = c.answerVerificationParaphrase(rows, question)
	}
	if len(selected) > 1 {
		result.describe("ambigu", "declaration_a_preciser", "Plusieurs relevés correspondent. Indiquez la déclaration ou son identifiant.")
		return nil
	}
	if len(selected) == 0 {
		result.describe("hors-perimetre", "affirmation_non_examinee", "Aucune vérification publiée ne correspond à cette formulation. Donnez l’identifiant d’une vérification ou la déclaration exacte.")
		return nil
	}
	item := verificationAnswerItem(selected[0], result.Coverage.URL, observedOnly)
	result.Results = append(result.Results, item)
	result.finish(1, "Cette déclaration a fait l’objet d’un rapprochement documenté. Le périmètre et les sources figurent dans la fiche.")
	if observedOnly && len(item.Facts) == 0 {
		result.describe("partiel", "valeur_officielle_indisponible", "Le relevé est identifié. La valeur officielle ou sa source manque dans cette édition.")
	}
	return nil
}

func verificationAnswerItem(row record, page string, observedOnly bool) answerItem {
	id := row.str("id")
	item := newAnswerItem(id, row.str("title"), page)
	item.Summary, item.Author, item.Status = answerText(row.str("context"), 720), row.str("speaker"), row.str("assessment")
	item.Date, item.Kind = row.str("date"), "publication"
	for _, key := range []string{"statement", "reference"} {
		var ref record
		if json.Unmarshal(row[key], &ref) != nil {
			continue
		}
		source := answerSource{ID: id + "-" + key, Document: ref.str("title"), URL: answerDocumentURL(ref.str("url")), Publication: ref.str("date"), Passage: row.str("period")}
		if key == "statement" {
			source.Passage = row.str("quote")
		}
		item.addSource(source)
	}
	if len(item.Sources) == 2 {
		if value := row.str("claimed"); value != "" && !observedOnly {
			item.Facts = append(item.Facts, declaredVerificationFact(row, value))
		}
		if value := row.str("observed"); value != "" {
			item.Facts = append(item.Facts, answerFact{Label: "Valeur publiée", Value: value, Unit: row.str("unit"), Period: row.str("period"), SourceID: id + "-reference"})
		}
	}
	return item
}
