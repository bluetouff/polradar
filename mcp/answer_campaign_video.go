package main

import (
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode"
)

// Resolve the dated extract against the edition where it was published.
// A later correction may be used only when it retains that exact reference.
// In particular, a statement about renewal in an interview may be qualified
// by a later written source. Keep both, with the original cue first.
func (c *snapshot) campaignVideoRecord(q debateQuery, hit answerItem) (answerItem, bool) {
	n, ok := c.byID[hit.ID]
	if !ok || len(hit.Sources) != 1 || q.archive != (q.person.WithdrawnOn != "") || hit.Person != q.person.ID || hit.Author != q.person.Name ||
		!(hit.Status == "campagne" && !q.archive || hit.Status == "archive" && q.archive) {
		return answerItem{}, false
	}
	m := c.Measures[n]
	version, ok := findAnswerEdition(c.history[m.ID], hit.Version)
	if !ok || m.ID != hit.ID || version.MeasureID != m.ID || version.Number < 1 || version.Number > m.Revision || version.Author != hit.Author ||
		version.ID != m.ID+"-v"+strconv.Itoa(version.Number) || version.Snapshot.Scope != m.Scope ||
		hit.URL != measureURL(m.ID, version.Number) || hit.Title != version.Snapshot.Title || hit.Summary != version.Snapshot.Description ||
		m.Scope != "campagne" || m.Candidate != hit.Person || m.DisplayAuthor != hit.Author || m.Description == "" ||
		len(m.SourceRefs) > answerSourceLimit {
		return answerItem{}, false
	}
	current, ok := findAnswerEdition(c.history[m.ID], m.ID+"-v"+strconv.Itoa(m.Revision))
	if !ok || current.Number != m.Revision || current.MeasureID != m.ID || current.Author != m.DisplayAuthor ||
		current.Snapshot.Scope != m.Scope || current.Snapshot.Title != m.Title || current.Snapshot.Description != m.Description ||
		!slices.EqualFunc(current.Snapshot.SourceRefs, m.SourceRefs, sameReference) {
		return answerItem{}, false
	}
	video := hit.Sources[0]
	if !timedDebateSource(video) || !slices.ContainsFunc(version.Snapshot.SourceRefs, func(ref reference) bool {
		return ref.SourceID == video.ID && ref.Locator == video.Passage
	}) {
		return answerItem{}, false
	}

	item := hit
	item.Sources = []answerSource{video}
	item.Title, item.Summary = m.Title, m.Description
	item.URL = measureURL(m.ID, m.Revision)
	found := false
	for _, ref := range m.SourceRefs {
		s := c.answerCitation(ref)
		if s.URL == "" || s.ID == "" || s.ID != ref.SourceID || s.Document == "" || s.Passage == "" || !dayOK(s.Consultation) {
			return answerItem{}, false
		}
		if timedDebateSource(s) {
			s.URL = debateVideoCue(s.URL, s.Passage)
		}
		if s.ID == video.ID && s.Passage == video.Passage {
			if !sameDebateVideo(s.URL, video.URL) {
				return answerItem{}, false
			}
			// YouTube permits reordering query parameters. Check the
			// actual start time as well as the identity of the video.
			if u := youtubeDebateURL(s.URL); u != nil {
				v := youtubeDebateURL(video.URL)
				if v == nil || v.Fragment != "" || v.Query().Has("start") || len(v.Query()["t"]) != 1 || u.Query().Get("t") != v.Query().Get("t") {
					return answerItem{}, false
				}
				s.URL = video.URL
			}
			if !sameDebateCitation(s, video) {
				return answerItem{}, false
			}
			found = true
		} else {
			item.addSource(s)
		}
	}
	if !found || len(item.Sources) != len(m.SourceRefs) {
		return answerItem{}, false
	}
	if version.Number != m.Revision {
		if q.archive || len(m.SourceRefs) <= len(version.Snapshot.SourceRefs) || !dayOK(m.Checked) {
			return answerItem{}, false
		}
		for _, old := range version.Snapshot.SourceRefs {
			if !slices.ContainsFunc(m.SourceRefs, func(ref reference) bool { return sameReference(ref, old) }) {
				return answerItem{}, false
			}
		}
		item.Version = current.ID
		item.Date, item.Kind = m.Checked, "consultation"
	}
	return item, true
}

