package main

import (
	"encoding/json"
	"errors"
	"regexp"
	"slices"
	"strings"
)

const (
	answerBundleParts = 4
	answerBundleItems = 12
)

type answerPart struct {
	Presentation    *englishAnswerPresentation      `json:"presentation,omitempty"`
	HistoryAt       *answerHistoryAtDate            `json:"historiqueDate,omitempty"`
	HistoryVersions *answerHistoryVersionComparison `json:"historiqueVersions,omitempty"`
	Constraints     *answerConstraints              `json:"contraintes,omitempty"`
	ID              string                          `json:"id,omitempty"`
	Kind            string                          `json:"volet"`
	State           string                          `json:"etat"`
	Reason          string                          `json:"motif,omitempty"`
	Explanation     string                          `json:"explication"`
	Coverage        answerCoverage                  `json:"couverture"`
	Absence         *answerAbsence                  `json:"absence,omitempty"`
	Leads           []answerLink                    `json:"pistes,omitempty" jsonschema:"Documents connexes qui n’étayent pas ce volet."`
	Items           []int                           `json:"indicesResultats" jsonschema:"Indices à partir de zéro dans resultats."`
	People          []answerPartWho                 `json:"candidatures,omitempty"`
}

type answerPartWho struct {
	ID    string `json:"id"`
	Name  string `json:"nom"`
	State string `json:"etat"`
}

type bundleClause struct {
	kind, question, topic string
	people                []candidate
}

// Keep the original text so dates, official identifiers and quoted titles
// survive parsing. A conjunction between names does not start a clause.
var bundleNextClause = regexp.MustCompile(`(?i)(?:\s*[,;?]\s*|\s+(?:et|puis)\s+)(?:(?:et|puis|avec)\s+)?((?:quel(?:le)?s?|quels?|combien|comment|que|donne[zr]?|indique[zr]?|cite[zr]?|compare[zr]?|son vote|leur vote|leurs votes|son co[uû]t|leur co[uû]t|le chiffrage|le droit|la loi|les votes)\b)`)

func bundleAxis(text string) string {
	switch {
	case answerHas(text, "vote", "votes", "scrutin", "scrutins", "vote nominatif"):
		return "scrutin"
	case answerHas(text, "droit en vigueur", "loi applicable", "regles en vigueur", "texte en vigueur"):
		return "juridique"
	case answerHas(text, "cout", "coute", "couterait", "chiffrage", "financement", "montant annonce", "economies annoncees"):
		return "financement"
	case answerHas(text, "propose", "proposent", "proposition", "propositions", "programme", "programmes", "compare", "comparez", "comparer", "positions"):
		return "proposition"
	}
	return ""
}

func splitBundleQuestions(question string) []string {
	boundaries := bundleNextClause.FindAllStringSubmatchIndex(question, answerBundleParts)
	if len(boundaries) == 0 || len(boundaries) >= answerBundleParts {
		return nil
	}
	raw := make([]string, 0, len(boundaries)+1)
	start := 0
	for _, boundary := range boundaries {
		raw = append(raw, question[start:boundary[0]])
		start = boundary[2]
	}
	raw = append(raw, question[start:])
	return raw
}

func (c *snapshot) bundleClauses(raw []string) []bundleClause {
	seen := map[string]bool{}
	clauses := make([]bundleClause, 0, len(raw))
	var people []candidate
	for i, question := range raw {
		question = strings.TrimSpace(question)
		text := normalize(question)
		kind := bundleAxis(text)
		if i == 0 {
			// A referenced proposition may be the subject of a single question
			// about a vote. Require a separate request for programme evidence.
			if !strings.HasPrefix(text, "que propose") &&
				!strings.HasPrefix(text, "quelles propositions ") &&
				!strings.HasPrefix(text, "quelles mesures propose") &&
				!answerHas(strings.SplitN(text, " ", 2)[0], "compare", "comparez", "comparer") {
				return nil
			}
			kind = "proposition"
		}
		if kind == "" || seen[kind] {
			return nil
		}
		seen[kind] = true
		names, topic := c.answerCandidates(text)
		if len(names) != 0 {
			people = names
		}
		if len(people) > answerComparisonLimit {
			return nil
		}
		clauses = append(clauses, bundleClause{kind, question, topic, people})
	}
	return clauses
}

