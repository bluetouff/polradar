package main

import (
	"encoding/json"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"
)

type collectiveProgramme struct {
	author, subject, document string
	amount                    bool
}

// These expressions name distinct authors in the published source register.
// The bare abbreviation RN does not distinguish the party from its deputies.
var collectiveProgrammeNames = []struct{ name, author string }{
	{"groupe du rassemblement national", "Groupe Rassemblement national"},
	{"groupe rassemblement national", "Groupe Rassemblement national"},
	{"parti du rassemblement national", "Rassemblement national"},
	{"rassemblement national", "Rassemblement national"},
	{"parti socialiste", "Parti socialiste"},
	{"place publique", "Place publique"},
	{"nouvelle energie", "Nouvelle Énergie"},
	{"groupe rn", "Groupe Rassemblement national"},
	{"parti rn", "Rassemblement national"},
	{"ps", "Parti socialiste"},
	{"rn", ""},
}

var collectiveNamePattern = func() *regexp.Regexp {
	names := make([]string, 0, len(collectiveProgrammeNames))
	for _, name := range collectiveProgrammeNames {
		names = append(names, regexp.QuoteMeta(name.name))
	}
	return regexp.MustCompile(`\b(?:` + strings.Join(names, "|") + `)\b`)
}()

const collectiveProposalVerb = `(?:propose|prevoit|defend|recommande|preconise)`

var collectiveVerbFirst = regexp.MustCompile(`^(?:que|qu est ce que) ` + collectiveProposalVerb + ` `)
var collectiveNamedSubjectVerb = regexp.MustCompile(`^(?:` + collectiveProposalVerb + `|veut|souhaite|entend|designe|retient|choisit|privilegie|fait)(?: (?:t )?(?:il|elle))?\b`)
var collectiveAuthorFirst = regexp.MustCompile(`^` + collectiveProposalVerb + `(?: (?:t )?(?:il|elle))?\b`)
var collectiveDocumentSuffix = regexp.MustCompile(`^(.+) dans (?:le|la) (projet|programme) (?:du|des|de la|de l|de) (.+)$`)
var collectiveActDocument = regexp.MustCompile(`\b(?:(?:dans|selon|d apres) )?(?:(?:l|son) )?(acte (?:[ivx]{1,5}|[1-9][0-9]?))\b`)
var collectivePossessiveLead = regexp.MustCompile(`(?:^| )(?:de|du|des|de la|de l)$`)
var collectiveActOwner = regexp.MustCompile(`^(?:de|du|des) `)
var collectiveInterrogation = regexp.MustCompile(`^(?:(?:a partir de|avec|de|par|pour|selon|sur) )?quel(?:le)?s? `)
var collectiveActFraming = wordSet("acte categorie facteur modifier nombre chapitre section projet partir prevu prevue prevus prevues")

const coalitionAuthor = "La France insoumise et Les Écologistes"
const coalitionLFIName = `(?:lfi|(?:la )?france insoumise)`
const coalitionEcologistsName = `(?:les )?ecologistes`
const coalitionJointNames = `(?:` + coalitionLFIName + ` (?:et |avec )?` + coalitionEcologistsName + `|` + coalitionEcologistsName + ` (?:et |avec )?` + coalitionLFIName + `)`

// Only the explicitly named common text resolves to the joint authors.
var collectiveCoalitionProject = regexp.MustCompile(`^(?:(?:que|qu est ce que) (?:contient|prevoit|propose) )?` +
	`(?:(?:le )?projet (?:de coalition|de protocole d accord|d accord)|l accord) (?:entre |de )?` +
	coalitionJointNames + `(?: (?:sur|concernant|a propos de|pour) (.+))?$`)

var collectiveCounterBudget = regexp.MustCompile(`^dans (?:son|le) (contre budget(?: [0-9]{4})?) (?:sur|pour) `)
var collectiveAmountLead = regexp.MustCompile(`^quel(?: serait| est)? (?:le )?montant(?: (?:prevu|propose))? (?:du|des|de la|de l|de) `)

func splitCollectiveProgrammeAuthor(text string) (author, rest string, found bool) {
	for _, article := range []string{"", "le ", "la ", "l "} {
		trimmed, present := strings.CutPrefix(text, article)
		if !present {
			continue
		}
		for _, name := range collectiveProgrammeNames {
			if trimmed == name.name {
				return name.author, "", true
			}
			if rest, ok := strings.CutPrefix(trimmed, name.name+" "); ok {
				return name.author, rest, true
			}
		}
	}
	return "", "", false
}