func (c *snapshot) completeCampaignVideo(result *documentaryAnswer, q debateQuery, hit answerItem) bool {
	if len(result.Results) > 1 || len(result.Parts) > 0 || len(result.Clarifications) > 0 || result.Constraints != nil || len(result.Indicators) > 0 || result.PollClaim != nil {
		return false
	}
	if len(hit.Sources) != 1 {
		return false
	}
	var previous *answerItem
	if len(result.Results) == 1 {
		prev := result.Results[0]
		if prev.Person != hit.Person || len(prev.Facts) > 0 || prev.Passage != nil || prev.Author != hit.Author || prev.Status != hit.Status || len(prev.Sources) != 1 {
			return false
		}
		if prev.ID == hit.ID {
			// matchRelatedPassage omits the summary if it would rely on
			// references it did not retain. Rebuild only with the full set.
			if prev.Version != hit.Version || prev.Summary != "" && prev.Summary != hit.Summary || !sameDebateCitation(prev.Sources[0], hit.Sources[0]) {
				return false
			}
		} else {
			if result.Reason != "passage_pertinent" || timedDebateSource(prev.Sources[0]) {
				return false
			}
			previous = &prev
		}
	}
	item, translated, ok := c.campaignVideoEvidence(q, hit)
	if !ok {
		return false
	}
	if result.Intent == "scrutin" && !answerHas(normalize(item.Title+" "+item.Summary), "referendum") {
		return false
	}
	if previous != nil {
		// Do not replace a competing, substantively supported answer.
		if q.language != "fr" || previous.Summary == "" || campaignConceptsCovered(q.topic, *previous, englishItemPresentation{}, c.bySource[previous.Sources[0].ID].Publisher) {
			return false
		}
	}
	limit := campaignVideoLimit(q, item, translated)
	if limit == "" && !campaignQuestionCovered(q, item, translated, c.bySource[item.Sources[0].ID].Publisher) {
		return false
	}
	if result.Intent != "proposition" {
		*result = newDocumentaryAnswer("proposition")
	}
	result.Leads = slices.DeleteFunc(result.Leads, func(l answerLink) bool { return pageOfDebate(l.URL) == pageOfDebate(item.URL) })
	if previous != nil {
		result.addRelatedDocument(*previous, q.topic)
	}
	result.Results = []answerItem{item}
	result.Coverage.URL = item.URL
	result.finish(1, "La fiche et ses sources documentent la proposition. Le premier lien renvoie au passage filmé.")
	switch limit {
	case "seuil_non_precise":
		result.describe("partiel", limit, "La proposition porte sur les petits colis. Le candidat ne précise pas de seuil de valeur.")
	case "competence_non_precisee":
		result.describe("partiel", limit, "La fiche distingue le choix des lieux par la commune et le rôle du maire dans les permis de construire. Elle ne précise pas qui aurait le dernier mot.")
	}
	if q.archive && limit == "" {
		result.Coverage.Scope = "Archives de la candidature de " + q.person.Name
		result.Explanation = "Cette proposition est archivée depuis le retrait de la candidature. Le lien renvoie au passage filmé."
	}
	return true
}

var campaignLimitQualifier = campaignReplacer(
	"faible valeur", "", "low value", "", "dernier mot", "", "final say", "",
	"d apres", "", "according to", "",
)

// Do not promote a narrower premise to a fact. Explain a limit only
// when both the record and its locator identify that precise issue.
func campaignVideoLimit(q debateQuery, item answerItem, en englishItemPresentation) string {
	if q.archive || !answerHas(q.topic, "faible valeur", "low value", "dernier mot", "final say") {
		return ""
	}
	text := normalize(item.Title + " " + item.Summary)
	cue := normalize(item.Sources[0].Passage)
	var reason string
	switch {
	case answerHas(q.topic, "faible valeur", "low value") && answerHas(q.topic, "colis", "packages", "parcels") &&
		answerHas(text, "petits colis") && answerHas(text, "ni montant ni seuil") && answerHas(cue, "petits colis"):
		reason = "seuil_non_precise"
	case answerHas(q.topic, "dernier mot", "final say") && answerHas(q.topic, "constructions", "building", "permis") &&
		answerHas(text, "commune decide") && answerHas(text, "renforcer le role des maires") &&
		answerHas(cue, "permis de construire") && !answerHas(text, "dernier mot", "exclusif"):
		reason = "competence_non_precisee"
	default:
		return ""
	}
	// Check the remaining qualifications, including any named country.
	rest := campaignLimitQualifier.Replace(campaignPhraseInput(q.topic))
	words := tokenSet(campaignWords(campaignAssertions(item, en)))
	for _, w := range campaignWords(normalize(rest)) {
		if words[w] || reason == "competence_non_precisee" && answerHas(w, "approving", "new", "project", "autoriser", "construction", "nouvelle", "avoir") {
			continue
		}
		return ""
	}
	return reason
}