func (c *snapshot) answerBundle(question string) (documentaryAnswer, bool, error) {
	raw := splitBundleQuestions(question)
	if len(raw) == 0 {
		return documentaryAnswer{}, false, nil
	}
	clauses := c.bundleClauses(raw)
	if len(clauses) == 0 {
		return c.answerIndependentLawAndProgramme(raw)
	}
	result := newDocumentaryAnswer("dossier")
	result.Coverage.Limit = answerBundleItems
	first := clauses[0]
	proposals := newDocumentaryAnswer("proposition")
	var err error
	if len(first.people) > 1 {
		proposals = newDocumentaryAnswer("comparaison")
		err = c.answerComparison(&proposals, first.topic, first.people, first.question)
	} else {
		err = c.answerProposals(&proposals, first.question, first.topic, first.people)
	}
	if err != nil {
		return result, true, err
	}
	result.Coverage.URL, result.Links = proposals.Coverage.URL, proposals.Links
	result.appendBundlePart(first, proposals)
	questionID := bundleQuestionID(proposals.Coverage.URL)
	for _, clause := range clauses[1:] {
		part := newDocumentaryAnswer(clause.kind)
		switch clause.kind {
		case "financement":
			err = c.bundleFunding(&part, clause, proposals.Results)
		case "scrutin":
			err = c.bundleVotes(&part, clause, questionID)
		case "juridique":
			err = c.bundleLaw(&part, clause, first, questionID)
		}
		if err != nil {
			if !errors.Is(err, invalidCorpus) {
				return result, true, err
			}
			part.Results = nil
			part.describe("partiel", "collection_indisponible", "Les pièces de ce volet sont temporairement indisponibles.")
		}
		result.appendBundlePart(clause, part)
	}
	result.finishBundle()
	return result, true, nil
}

func (a *documentaryAnswer) finishBundle() {
	a.finish(len(a.Results), "Chaque volet cite les pièces qu’il a retrouvées. Un rapprochement ne change ni l’objet d’un scrutin ni l’attribution d’une proposition.")
	if slices.ContainsFunc(a.Parts, func(part answerPart) bool { return part.State != "documente" }) &&
		(len(a.Results) != 0 || slices.ContainsFunc(a.Parts, func(part answerPart) bool { return part.State != "sans-resultat" })) {
		a.describe("partiel", "volets_incomplets", "Certains volets demandent une précision ou une pièce supplémentaire. Consultez leur état séparément.")
	}
}

func (a *documentaryAnswer) appendBundlePart(clause bundleClause, result documentaryAnswer) {
	part := answerPart{
		Kind: clause.kind, State: result.State, Reason: result.Reason, Explanation: result.Explanation,
		Coverage: result.Coverage, Absence: result.Absence, Leads: result.Leads, Items: []int{},
	}
	for _, item := range result.Results {
		if len(a.Results) == answerBundleItems {
			part.State, part.Reason = "partiel", "liste_bornee"
			part.Explanation = "Le lien du volet permet de consulter les autres pièces."
			break
		}
		if len(item.Sources) == 0 && part.State == "documente" {
			part.State, part.Reason = "partiel", "piece_non_disponible"
			part.Explanation = "Une référence originale manque dans le volet."
		}
		part.Items = append(part.Items, len(a.Results))
		a.Results = append(a.Results, item)
	}
	if clause.kind != "juridique" {
		for _, person := range clause.people {
			state := "non-documente"
			for _, i := range part.Items {
				item := a.Results[i]
				if len(item.Sources) > 0 && (item.Person == person.ID ||
					clause.kind == "scrutin" && slices.ContainsFunc(item.Facts, func(f answerFact) bool { return f.Label == person.Name })) {
					state = "documente"
					if item.Comparison != nil && item.Comparison.State != "position" {
						state = item.Comparison.State
					}
					if part.State == "ambigu" {
						state = "ambigu"
					}
					break
				}
			}
			part.People = append(part.People, answerPartWho{person.ID, person.Name, state})
		}
	}
	a.Parts = append(a.Parts, part)
	for _, link := range result.Links {
		if !slices.ContainsFunc(a.Links, func(previous answerLink) bool { return previous.URL == link.URL }) {
			a.Links = append(a.Links, link)
		}
	}
}

func bundleQuestionID(href string) string {
	id, ok := strings.CutPrefix(href, site+"/questions/")
	id = strings.TrimSuffix(id, "/")
	if ok && documentaryNodeID.MatchString(id) {
		return id
	}
	return ""
}

type bundleLink struct {
	Type          string          `json:"type"`
	Target        documentaryNode `json:"target"`
	Qualification string          `json:"qualification"`
	Justification string          `json:"justification"`
	Date          struct {
		Type  string `json:"type"`
		Value string `json:"value"`
	} `json:"date"`
	Sources []answerSource `json:"sources"`
}