// A named act constrains both the signatory and the document searched.
func collectiveActQuestion(topic string) (collectiveProgramme, bool) {
	parts := collectiveActDocument.FindAllStringSubmatchIndex(topic, 2)
	if len(parts) != 1 {
		return collectiveProgramme{}, false
	}
	m := parts[0]
	document := topic[m[2]:m[3]]
	before, after := strings.TrimSpace(topic[:m[0]]), strings.TrimSpace(topic[m[1]:])
	if prefix := collectiveActOwner.FindString(after); prefix != "" {
		owner := strings.TrimPrefix(after, prefix)
		if author, rest, found := splitCollectiveProgrammeAuthor(owner); found {
			if other, joined := strings.CutPrefix(rest, "et "); joined {
				if _, _, named := splitCollectiveProgrammeAuthor(other); named {
					author = ""
				}
			}
			return collectiveActSelection(author, document, before+" "+rest), true
		}
	}
	question := strings.TrimSpace(before + " " + after)
	if q, found := collectiveOrdinaryQuestion(question); found && q.document == "" {
		act := collectiveActSelection(q.author, document, q.subject)
		act.amount = q.amount
		return act, true
	}
	if collectiveInterrogation.MatchString(question) {
		for _, name := range collectiveProgrammeNames {
			if lead, rest, found := strings.Cut(question, " "+name.name+" "); found && collectiveAuthorFirst.MatchString(rest) {
				return collectiveActSelection(name.author, document, lead+" "+collectiveAuthorFirst.ReplaceAllString(rest, "")), true
			}
		}
	}
	return collectiveProgramme{}, false
}

func collectiveActSelection(author, document, subject string) collectiveProgramme {
	terms := strings.Fields(programmeWords(subject))
	terms = slices.DeleteFunc(terms, func(word string) bool { return collectiveActFraming[word] })
	return collectiveProgramme{author: author, subject: strings.Join(terms, " "), document: document}
}

// A joint publication can be the explicit frame of a question, as well as
// its grammatical subject. Keep both signatories and the documented edition.
var frontedJointProgramme = regexp.MustCompile(`^(?:dans|selon|d apres) (?:le|l) (?:projet|programme|accord) commun (?:de |entre )?` + coalitionJointNames + ` (.+)$`)
var jointQuestionFraming = wordSet("quel quelle quels quelles corps categorie organisme texte veut contraire indique precise selon indiquez associe chaque dont lequel laquelle")

func frontedCollectiveQuestion(topic string) (collectiveProgramme, bool) {
	if match := frontedJointProgramme.FindStringSubmatch(topic); match != nil {
		terms := strings.Fields(programmeWords(match[1]))
		terms = slices.DeleteFunc(terms, func(t string) bool { return jointQuestionFraming[t] })
		if len(terms) > 0 {
			return collectiveProgramme{author: coalitionAuthor, subject: strings.Join(terms, " "), document: "projet de protocole d accord"}, true
		}
	}
	return collectiveProgrammeQuestion(topic)
}

func collectiveProgrammeQuestion(topic string) (collectiveProgramme, bool) {
	if match := collectiveCoalitionProject.FindStringSubmatch(topic); match != nil {
		return collectiveProgramme{
			author:   coalitionAuthor,
			subject:  programmeWords(match[1]),
			document: "projet de protocole d accord",
		}, true
	}
	if act, found := collectiveActQuestion(topic); found {
		return act, true
	}
	return collectiveOrdinaryQuestion(topic)
}

func collectiveOrdinaryQuestion(topic string) (collectiveProgramme, bool) {
	var q collectiveProgramme
	switch {
	case collectiveVerbFirst.MatchString(topic):
		var ok bool
		q.author, q.subject, ok = splitCollectiveProgrammeAuthor(collectiveVerbFirst.ReplaceAllString(topic, ""))
		if !ok {
			return q, false
		}
	default:
		author, rest, found := splitCollectiveProgrammeAuthor(topic)
		if found && collectiveNamedSubjectVerb.MatchString(rest) {
			if subject, matched := collectiveInterrogativeSubject(topic); matched && subject.author == "" {
				return collectiveProgramme{}, true
			}
			q.author = author
			q.subject = strings.TrimSpace(collectiveNamedSubjectVerb.ReplaceAllString(rest, ""))
		} else if frame := collectiveDocumentSuffix.FindStringSubmatch(topic); frame != nil {
			var tail string
			q.author, tail, found = splitCollectiveProgrammeAuthor(frame[3])
			if !found || tail != "" {
				return q, false
			}
			q.subject, q.document = frame[1], frame[2]
		} else if collectiveInterrogation.MatchString(topic) {
			var matched bool
			q, matched = collectiveInterrogativeSubject(topic)
			if !matched {
				return q, false
			}
		} else {
			return q, false
		}
	}
	if after, hasConjunction := strings.CutPrefix(q.subject, "et "); hasConjunction {
		if _, _, other := splitCollectiveProgrammeAuthor(after); other {
			q.author = ""
		}
	}
	if frame := collectiveCounterBudget.FindStringSubmatch(q.subject); frame != nil {
		q.document = frame[1]
		q.subject = strings.TrimPrefix(q.subject, frame[0])
	}
	if frame := collectiveAmountLead.FindString(q.subject); frame != "" {
		q.amount = true
		q.subject = strings.TrimPrefix(q.subject, frame)
	}
	q.subject = programmeWords(q.subject)
	return q, true
}