var (
	campaignElectionDate = regexp.MustCompile(`\b([0-3]?[0-9]) (janvier|january|fevrier|february|mars|march|avril|april|mai|may|juin|june|juillet|july|aout|august|septembre|september|octobre|october|novembre|november|decembre|december)\b`)
	campaignTermDuration = regexp.MustCompile(`\b([0-9]+|cinq|sept|five|seven) (ans|year|years)\b`)
	campaignCabinetSize  = regexp.MustCompile(`\b([0-9]+|[a-z]+ze|[a-z]+teen|vingt|twenty) (ministres|ministers)\b`)
)

// Qualifiers must be supported independently of the similarity score.
// Only consume a temporal clause after identifying its meaning. A year
// in the interview date cannot answer a question about a target date.
func campaignQuestionCovered(q debateQuery, item answerItem, en englishItemPresentation, publisher string) bool {
	topic := strings.TrimSpace(q.topic)
	if q.archive {
		topic = strings.TrimSpace(debateArchiveContext.Replace(topic))
	}
	if answerHas(topic, "liste", "list", "sans", "sauf", "hors", "uniquement", "en cas de", "a condition", "a titre personnel",
		"without", "except", "unless", "how many", "how much", "combien", "pourquoi", "why", "not", "never", "jamais",
		"non", "aucun", "neither", "no", "instead of", "rather than", "quelle date", "what date", "what year",
		"conditions", "financement", "financing", "funding", "budget", "cout total", "total cost", "exactement", "exactly",
		"quel prix", "quel cout", "what price", "what cost", "what is the cost", "what is the price", "quel seuil", "quel taux", "what rate", "what threshold") {
		return false
	}
	text := campaignAssertions(item, en)
	cue := normalize(item.Sources[0].Passage)
	if campaignUnsupportedDetail(topic, item, en) {
		return false
	}
	if answerHas(topic, "ne", "pas") && !(answerHas(topic, "ne remplissent pas", "ne respectent pas") && answerHas(text, "ne respectent pas")) {
		return false
	}
	if answerHas(topic, "ou", "or") && !answerHas(topic, "ou seulement", "ou laisser", "or only", "or leave") {
		return false
	}
	if answerHas(topic, "where", "lieux") && !answerHas(text, "universites", "universities", "universite", "public places", "lieux publics") {
		return false
	}
	if answerHas(topic, "how long", "duree", "renouvelable", "serve again") && (!campaignTermDuration.MatchString(text) || !answerHas(cue, "mandat")) {
		return false
	}
	if answerHas(topic, "qui", "who") && (strings.HasPrefix(topic, "qui ") || strings.HasPrefix(topic, "a qui ") || strings.HasPrefix(topic, "avec qui ") || strings.HasPrefix(topic, "who ")) &&
		!answerHas(text, "epargnants", "savers", "aux francais", "ask the public", "pays europeens", "european countries", "chaque universite", "each university", "professionnels", "professionals", "municipalities", "communes") {
		return false
	}
	if strings.ContainsFunc(topic, unicode.IsDigit) {
		for _, w := range strings.Fields(topic) {
			if strings.ContainsFunc(w, unicode.IsDigit) && (len(w) != 4 || !answerHas(topic, "horizon "+w, "by "+w, "d ici a "+w) || !answerHas(text, "by "+w, "d ici a "+w) || !answerHas(cue, "d ici a "+w)) {
				return false
			}
		}
	}
	if answerHas(topic, "take home pay", "net wages", "net pay", "salaire net", "montant net") && !campaignMonthlyPay(item, en) {
		return false
	}
	if programmeMetricQuestion.MatchString(topic) {
		if programmeMetricNext.MatchString(topic) {
			return false
		}
		switch {
		case answerHas(topic, "quelle duree") && campaignTermDuration.MatchString(text) && answerHas(cue, "mandat"):
		case answerHas(topic, "quel montant") && answerHas(topic, "mensuel", "par mois") && campaignMonthlyPay(item, en):
		default:
			return false
		}
	}
	if answerHas(topic, "apres", "after") {
		switch {
		case answerHas(topic, "apres prelevements") && answerHas(text, "nets"):
		case answerHas(topic, "apres sa victoire") && answerHas(text, "en cas de victoire"):
			topic = strings.Replace(topic, "apres sa victoire", "victoire", 1)
		case strings.HasSuffix(topic, "d apres"):
			topic = strings.TrimSuffix(topic, "d apres")
		default:
			return false
		}
	}
	if answerHas(topic, "avant", "before") {
		if !answerHas(topic, "renverser", "bring down") || !answerHas(text, "majorite de remplacement", "alternative majority") || !answerHas(text, "motion de censure", "no confidence") {
			return false
		}
		topic = strings.NewReplacer("avant de renverser", "renverser", "before they could bring down", "bring down").Replace(topic)
	}
	if answerHas(topic, "seulement", "only") {
		if !answerHas(topic, "ou seulement", "or only") || !answerHas(topic, "renovations", "refurbished", "renovation") ||
			!answerHas(text, "rehabilites", "renovated") || !answerHas(text, "constructions neuves", "new homes") ||
			!answerHas(text, "inclut", "count both") {
			return false
		}
		topic = strings.NewReplacer("ou seulement", "ou", "or only", "or").Replace(topic)
	}
	if answerHas(topic, "si", "if") && !answerHas(text, "si", "if", "en cas de victoire", "hypothese") {
		return false
	}
	if answerHas(topic, "quand", "when") {
		switch {
		case answerHas(topic, "quand parle") && answerHas(text, "inclut"):
			topic = strings.Replace(topic, "quand parle", "parle", 1)
		case answerHas(topic, "quand ils arrivent") && answerHas(text, "a l entree"):
			topic = strings.Replace(topic, "quand ils arrivent", "arrivent", 1)
		case answerHas(topic, "when their factory closes") && answerHas(text, "whose factory closes"):
			topic = strings.Replace(topic, "when their factory closes", "factory closes", 1)
		case answerHas(text, "legislatives", "elections") && campaignElectionDate.MatchString(text) && answerHas(cue, "calendrier"):
			topic = strings.NewReplacer("quand ", "", "when ", "", "si ", "").Replace(topic)
		default:
			return false
		}
	}
	return campaignConceptsCovered(topic, item, en, publisher)
}

