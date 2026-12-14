package main

import (
	"context"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

var (
	unspecifiedQuantity   = regexp.MustCompile(`\b(?:ne (?:chiffre|quantifie) pas (?:le|ce|son) (seuil|montant|cout|taux|plafond)|(?:le |ce |son )(seuil|montant|cout|taux|plafond) (?:n est pas chiffre|reste non chiffre))\b`)
	quantitativeThreshold = regexp.MustCompile(`\b(?:seuil|minim(?:um|al|ale)|plancher|quorum)\b`)
	answerEditionPrefix   = regexp.MustCompile(`^(?:dans |selon |pour )?l edition (?:de polradar )?du (` + answerAsOfCalendar + `) `)
	wageFactor            = regexp.MustCompile(`\b(?:payer|paye[er]?s?|payant|remunerer|remunere[er]?s?|remunerant) (double|triple)\b`)
)

// Rank by subject before inspecting whether a fiche contains the desired
// answer. A weaker document cannot win simply because it has a number.
func (c *snapshot) uniquePersonMeasure(person candidate, topic string, archives bool) (measure, bool) {
	terms := tokenSet(retrievalTerms(topic))
	best := 0
	titles := map[string]int{}
	var selected measure
	for _, index := range c.searchIndex.candidates[person.ID] {
		m := c.Measures[index]
		if archives {
			if m.DisplayAuthor != person.Name || (m.Scope != "archive" && (person.WithdrawnOn == "" || m.Scope != "campagne")) {
				continue
			}
		} else if !programmeAuthorMatches(m, person, "personnel") {
			continue
		}
		score := 0
		for term := range tokenSet(retrievalTerms(m.Title)) {
			if programmePassageTerm(terms, term) {
				score++
			}
		}
		if score < 2 {
			continue
		}
		titles[normalize(m.Title)]++
		context := m.Description
		if len(m.SourceRefs) == 1 {
			context += " " + m.SourceRefs[0].Locator
		}
		overlap := 0
		for term := range tokenSet(retrievalTerms(context)) {
			if programmePassageTerm(terms, term) {
				overlap++
			}
		}
		score = 2*score + overlap
		if score < best {
			continue
		}
		if score == best {
			selected = measure{}
			continue
		}
		best, selected = score, m
	}
	return selected, selected.ID != "" && titles[normalize(selected.Title)] == 1
}

// Both the subject and the uniquely attributed passage must match. A failed
// search or a blank field is never evidence that a document omits a number.
func (c *snapshot) documentedQuantityGap(result *documentaryAnswer, person candidate, question, topic string) {
	if result.State != "sans-resultat" || len(result.Results) != 0 || result.Absence != nil || person.WithdrawnOn != "" ||
		!answerHas(topic, "combien", "quel seuil", "quel montant", "quel plafond", "quel taux", "quel cout", "est il chiffre", "est elle chiffree") ||
		len(answerDates(question)) != 0 || answerYear.MatchString(question) || asksRetrievalArchive(topic) ||
		answerHas(topic, "parti", "coalition", "autre", "sauf", "uniquement", "si", "en cas de", "a condition", "contre budget") {
		return
	}
	selected, ok := c.uniquePersonMeasure(person, topic, false)
	if !ok || len(selected.SourceRefs) != 1 || selected.SourceRefs[0].Fact != nil || len(selected.Metrics)+len(selected.Amounts) > 0 {
		return
	}
	matches := unspecifiedQuantity.FindAllStringSubmatch(normalize(selected.Description), 2)
	if len(matches) != 1 {
		return
	}
	dimension := matches[0][1] + matches[0][2]
	if !answerHas(topic, dimension) && !(dimension == "seuil" && quantitativeThreshold.MatchString(topic)) {
		return
	}
	source := c.answerCitation(selected.SourceRefs[0])
	if source.URL == "" || source.Passage == "" {
		return
	}
	labels := map[string]string{"seuil": "Seuil", "montant": "Montant", "cout": "Coût", "taux": "Taux", "plafond": "Plafond"}
	result.citeAbsence("document", labels[dimension]+" non chiffré", source.URL)
	result.Coverage.URL = measureURL(selected.ID, selected.Revision)
	result.Links = append(result.Links, answerLink{source.Document, source.URL})
	result.describe("sans-resultat", "precision_absente_du_document", selected.Description)
}

// A text fragment records the words selected in the cited original. Derive a
// multiplier only when those words and the editorial title agree.
func archivedPayFactor(title string, ref reference) string {
	raw, ok := strings.CutPrefix(ref.Fragment, ":~:text=")
	if !ok || strings.ContainsAny(raw, ",&") {
		return ""
	}
	passage, err := url.PathUnescape(raw)
	if err != nil {
		return ""
	}
	a, b := wageFactor.FindAllStringSubmatch(normalize(title), -1), wageFactor.FindAllStringSubmatch(normalize(passage), -1)
	if len(a) != 1 || len(b) != 1 || a[0][1] != b[0][1] ||
		answerHas(normalize(title+" "+passage), "ne", "pas", "sans", "jamais", "au lieu de", "ni", "sauf", "hypothese", "pourrait", "pourraient") {
		return ""
	}
	if a[0][1] == "double" {
		return "2"
	}
	return "3"
}

var wageFactorSubject = regexp.MustCompile(`(?i)^(?:payer|rémunérer) (?:double|triple) (.+)$`)

func remunerationScope(m measure) string {
	scope := m.Title
	if match := wageFactorSubject.FindStringSubmatch(scope); match != nil {
		scope = "La proposition vise " + match[1]
	}
	if m.Description == "" {
		return scope
	}
	return strings.TrimRight(scope, " .") + ". " + m.Description
}

func asksArchivedRemuneration(topic string) bool {
	return (asksRetrievalArchive(topic) || answerHas(topic, "archivee", "archivees", "archive", "archives")) &&
		answerHas(topic, "multiplicateur", "facteur", "combien de fois", "coefficient") &&
		answerHas(topic, "remuneration", "salaire", "paie", "payer", "paye", "payees")
}

func (c *snapshot) archivedRemuneration(person candidate, topic string) (documentaryAnswer, bool) {
	if !asksArchivedRemuneration(topic) {
		return documentaryAnswer{}, false
	}
	m, ok := c.uniquePersonMeasure(person, topic, true)
	if !ok || len(m.SourceRefs) != 1 {
		return documentaryAnswer{}, false
	}
	ref := m.SourceRefs[0]
	value := archivedPayFactor(m.Title, ref)
	source := c.answerCitation(ref)
	if value == "" || source.Passage == "" || source.URL == "" {
		return documentaryAnswer{}, false
	}
	hit := c.measureAnswer(m)
	hit.Facts = []answerFact{{Label: "Multiplicateur de rémunération", Value: value, Unit: "fois", Condition: remunerationScope(m), SourceID: source.ID, SourcePassage: source.Passage, URLSource: source.URL}}
	result := newDocumentaryAnswer("proposition")
	result.Results = append(result.Results, hit)
	result.Coverage.Scope = "Propositions archivées du dossier " + person.Name
	result.finish(1, "Le multiplicateur figure dans le passage cité de la proposition archivée.")
	return result, true
}

// An edition pin and explicit inclusion of archives can apply to both parts
// of a dossier. All other filters are handled by the normal scoped route.
func (c *snapshot) permitsScopedProgrammeParts(f *answerConstraints) bool {
	if f == nil {
		return true
	}
	if f.Edition != "" && f.Edition != c.Meta.Edition || f.Archives != nil && !*f.Archives {
		return false
	}
	filters := *f
	filters.Archives = nil
	return !filters.hasFilters()
}

// Keep separately named authors and the date of the edition in their own
// clauses. Only a possessive can carry the first candidate into an archive.
func (c *snapshot) scopedProgrammeParts(ctx context.Context, a answerArgs) (documentaryAnswer, bool, error) {
	parts := strings.Split(strings.TrimSuffix(strings.TrimSpace(a.Question), "?"), "?")
	if len(parts) != 2 || !c.permitsScopedProgrammeParts(a.Constraints) {
		return documentaryAnswer{}, false, nil
	}
	first, second := strings.TrimSpace(parts[0]), strings.TrimSpace(parts[1])
	people, topic := c.answerCandidates(normalize(first))
	if len(people) != 1 {
		return documentaryAnswer{}, false, nil
	}
	names, tail := c.answerCandidates(normalize(second))
	if len(names) != 0 {
		return documentaryAnswer{}, false, nil
	}
	var left, right documentaryAnswer
	var rightPeople []candidate
	if status, edition, pinned := candidateStatusScope(topic); asksCandidateStatus(status) {
		if !answerHas(tail, "sa proposition", "son programme", "sa mesure") || !asksArchivedRemuneration(tail) {
			return documentaryAnswer{}, false, nil
		}
		left = c.answerScopedCandidateStatus(people[0], status, edition, pinned)
		var documented bool
		if right, documented = c.archivedRemuneration(people[0], tail); !documented {
			right = newDocumentaryAnswer("proposition")
			right.finish(0, "")
		}
		rightPeople = people
	} else {
		if a.Constraints != nil && a.Constraints.Archives != nil {
			return documentaryAnswer{}, false, nil
		}
		q, ok := frontedCollectiveQuestion(tail)
		if !ok || q.author == "" || q.subject == "" || c.collectiveProgrammeHasNamedCandidate(second) {
			return documentaryAnswer{}, false, nil
		}
		right = newDocumentaryAnswer("proposition")
		if err := c.answerCollectiveProgramme(&right, second, q); err != nil {
			return documentaryAnswer{}, true, err
		}
		if len(right.Results) == 0 && !right.specificScope {
			return documentaryAnswer{}, false, nil
		}
		sub := a
		sub.Question = first
		sub.Format = ""
		value, _, err := c.answerContext(ctx, sub)
		if err != nil {
			return documentaryAnswer{}, true, err
		}
		left = value.(documentaryAnswer)
		if left.Intent == "recherche" {
			measures := slices.DeleteFunc(slices.Clone(left.Results), func(item answerItem) bool {
				n, ok := c.byID[item.ID]
				return !ok || c.Measures[n].Candidate != people[0].ID || !programmeAuthorMatches(c.Measures[n], people[0], "personnel") || len(item.Sources) == 0
			})
			if len(measures) != 1 {
				return documentaryAnswer{}, false, nil
			}
			left.Results = measures
			left.Intent = "proposition"
			left.Coverage.Total = new(int)
			*left.Coverage.Total = 1
		}
		for i := range right.Results {
			item := &right.Results[i]
			if n, ok := c.byID[item.ID]; ok {
				c.attachMeasurePassages(item, c.Measures[n], tail)
			}
		}
		if err := c.answerLocatedPassages(ctx, &right, tail); err != nil {
			return documentaryAnswer{}, true, err
		}
		if left.Intent != "proposition" && left.Intent != "source" ||
			len(left.Results) == 0 && (!left.specificScope || len(right.Results) == 0) {
			return documentaryAnswer{}, false, nil
		}
	}
	result := newDocumentaryAnswer("dossier")
	result.Constraints = a.Constraints
	result.Coverage.Limit = answerBundleItems
	result.appendBundlePart(bundleClause{kind: left.Intent, people: people}, left)
	result.appendBundlePart(bundleClause{kind: right.Intent, people: rightPeople}, right)
	result.finishBundle()
	return result, true, nil
}

func (c *snapshot) editionStatus(topic string) string {
	if status, edition, pinned := candidateStatusScope(topic); pinned && edition != "" && edition == c.Meta.Edition {
		return status
	}
	return topic
}

// Explicit omissions can belong to a speech even when the question mentions
// a percentage (often routed to polls) or the financing page of a programme.
var omittedField = regexp.MustCompile(`\bne (?:precise|indique|donne|mentionne) pas (?:le |de )(taux|seuil|montant|plafond|cout)\b`)
var gapFraming = wordSet("page mesure mesures exprime chiffre donne annonce indique precise mentionne si oui taux seuil montant plafond cout pourcentage brut net")
var gapTerms = strings.NewReplacer(" directement ", " direct ", " desindexation ", " desindexer ")

func gapText(text string) string {
	words := strings.Fields(gapTerms.Replace(" " + text + " "))
	for i, word := range words {
		if n := slices.Index(smallCardinals, word); n >= 2 {
			words[i] = strconv.Itoa(n)
		}
	}
	return strings.Join(words, " ")
}

func (c *snapshot) explicitFieldGap(question, topic string, person candidate) (documentaryAnswer, bool) {
	var out documentaryAnswer
	gross := answerHas(topic, "brut ou net", "brut ou en net", "net ou brut")
	if person.WithdrawnOn != "" || !validAnswerDates(question) || answerYear.MatchString(question) || len(answerDates(question)) != 0 ||
		!(gross || answerHas(topic, "seuil", "taux", "montant", "plafond", "cout") && answerHas(topic, "donne", "precise", "chiffre", "mentionne", "indique", "annonce")) ||
		answerHas(topic, "sondage", "enquete", "opinion", "intentions de vote", "si le", "si la", "en cas de", "sauf", "uniquement", "autre", "parti", "coalition", "archive", "hors", "sans", "pas") {
		return out, false
	}
	fields := 0
	for _, name := range []string{"taux", "seuil", "montant", "plafond", "cout"} {
		if answerHas(topic, name) {
			fields++
		}
	}
	if fields > 1 {
		return out, false
	}
	subject := gapText(topic)
	terms := slices.DeleteFunc(answerTerms(subject), func(s string) bool { return gapFraming[s] })
	if len(terms) < 2 {
		return out, false
	}
	var selected measure
	for _, i := range c.searchIndex.candidates[person.ID] {
		m := c.Measures[i]
		if m.Candidate != person.ID || !programmeAuthorMatches(m, person, "personnel") {
			continue
		}
		context := m.Title + " " + m.Description + " " + m.Edition
		for _, ref := range m.SourceRefs {
			context += " " + ref.Locator + " " + c.bySource[ref.SourceID].Title
		}
		words := indexedTerms(gapText(normalize(context)))
		if slices.ContainsFunc(terms, func(s string) bool { return !programmePassageTerm(words, s) }) {
			continue
		}
		if selected.ID != "" {
			return out, false
		}
		selected = m
	}
	if selected.ID == "" || len(selected.SourceRefs) != 1 || selected.SourceRefs[0].Fact != nil {
		return out, false
	}
	body := normalize(selected.Description)
	value := ""
	if gross {
		if !answerHas(body, "ne precise pas si le montant est brut ou net", "ne precise pas si ce montant est brut ou net") || len(selected.Metrics)+len(selected.Amounts) > 1 {
			return out, false
		}
		value = "Brut ou net non précisé"
	} else {
		matches := omittedField.FindAllStringSubmatch(body, 2)
		if len(matches) != 1 || !answerHas(topic, matches[0][1]) || len(selected.Metrics)+len(selected.Amounts) > 0 {
			return out, false
		}
		value = map[string]string{"taux": "Taux", "seuil": "Seuil", "montant": "Montant", "plafond": "Plafond", "cout": "Coût"}[matches[0][1]] + " non précisé"
	}
	source := c.answerCitation(selected.SourceRefs[0])
	if source.Passage == "" || source.Document == "" || source.URL == "" {
		return out, false
	}
	out = newDocumentaryAnswer("proposition")
	out.Coverage.URL = measureURL(selected.ID, selected.Revision)
	out.Coverage.Scope = source.Passage
	out.Links = []answerLink{{selected.Title, out.Coverage.URL}, {source.Document, source.URL}}
	out.citeAbsence("document", value, source.URL)
	out.describe("sans-resultat", "precision_absente_du_document", selected.Description)
	return out, true
}