func (c *snapshot) bundleLinks(id, kind string) ([]bundleLink, error) {
	if id == "" || c.contract.major("relations") == 0 {
		return nil, nil
	}
	if err := c.contract.check("relations"); err != nil {
		return nil, err
	}
	graph, err := c.proofGraph(collections["relations"].file)
	if err != nil {
		return nil, err
	}
	var links []bundleLink
	input, err := openJSONInput(graph.path, relationsLimit)
	if err != nil {
		return nil, err
	}
	defer input.Close()
	for _, index := range graph.byNode[id] {
		var relation bundleLink
		if graph.relations[index].read(input, &relation) != nil {
			return nil, invalidCorpus
		}
		if relation.Type == kind {
			links = append(links, relation)
		}
	}
	return links, nil
}

func (c *snapshot) bundleVotes(result *documentaryAnswer, clause bundleClause, questionID string) error {
	ballot := strings.ToUpper(answerBallot.FindString(clause.question))
	if ballot != "" || answerBallotNumber.MatchString(clause.topic) || !bundleRefersBack(clause, "scrutin") {
		return c.answerScrutinies(result, clause.question, clause.topic, clause.people, ballot)
	}
	if !validAnswerDates(clause.question) {
		result.describe("ambigu", "date_scrutin_invalide", "Indiquez une date valide pour le scrutin demandé.")
		return nil
	}
	// A referenced question may have an editorially linked vote. Check the
	// requested date before resolving the subject. Without an explicit object
	// or a link, a generic list of recent votes would answer another question.
	dates := answerDates(clause.question)
	if len(dates) > 2 {
		result.describe("ambigu", "periode_a_preciser", "Indiquez une seule séance ou une période avec ses deux dates.")
		return nil
	}
	relations, err := c.bundleLinks(questionID, "rapprochement-scrutin")
	if err != nil {
		return err
	}
	var ids []string
	for _, relation := range relations {
		if (len(dates) == 0 || relation.Date.Value >= dates[0] && relation.Date.Value <= dates[len(dates)-1]) &&
			relation.Target.Type == "scrutin" && ballotPattern.MatchString(relation.Target.ID) &&
			!slices.Contains(ids, relation.Target.ID) {
			ids = append(ids, relation.Target.ID)
		}
	}
	if len(ids) != 1 {
		if len(ids) > 1 {
			result.describe("ambigu", "scrutin_a_preciser", "Plusieurs scrutins sont reliés à cette question. Indiquez une date ou le numéro officiel.")
		} else {
			result.describe("sans-resultat", "scrutin_non_relie", "Aucun scrutin relié ne correspond à la question et à la période. Indiquez l’objet ou la référence du vote.")
		}
		return nil
	}
	// An editorial link resolves the object only. The nominal position is
	// always read independently in the corresponding parliamentary record.
	return c.answerScrutinies(result, clause.question, clause.topic, clause.people, ids[0])
}

var bundleReferenceWords = wordSet("comment quel quelle qu a au en est ete etait le la l les son leur leurs sur t il ils elle elles ont vote votes votee votees scrutin scrutins lors du de ce cette meme texte mesure proposition partie dans seance nominatif nominatifs assemblee nationale actuellement aujourd hui par delegation")

func bundleRefersBack(clause bundleClause, kind string) bool {
	topic := withoutAnswerDates(clause.question, clause.topic)
	if kind == "juridique" {
		topic = strings.NewReplacer("droit en vigueur", "", "loi applicable", "", "regles en vigueur", "", "texte en vigueur", "").Replace(topic)
	}
	words := strings.Fields(topic)
	return !slices.ContainsFunc(words, func(word string) bool { return !bundleReferenceWords[word] })
}

func (c *snapshot) bundleLaw(result *documentaryAnswer, clause, first bundleClause, questionID string) error {
	if !validAnswerDates(clause.question) || len(answerDates(clause.question)) > 0 {
		result.describe("partiel", "date_droit_non_documentee", "Le dossier relie le texte actuel. Il ne reconstitue pas le droit applicable à la date demandée.")
		return nil
	}
	if !bundleRefersBack(clause, "juridique") {
		return c.answerLaw(result, clause.topic)
	}
	if found, err := c.answerLinkedLaw(result, questionID); found || err != nil {
		return err
	}
	return c.answerLaw(result, first.topic)
}

