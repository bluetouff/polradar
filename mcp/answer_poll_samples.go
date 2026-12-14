package main

import (
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

var pollInstituteNames = []string{"bva", "cluster17", "elabe", "harris", "ifop", "ipsos", "odoxa", "opinionway", "verian", "yougov"}
var pollNoticeNumber = regexp.MustCompile(`\bnotice (?:n |numero )?([1-9][0-9]{3,5}[a-z]?)\b`)
var pollScenarioNumber = regexp.MustCompile(`\b(?:(?:scenario|hypothese) (?:n |numero )?([0-9]{1,6})|([0-9]{1,6})(?:e|eme|er|re) (?:scenario|hypothese)|(premier|premiere|second|seconde|deuxieme|troisieme|quatrieme|cinquieme|sixieme|septieme|huitieme|neuvieme|dixieme) (?:scenario|hypothese))\b`)

func requestedPollScenarioNumber(topic string) (int, bool) {
	number := 0
	for _, match := range pollScenarioNumber.FindAllStringSubmatch(topic, -1) {
		value := smallOrdinals[match[3]]
		if match[1] != "" || match[2] != "" {
			value, _ = strconv.Atoi(match[1] + match[2])
		}
		if value < 1 || value > 99 || number != 0 && number != value {
			return 0, false
		}
		number = value
	}
	return number, true
}

func asksPollMetadata(topic string) bool {
	if pollNoticeNumber.MatchString(topic) {
		return true
	}
	total, registered := pollSampleFields(topic)
	return answerHas(topic, pollInstituteNames...) &&
		(total || registered || asksWhetherAllRegistered(topic) || answerHas(topic, "effectif utile", "base utile",
			"premiere publication", "premiere diffusion", "commanditaire", "commanditaires", "a commande", "ont commande"))
}

func pollSampleFields(topic string) (total, registered bool) {
	total = answerHas(topic, "effectif total", "echantillon total", "echantillon initial",
		"nombre total de personnes", "nombre de personnes interrogees", "combien de personnes ont ete interrogees") ||
		answerHas(topic, "effectif", "effectifs", "base", "bases", "echantillon") &&
			answerHas(topic, "ensemble du terrain", "ensemble de l enquete")
	registered = answerHas(topic, "inscrits", "inscrites") &&
		answerHas(topic, "combien", "nombre", "effectif")
	return total, registered
}

var pollCommissionerSeparator = regexp.MustCompile(`(?i)\s*[,;]\s*|\s+et\s+`)

func pollCommissionerMatches(topic, commissioner string) int {
	matches := 0
	for _, partner := range pollCommissioners(commissioner) {
		if answerHas(topic, normalize(partner)) {
			matches++
		}
	}
	return matches
}

func pollCommissioners(text string) []string {
	var names []string
	for _, part := range pollCommissionerSeparator.Split(text, -1) {
		name := strings.TrimSpace(part)
		if strings.HasPrefix(strings.ToLower(name), "avec ") {
			name = strings.TrimSpace(name[len("avec "):])
		}
		if name != "" && !slices.Contains(names, name) {
			names = append(names, name)
		}
	}
	return names
}

var pollNoticeLabelLead = regexp.MustCompile(`\bnotice (?:porte sur|concerne|mentionne|cite|intitulee?|est intitulee?|s intitule|au libelle) `)
var pollNoticeCommissioner = regexp.MustCompile(`\b(?:` + strings.Join(pollInstituteNames, "|") + `)(?: fiducial)? (?:pour|commandee? par) (.+?) (?:dont la notice|dont le libelle|avec la notice|dans la notice|notice|publiee?|diffusee?)\b`)
var pollNoticePublicationMonth = regexp.MustCompile(`\b(?:publiee?s?|diffusee?s?|publication|diffusion) en ((?:` + strings.Join(answerMonths, "|") + `) [0-9]{4})\b`)
var pollNoticeLabelDate = regexp.MustCompile(`\b(?:(?:publiee?|diffusee?) )?(?:en|de|du|le) (?:(?:` + strings.Join(answerMonths, "|") + `) [0-9]{4}|` + pollDatePattern + `|[0-9]{4})\b`)

func normalizePollNoticeLabel(text string) string {
	text = normalize(text)
	for _, article := range []string{"les ", "des ", "la ", "le ", "l "} {
		if label, found := strings.CutPrefix(text, article); found {
			return label
		}
	}
	return text
}

// A label quoted from a notice identifies the document, not a result table.
// Compare it only to labels verified against that document's own PDF hash.
type pollNoticeQuery struct {
	label, commissioner, publicationMonth string
}

func requestedPollNoticeQuery(topic string) pollNoticeQuery {
	lead := pollNoticeLabelLead.FindStringIndex(topic)
	if lead == nil {
		return pollNoticeQuery{}
	}
	label := topic[lead[1]:]
	if qualifier := pollNoticeLabelDate.FindStringIndex(label); qualifier != nil {
		label = label[:qualifier[0]]
	}
	query := pollNoticeQuery{label: normalizePollNoticeLabel(label)}
	if match := pollNoticeCommissioner.FindStringSubmatch(topic); len(match) > 1 {
		query.commissioner = match[1]
	}
	if match := pollNoticePublicationMonth.FindStringSubmatch(topic); len(match) > 1 {
		query.publicationMonth = economyPeriod(match[1])
	}
	return query
}

func (q pollNoticeQuery) matches(c *snapshot, row record) bool {
	if q.label == "" {
		return true
	}
	if c.pollPassages == nil || q.publicationMonth != "" && !pollPeriodMatches(row, q.publicationMonth, false) {
		return false
	}
	if q.commissioner != "" && normalize(row.str("commissioner")) != q.commissioner &&
		!slices.ContainsFunc(pollCommissioners(row.str("commissioner")), func(name string) bool { return normalize(name) == q.commissioner }) {
		return false
	}
	return slices.Contains(c.pollPassages.labels[c.pollPassageDocument(row)], q.label)
}

type pollSurveyFields struct {
	start, end, commissioners, firstPublication bool
}

func requestedPollSurveyFields(topic string) pollSurveyFields {
	query := pollSurveyFields{
		commissioners:    answerHas(topic, "commanditaire", "commanditaires", "a commande", "ont commande", "qui commande", "qui a commande"),
		firstPublication: answerHas(topic, "premiere publication", "premiere diffusion"),
	}
	if !answerHas(topic, "terrain", "interviews", "entretiens", "collecte") {
		return query
	}
	query.start = answerHas(topic, "debut", "commence", "commencent", "commencee", "premier jour", "ont debute")
	query.end = answerHas(topic, "fin", "termine", "terminent", "terminee", "termines", "terminees", "dernier jour", "derniere journee", "acheve", "achevent", "achevee", "acheves", "achevees", "cloture")
	if !query.start && !query.end && answerHas(topic, "date", "dates") {
		query.start, query.end = true, true
	}
	return query
}

func (c *snapshot) addPollFirstPublication(item *answerItem, row record) bool {
	var publication struct {
		Status, Date, SourceID, SourceURL string
		Page                              int
	}
	if json.Unmarshal(row["firstPublication"], &publication) != nil || publication.Status != "verifiee" ||
		!dayOK(publication.Date) || publication.Page < 1 || publication.Page > 1000 ||
		publication.SourceID == "" || len(item.Facts) == answerFactLimit {
		return false
	}
	page := strconv.Itoa(publication.Page)
	ref := reference{SourceID: publication.SourceID, Locator: "Première publication · page " + page, Fragment: "page=" + page}
	proof := c.answerCitation(ref)
	if proof.URL == "" || proof.URL != publication.SourceURL || proof.Document == "" || proof.ID == "" {
		return false
	}
	proof = c.pollNoticeCitation(row, ref)
	proof.ID += ":page-" + page
	if id := item.retainPollCitation(proof); id != "" {
		item.Facts = append(item.Facts, answerFact{Label: "Première publication", Value: publication.Date, SourceID: id, URLSource: proof.URL})
		return true
	}
	return false
}

func (c *snapshot) addPollSurveyFacts(item *answerItem, row record, fields pollSurveyFields, source string) bool {
	missing := false
	for _, field := range []struct {
		requested  bool
		key, label string
	}{
		{fields.start, "fieldworkStart", "Début du terrain"},
		{fields.end, "fieldworkEnd", "Fin du terrain"},
	} {
		if !field.requested {
			continue
		}
		if date := row.str(field.key); !dayOK(date) || !c.appendPollFact(item, row, field.key, source, answerFact{Label: field.label, Value: date}) {
			missing = true
		}
	}
	if fields.commissioners {
		names := pollCommissioners(row.str("commissioner"))
		missing = missing || len(names) == 0
		for _, name := range names {
			if !c.appendPollFact(item, row, "commissioner", source, answerFact{Label: "Commanditaire", Value: name}) {
				missing = true
				break
			}
		}
	}
	return missing
}

var pollDatePattern = `[0-9]{4} [0-9]{2} [0-9]{2}|[0-9]{1,2}(?:er)? (?:` + strings.Join(answerMonths, "|") + `) [0-9]{4}`
var completePollDate = regexp.MustCompile(`\b(?:` + pollDatePattern + `)\b`)
var fullPollDays = regexp.MustCompile(`\b(?:du|entre) (` + pollDatePattern + `) (?:au|et) (` + pollDatePattern + `)\b`)
var compactPollDays = regexp.MustCompile(`\b([0-9]{1,2})(?:er)? (?:a|au|et) (?:le )?([0-9]{1,2})(?:er)? (` + strings.Join(answerMonths, "|") + `)(?: ([0-9]{4}))?\b`)

const pollPublicationLead = `\b(?:(?:publie|diffuse)e?s? (?:le |du )?|(?:date de )?publication (?:le|du|au) )`

var pollPublicationClause = regexp.MustCompile(pollPublicationLead + `(?:` + pollDatePattern + `)\b`)
var pairedPollPublication = regexp.MustCompile(pollPublicationClause.String() + ` (?:et|ou) (?:le )?(?:` + pollDatePattern + `)\b`)
var incompletePollPublication = regexp.MustCompile(`\b(?:(?:publie|diffuse)e?s? (?:le|du)|(?:date de )?publication (?:le|du|au)) [0-9]`)

func asksPublishedPresidentialSurveys(text string) bool {
	return answerHas(text, "enquete de la presidentielle", "enquetes de la presidentielle", "enquete electorale", "enquetes electorales") &&
		pollPublicationClause.MatchString(text) &&
		!answerHas(text, "journaliste", "journalistes", "journalistique", "journalistiques", "judiciaire", "judiciaires", "policiere", "policieres")
}

func calendarPollDate(text string) string {
	if value := strings.ReplaceAll(text, " ", "-"); dayOK(value) {
		return value
	}
	if dates := answerDates(text); len(dates) == 1 {
		return dates[0]
	}
	return ""
}

func pollPublicationConstraint(topic string) (publication, other string, valid bool) {
	valid = !pairedPollPublication.MatchString(topic)
	// Remove only the occurrence identified as a publication. The same day
	// can independently appear in a fieldwork clause.
	other = pollPublicationClause.ReplaceAllStringFunc(topic, func(clause string) string {
		value := calendarPollDate(completePollDate.FindString(clause))
		if value == "" || publication != "" && publication != value {
			valid = false
		}
		publication = value
		return " "
	})
	other = strings.Join(strings.Fields(other), " ")
	return publication, other, valid && !incompletePollPublication.MatchString(other)
}

func pollOtherDates(topic string) ([]string, bool) {
	dates := []string{}
	for _, text := range completePollDate.FindAllString(topic, -1) {
		value := calendarPollDate(text)
		if value == "" {
			return nil, false
		}
		if !slices.Contains(dates, value) {
			dates = append(dates, value)
		}
	}
	return dates, true
}

type pollFieldworkRange struct {
	start, end string
}

func requestedPollFieldwork(topic string) (pollFieldworkRange, bool) {
	if match := fullPollDays.FindStringSubmatch(topic); match != nil {
		start, end := calendarPollDate(match[1]), calendarPollDate(match[2])
		return pollFieldworkRange{start, end}, start != "" && end != "" && start <= end
	}
	match := compactPollDays.FindStringSubmatch(topic)
	if match == nil {
		return pollFieldworkRange{}, true
	}
	month := slices.Index(answerMonths, match[3]) + 1
	day := func(value string) string {
		number, _ := strconv.Atoi(value)
		return fmt.Sprintf("-%02d-%02d", month, number)
	}
	start, end := day(match[1]), day(match[2])
	validationYear := match[4]
	if validationYear == "" {
		validationYear = "2000"
	}
	if start > end || !dayOK(validationYear+start) || !dayOK(validationYear+end) {
		return pollFieldworkRange{}, false
	}
	if match[4] != "" {
		start, end = match[4]+start, match[4]+end
	}
	return pollFieldworkRange{start, end}, true
}

func (d pollFieldworkRange) matches(row record) bool {
	if d.start == "" {
		return true
	}
	start, end := row.str("fieldworkStart"), row.str("fieldworkEnd")
	return dayOK(start) && dayOK(end) && strings.HasSuffix(start, d.start) && strings.HasSuffix(end, d.end)
}

func (c *snapshot) addPollSample(item *answerItem, row record, period, source string, total, registered bool) bool {
	missing := false
	for _, field := range []struct {
		requested  bool
		key, label string
	}{
		{total, "sampleSize", "Effectif total interrogé"},
		{registered, "registeredSample", "Effectif inscrit sur les listes électorales"},
	} {
		if !field.requested {
			continue
		}
		value, err := strconv.ParseInt(string(row[field.key]), 10, 64)
		if err != nil || value <= 0 || !c.appendPollFact(item, row, field.key, source, answerFact{
			Label: field.label, Value: strconv.FormatInt(value, 10), Unit: "personnes", Period: period,
		}) {
			missing = true
		}
	}
	return missing
}

func asksWhetherAllRegistered(topic string) bool {
	return answerHas(topic, "etaient ils inscrits", "etaient elles inscrites", "tous inscrits", "toutes inscrites",
		"tous les participants etaient", "toutes les personnes interrogees etaient") &&
		answerHas(topic, "listes electorales")
}

func (c *snapshot) addAllRegistered(item *answerItem, row record, period, source string) bool {
	total, e1 := strconv.ParseInt(string(row["sampleSize"]), 10, 64)
	registered, e2 := strconv.ParseInt(string(row["registeredSample"]), 10, 64)
	if e1 != nil || e2 != nil || total <= 0 || registered <= 0 || registered > total || source == "" || len(item.Facts) == answerFactLimit {
		return false
	}
	fact := answerFact{
		Label: "Toutes les personnes interrogées étaient-elles inscrites ?", Value: "Non", Period: period, SourceID: source,
		Basis: fmt.Sprintf("%d inscrits sur %d personnes interrogées", registered, total),
	}
	if registered == total {
		fact.Value = "Oui"
	}
	a := c.pollPassageSource(row, "sampleSize", strconv.FormatInt(total, 10))
	b := c.pollPassageSource(row, "registeredSample", strconv.FormatInt(registered, 10))
	if a.ID != "" && a.URL == b.URL {
		if id := item.retainPollCitation(a); id != "" {
			fact.SourceID, fact.URLSource = id, a.URL
		}
	} else {
		// The conclusion spans the whole notice when the two counts are on
		// different pages. Keep each known location available to the reader.
		for _, page := range []answerSource{a, b} {
			if page.ID != "" {
				item.retainPollCitation(page)
			}
		}
	}
	item.Facts = append(item.Facts, fact)
	return true
}

// Voting intentions and opinion questions can name the same pollster.
func asksPollScenario(text string) bool {
	return (answerHas(text, pollInstituteNames...) || answerHas(text, "presitrack")) && answerHas(text, "duel", "premier tour", "second tour", "deuxieme tour", "face a", "intentions de vote")
}

var pollNonResponse = strings.NewReplacer("sans intention", "", "sans choix", "")

func jointPollScenario(topic string, people []candidate) bool {
	topic = pollNonResponse.Replace(topic)
	return len(people) > 1 && !answerHas(topic, "ou", "ni", "sans", "respectivement selon", "differents scenarios", "chaque scenario") &&
		answerHas(topic, "duel", "face a", "contre", "opposait", "entre", "avec", "meme temps", "incluant", "tous candidats", "chacun")
}

// A methodological notice cannot establish scenario results. Use the
// separately registered results document and page, or leave them uncited.
func (c *snapshot) pollResultSource(row record, notice answerSource) answerSource {
	if row.str("noticeRole") != "methodologie" {
		return notice
	}
	return c.pollReportPage(row)
}
func (c *snapshot) pollReportPage(row record) answerSource {
	var page int
	if json.Unmarshal(row["resultPage"], &page) != nil || page <= 0 {
		return answerSource{}
	}
	return c.answerCitation(reference{SourceID: row.str("resultSource"), Fragment: fmt.Sprintf("page=%d", page), Locator: fmt.Sprintf("Résultats, page %d", page)})
}

// Names that follow "sans ... ni ..." constrain the tested list. They are
// not candidates for whom we should report a score.
type pollLineup struct {
	excluded        []candidate
	size            int
	expanded, track bool
}

var pollListSize = regexp.MustCompile(`\b(?:liste|scenario|hypothese|offre) (?:a|de|avec|comptant) ([a-z0-9]+) candidats?\b`)

func requestedPollLineup(question string, people []candidate) (pollLineup, []candidate, bool) {
	text := normalize(question)
	filter := pollLineup{track: answerHas(text, "presitrack"), expanded: answerHas(text, "offre elargie", "liste elargie", "scenario elargi")}
	sizes := pollListSize.FindAllStringSubmatch(text, 2)
	if len(sizes) > 1 {
		return filter, nil, false
	}
	if len(sizes) == 1 {
		n, err := strconv.Atoi(sizes[0][1])
		if err != nil {
			n = slices.Index(smallCardinals, sizes[0][1])
		}
		if n < 2 || n > 99 {
			return filter, nil, false
		}
		filter.size = n
	}
	text = pollNonResponse.Replace(text)
	before, rest, ok := strings.Cut(" "+text+" ", " sans ")
	if !ok {
		return filter, people, true
	}
	if answerHas(text, "avec ou sans", "ou sans") || answerHas(rest, "sans") {
		return filter, nil, false
	}
	keep := slices.Clone(people)
	for {
		found, longest := -1, 0
		for i, p := range keep {
			for _, name := range append(answerCandidateAliases(p), normalize(p.Name)) {
				if name == "" || !strings.HasPrefix(rest, name+" ") {
					continue
				}
				if len(name) > longest {
					found, longest = i, len(name)
				} else if len(name) == longest && found != i {
					found = -1
				}
			}
		}
		if found < 0 {
			return filter, nil, false
		}
		rest = rest[longest+1:]
		if answerHas(before+" "+rest, append(answerCandidateAliases(keep[found]), normalize(keep[found].Name))...) {
			return filter, nil, false
		}
		filter.excluded = append(filter.excluded, keep[found])
		keep = slices.Delete(keep, found, found+1)
		if !strings.HasPrefix(rest, "ni ") {
			break
		}
		rest = strings.TrimPrefix(rest, "ni ")
	}
	return filter, keep, len(keep) > 0 && !strings.HasPrefix(rest, "ou ") && !strings.HasPrefix(rest, "et ")
}

func (filter pollLineup) matches(c *snapshot, row record, people []candidate) bool {
	if filter.track && !answerHas(normalize(c.bySource[row.str("noticeSource")].Title+" "+c.bySource[row.str("resultSource")].Title), "presitrack") {
		return false
	}
	if filter.expanded && !answerHas(normalize(row.str("scenario")), "offre elargie", "liste elargie", "scenario elargi") {
		return false
	}
	if filter.size == 0 && len(filter.excluded) == 0 {
		return true
	}
	var results []struct{ ID string }
	if json.Unmarshal(row["results"], &results) != nil || filter.size > 0 && filter.size != len(results) {
		return false
	}
	for _, candidate := range filter.excluded {
		for _, result := range results {
			if result.ID == candidate.ID {
				return false
			}
		}
	}
	return retrievalPollScenarioIncludes(row, people)
}