func collectiveInterrogativeSubject(topic string) (collectiveProgramme, bool) {
	var q collectiveProgramme
	for _, span := range collectiveNamePattern.FindAllStringIndex(topic, -1) {
		lead := strings.TrimSpace(topic[:span[0]])
		rest := strings.TrimSpace(topic[span[1]:])
		author, _, _ := splitCollectiveProgrammeAuthor(topic[span[0]:span[1]])
		verb := collectiveNamedSubjectVerb.FindString(rest)
		if author == "" || collectivePossessiveLead.MatchString(lead) || verb == "" {
			continue
		}
		if q.author != "" {
			if q.author != author {
				return collectiveProgramme{}, true
			}
			continue
		}
		q.author = author
		q.subject = lead + " " + strings.TrimPrefix(rest, verb)
	}
	return q, q.author != ""
}

// A fiche identifier can contain a candidate alias without naming the candidate.
func (c *snapshot) collectiveProgrammeHasNamedCandidate(question string) bool {
	text := " " + normalize(question) + " "
	for _, id := range answerID.FindAllString(strings.ToLower(question), -1) {
		if _, known := c.byID[id]; known {
			text = strings.ReplaceAll(text, " "+normalize(id)+" ", " ")
		}
	}
	people, _ := c.answerCandidates(strings.TrimSpace(text))
	return len(people) != 0
}

func (c *snapshot) qualifiedCollectiveMeasure(m measure, q collectiveProgramme) (measure, bool) {
	author := normalize(q.author)
	if m.Scope != "parti" || normalize(m.DisplayAuthor) != author {
		return measure{}, false
	}
	var refs []reference
	for _, ref := range m.SourceRefs {
		signature := c.DocumentAuthors[ref.SourceID]
		s := c.bySource[ref.SourceID]
		if normalize(signature.Author) == author && signature.Locator != "" && ref.Locator != "" &&
			answerDocumentURL(s.URL) != "" && (q.document == "" || answerHas(normalize(s.Title), q.document)) {
			refs = append(refs, ref)
		}
	}
	if len(refs) == 0 {
		return measure{}, false
	}
	m.SourceRefs = refs
	if q.amount {
		terms := lexicalTerms(q.subject)
		if len(terms) == 0 {
			return measure{}, false
		}
		var amounts []json.RawMessage
		for _, raw := range m.Amounts {
			var witness struct {
				Label, Basis, Period, Unit string
				Value                      json.Number
				SourceID                   string `json:"sourceId"`
			}
			if json.Unmarshal(raw, &witness) != nil || witness.Label == "" || witness.Value == "" {
				continue
			}
			keys := indexedTerms(witness.Label + " " + witness.Basis + " " + witness.Period + " " + witness.Unit)
			matches := true
			for _, term := range terms {
				matches = matches && keys[term]
			}
			if !matches {
				continue
			}
			for _, ref := range refs {
				if ref.SourceID == witness.SourceID {
					amounts = append(amounts, raw)
					break
				}
			}
		}
		if len(amounts) == 0 {
			return measure{}, false
		}
		m.Amounts, m.Metrics = amounts, nil
	}
	return m, true
}

func (c *snapshot) answerCollectiveProgramme(result *documentaryAnswer, question string, q collectiveProgramme) error {
	if q.author == "" {
		result.describe("ambigu", "auteur_collectif_a_preciser", "Précisez le parti ou le groupe parlementaire dont vous cherchez la proposition.")
		return nil
	}
	result.Coverage.Scope = "Propositions dans les documents signés par " + q.author
	if q.document != "" {
		result.Coverage.Scope += " · document « " + q.document + " »"
	}
	if m, ok := c.requestedMeasure(question); ok {
		row, matched := c.qualifiedCollectiveMeasure(m, q)
		if !matched {
			result.finish(0, "")
			return nil
		}
		c.appendCollectiveMeasure(result, row)
		result.finish(1, "La fiche indique le passage et l’auteur du document cité.")
		return nil
	}
	if q.subject == "" || utf8.RuneCountInString(q.subject) > maxSearchQueryLength {
		result.describe("ambigu", "sujet_a_preciser", "Précisez le sujet de la proposition que vous souhaitez examiner.")
		return nil
	}
	if c.answerInstitutionalProgramme(result, question, normalize(question), candidate{}, &q) ||
		c.answerReviewedProgramme(result, question, normalize(question), candidate{}, &q) {
		return nil
	}
	matches := map[string]measure{}
	data, _, err := c.matchMeasuresWhere(searchArgs{Query: q.subject, Scope: "parti", Limit: answerLimit}, func(m measure) bool {
		row, matched := c.qualifiedCollectiveMeasure(m, q)
		if matched {
			matches[m.ID] = row
		}
		return matched
	})
	if err != nil {
		return err
	}
	page := data.(map[string]any)
	for _, row := range page["resultats"].([]map[string]any) {
		c.appendCollectiveMeasure(result, matches[row["id"].(string)])
	}
	total := page["total"].(int)
	if total == 0 && !q.amount {
		c.answerRelatedCollectivePassages(result, q)
		if len(result.Results) > 0 {
			return nil
		}
	}
	result.finish(total, "Chaque fiche cite le passage du document signé par l’organisation.")
	return nil
}