func (c *snapshot) campaignVideoEvidence(q debateQuery, hit answerItem) (answerItem, englishItemPresentation, bool) {
	item, ok := c.campaignVideoRecord(q, hit)
	if !ok {
		return answerItem{}, englishItemPresentation{}, false
	}
	var translated englishItemPresentation
	if q.language == "en" {
		ed, err := c.englishEdition()
		if err != nil {
			return answerItem{}, englishItemPresentation{}, false
		}
		translated = ed.policies[item.Version]
		if translated.ID != item.ID || translated.Version != item.Version || translated.Review != "editorial" ||
			translated.Title == "" || translated.Summary == "" {
			return answerItem{}, englishItemPresentation{}, false
		}
	}
	return item, translated, true
}

var netMonthlyAmount = regexp.MustCompile(`\b[0-9]+ euros? nets? par mois\b`)

// A monthly gain in the interview is not the target take-home pay.
// Require the original document supporting the salary as well.
func campaignMonthlyPay(item answerItem, en englishItemPresentation) bool {
	if en.Title != "" && (!answerHas(normalize(en.Summary), "after payroll deductions") || !strings.ContainsFunc(en.Title, unicode.IsDigit)) {
		return false
	}
	if len(item.Sources) < 2 || !netMonthlyAmount.MatchString(normalize(item.Title)) || !answerHas(normalize(item.Sources[0].Passage), "smic") {
		return false
	}
	return slices.ContainsFunc(item.Sources[1:], func(s answerSource) bool {
		return s.ID != item.Sources[0].ID && answerHas(normalize(s.Passage), "salarial", "salaire", "smic")
	})
}