func (c *snapshot) answerLinkedLaw(result *documentaryAnswer, questionID string) (bool, error) {
	links, err := c.bundleLinks(questionID, "comparaison-droit")
	if err != nil {
		return false, err
	}
	for _, relation := range links[:min(answerLimit, len(links))] {
		if relation.Target.Type != "droit-en-vigueur" || len(relation.Sources) == 0 {
			continue
		}
		href := answerDocumentURL(relation.Sources[0].URL)
		if href == "" {
			continue
		}
		item := newAnswerItem(relation.Target.ID, "Texte juridique relié", href)
		item.Status, item.Summary, item.Date, item.Kind = relation.Qualification, answerText(relation.Justification, 720), relation.Date.Value, relation.Date.Type
		for _, ref := range relation.Sources {
			ref.URL = answerDocumentURL(ref.URL)
			if ref.Document == "" {
				ref.Document = c.bySource[ref.ID].Title
				if ref.Document == "" {
					ref.Document = "Texte juridique · " + ref.ID
				}
			}
			item.addSource(ref)
		}
		if len(item.Sources) > 0 {
			result.Results = append(result.Results, item)
		}
	}
	if len(result.Results) == 0 {
		return false, nil
	}
	result.Coverage.URL = site + "/questions/" + questionID + "/"
	result.Links = []answerLink{{"Consulter les preuves de la question", result.Coverage.URL}}
	result.finish(len(links), "Les textes sont ceux que le dossier relie explicitement à la question.")
	return true, nil
}

var bundleFundingReference = wordSet("a annonce annonces annoncee annonces annuel annee apres avant brut budget ce cela ces cet cette chiffre chiffres chiffrage chiffre combien comment concerne cout coute couterait de des dit doit du economie economies est et etait financement financements hypothese hypotheses indique indiques la l le les leur lui mesure meme montant montants net non periode periodicite peut pour precise proposition programme quel quelle quelles quels s sa se selon son sur texte total un une y")

func (c *snapshot) bundleFunding(result *documentaryAnswer, clause bundleClause, proposals []answerItem) error {
	// The stated cost attaches only to the same cited version of the measure.
	// An explicit measure ID also makes a stand-alone financial clause usable.
	pinned, exact := c.requestedMeasure(clause.question)
	targets := make(map[string]answerItem, len(proposals))
	for _, item := range proposals {
		if item.Version != "" && (!exact || item.ID == pinned.ID) &&
			(len(clause.people) == 0 || slices.ContainsFunc(clause.people, func(p candidate) bool { return p.ID == item.Person })) {
			targets[item.Version] = item
		}
	}
	if len(targets) == 0 {
		result.describe("partiel", "mesure_a_preciser", "Indiquez la version de la proposition dont vous cherchez le chiffrage.")
		return nil
	}
	// An independently worded financial subject must not inherit another
	// measure's amount by default.
	if !exact && slices.ContainsFunc(strings.Fields(clause.topic), func(word string) bool { return !bundleFundingReference[word] }) {
		result.describe("ambigu", "chiffrage_a_preciser", "Indiquez la fiche à chiffrer ou précisez qu’il s’agit de la proposition citée.")
		return nil
	}
	rows, err := c.answerRecords("budgets")
	if err != nil {
		return err
	}
	total := 0
	for _, row := range rows {
		var linked []struct{ VersionID string }
		if len(row["targets"]) == 0 || json.Unmarshal(row["targets"], &linked) != nil {
			continue
		}
		for _, link := range linked {
			parent, found := targets[link.VersionID]
			if !found || row.str("currency") != "EUR" || !documentaryNodeID.MatchString(row.str("id")) {
				continue
			}
			var euros json.Number
			if json.Unmarshal(row["euros"], &euros) != nil || euros == "" {
				continue
			}
			href := site + "/budget-programmes/#" + row.str("id")
			item := newAnswerItem(row.str("id"), row.str("label"), href)
			item.Author, item.Status, item.Person, item.Version = row.str("estimator"), row.str("origin"), parent.Person, parent.Version
			item.Summary = answerText(row.str("assumptions"), 720)
			item.addSource(c.answerCitation(reference{SourceID: row.str("source"), Locator: row.str("locator")}))
			if len(item.Sources) == 0 {
				continue
			}
			period := row.str("period")
			if horizon := row.str("horizon"); horizon != "" {
				period += " · " + horizon
			}
			item.Facts = append(item.Facts, answerFact{Label: row.str("kind"), Value: euros.String(), Unit: "€", Period: period, Basis: row.str("grossNet"), Condition: row.str("publicScope"), SourceID: row.str("source")})
			total++
			if len(result.Results) < answerLimit {
				result.Results = append(result.Results, item)
			}
			break
		}
	}
	result.finish(total, "Chaque montant reprend son auteur, son périmètre et la période de la fiche budgétaire reliée.")
	for _, target := range targets {
		if !slices.ContainsFunc(result.Results, func(item answerItem) bool { return item.Version == target.Version }) {
			result.describe("partiel", "chiffrage_non_documente", "Le registre budgétaire ne donne pas de montant pour chaque version citée. Consultez le poste associé ou précisez la mesure.")
			break
		}
	}
	return nil
}