func (c *snapshot) appendCollectiveMeasure(result *documentaryAnswer, m measure) {
	item := c.measureAnswer(m)
	item.Person = ""
	result.Results = append(result.Results, item)
}

// The second clause can ask for fields of the same proposal without
// repeating its signatories. Require a reference back to it, and keep both
// clauses inside the exact jointly attributed document.
func (c *snapshot) answerCollectiveFollowUp(result *documentaryAnswer, question string) bool {
	clauses := strings.Split(strings.TrimSuffix(strings.TrimSpace(question), "?"), "?")
	if len(clauses) != 2 || !validAnswerDates(question) {
		return false
	}
	first, second := normalize(clauses[0]), normalize(clauses[1])
	if !frontedJointProgramme.MatchString(first) || !answerHas(first, "quel age", "quel est l age") ||
		!answerHas(second, "age") || !answerHas(second, "mensuel", "mensuelle", "mois") ||
		!answerHas(second, "son", "sa", "ce", "cette", "cet", "celle") ||
		collectiveNamePattern.MatchString(second) || answerHas(second, "autre document", "autre programme", "autre projet") {
		return false
	}
	q, ok := frontedCollectiveQuestion(first)
	if !ok {
		return false
	}
	topic := first + " " + second
	if asksRetrievalArchive(topic) || len(answerDates(question)) != 0 || programmeGapYear.MatchString(topic) ||
		(answerHas(topic, "si", "sauf", "sans", "hors", "a condition") || len(answerQuantities(question)) != 0) {
		return false
	}
	terms := tokenSet(reviewedSubjectTerms(q.subject))
	var match answerItem
	for _, m := range c.Measures {
		if m, ok = c.qualifiedCollectiveMeasure(m, q); !ok {
			continue
		}
		refs := collectiveFollowUpReferences(m.SourceRefs, terms)
		if len(refs) == 0 {
			continue
		}
		m.SourceRefs, m.Metrics, m.Amounts = refs, nil, nil
		item := c.measureAnswer(m)
		if len(item.Facts) != len(refs) {
			continue
		}
		if match.ID != "" {
			return false
		}
		item.Person = ""
		match = item
	}
	if match.ID == "" {
		return false
	}
	result.Results = []answerItem{match}
	result.finish(1, "")
	result.Coverage.Scope = "Propositions dans le document signé par " + q.author
	result.Coverage.URL = match.URL
	result.specificScope = true
	result.describe("partiel", "perimetre_du_passage", "Les âges et le niveau mensuel indiqués reprennent les champs du passage cité, pour les publics et les conditions du document.")
	return true
}

func collectiveFollowUpReferences(refs []reference, terms map[string]bool) []reference {
	var basis reference
	for _, ref := range refs {
		if ref.Fact == nil || normalize(ref.Fact.Unit) != "euros par mois" || ref.Fact.Condition == "" ||
			reviewedSubjectMatches(ref.Fact.Subject, terms) < 2 {
			continue
		}
		if basis.Fact != nil {
			return nil
		}
		basis = ref
	}
	if basis.Fact == nil {
		return nil
	}
	scope := normalize(basis.Fact.Subject)
	facts := []reference{basis}
	for _, ref := range refs {
		if ref.Fact == nil || normalize(ref.Fact.Unit) != "ans" || ref.SourceID != basis.SourceID ||
			ref.Fact.Condition == "" || !strings.HasPrefix(normalize(ref.Fact.Subject), scope+" ") {
			continue
		}
		if slices.ContainsFunc(facts, func(existing reference) bool {
			return normalize(existing.Fact.Label) == normalize(ref.Fact.Label)
		}) {
			return nil
		}
		facts = append(facts, ref)
	}
	if len(facts) < 2 {
		return nil
	}
	return facts
}
