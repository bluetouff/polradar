package main

import (
	"cmp"
	"context"
	"math"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode"
)

var debateClock = regexp.MustCompile(`(?i)\b(?:(\d{1,2})\s*h\s*)?(\d{1,2})\s*min\s*(\d{1,2})(?:\s*s)?\b|\b(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\b`)
var debateYouTubeID = regexp.MustCompile(`^[A-Za-z0-9_-]{11}$`)

func debateSeconds(locator string) (int, bool) {
	match := debateClock.FindStringSubmatch(locator)
	if match == nil {
		return 0, false
	}
	parts := match[1:4]
	if parts[1] == "" {
		parts = match[4:7]
	}
	hours, _ := strconv.Atoi(parts[0])
	minutes, _ := strconv.Atoi(parts[1])
	seconds, _ := strconv.Atoi(parts[2])
	return hours*3600 + minutes*60 + seconds, seconds < 60
}

func youtubeDebateURL(link string) *url.URL {
	u, err := url.Parse(link)
	if err != nil || u.Scheme != "https" || u.Host != "www.youtube.com" || u.User != nil {
		return nil
	}
	if slug, live := strings.CutPrefix(u.Path, "/live/"); live && debateYouTubeID.MatchString(slug) ||
		u.Path == "/watch" && len(u.Query()["v"]) == 1 && debateYouTubeID.MatchString(u.Query().Get("v")) {
		return u
	}
	return nil
}

// The Débats export can correct a YouTube cue relative to the source catalogue.
// Accept the difference only on the same HTTPS video and with the same other parameters.
func sameDebateVideo(a, b string) bool {
	if a == b {
		return true
	}
	u, v := youtubeDebateURL(a), youtubeDebateURL(b)
	if u == nil || v == nil || u.Path != v.Path {
		return false
	}
	x, firstErr := url.ParseQuery(u.RawQuery)
	y, secondErr := url.ParseQuery(v.RawQuery)
	if firstErr != nil || secondErr != nil {
		return false
	}
	x.Del("t")
	y.Del("t")
	return x.Encode() == y.Encode()
}

func debateVideoCue(link, locator string) string {
	u := youtubeDebateURL(link)
	start, ok := debateSeconds(locator)
	if u == nil || !ok || u.Fragment != "" {
		return link
	}
	q := u.Query()
	if q.Has("start") {
		return link
	}
	if old, err := strconv.Atoi(strings.TrimSuffix(q.Get("t"), "s")); err == nil && old >= start-10 && old <= start+2 {
		return link
	}
	q.Set("t", strconv.Itoa(start)+"s")
	u.RawQuery = q.Encode()
	return u.String()
}

func timedDebateSource(source answerSource) bool {
	if _, ok := debateSeconds(source.Passage); !ok {
		return false
	}
	if youtubeDebateURL(source.URL) != nil {
		return true
	}
	u, err := url.Parse(source.URL)
	return err == nil && u.Scheme == "https" && u.User == nil &&
		(u.Host == "www.dailymotion.com" && strings.HasPrefix(u.Path, "/video/") ||
			u.Host == "www.tf1info.fr" && strings.HasPrefix(u.Path, "/replay-lci/videos/"))
}

type debateQuery struct {
	person   candidate
	terms    []string
	topic    string
	language string
	archive  bool
}

var debateQuestionNoise = wordSet(`
  apres following cas avis position idee sujet mesure solution methode selon dont propos propose proposer proposee proposition question ferait serait seraient veut voudrait garderait demanderait
  moment partir attendre donner rendre prend prendre place met mettre laisserait voudrais faudrait devrait souhaite aimerait concerne proposait agissait disposition outil
  take put make making made keep let help deal use set look happen plan propose proposed proposal suggest suggested involve involved call bring aim expect way means part idea issue talk speaks spoke speak decide become available tool
`)

var debatePhraseTerms = strings.NewReplacer(
	" intelligence artificielle ", " ia ",
	" alliance atlantique ", " otan ",
	" se prononcer ", " voter ",
	" batiments militaires ", " caserne ",
	" net land take ", " artificialisation ",
	" coup de pouce ", " aide ",
	" minimum legal ", " smic ",
	" apres prelevements ", " nets ",
	" equipe ministerielle ", " gouvernement ministres ",
	" in place of ", " replace ",
	" dernier mot ", " decision ",
	" final say ", " authority ",
)

var debateArchiveContext = strings.NewReplacer("avant son retrait", "", "before withdrawing", "")

var debateLexicalFamily = func() map[string]string {
	out := map[string]string{}
	for _, group := range []string{
		"consider considering", "condamnation condamner condemn condemnation", "sanction sanctionner sanctionne penalize penalise",
		"ambassadeur ambassador", "convoquer convocation summon summoned", "rappel rappeler recall recalling",
		"frappe attaque strike attack", "europe europeen europeenne european",
		"ia ai", "marine naval navale navy ship warship navire", "ukraine kyiv kiev ukrainien ukrainienne ukrainian",
		"militaire military soldat troop", "aide appui soutien aid support assistance", "otan nato",
		"eau water canalisation pipe pipeline", "prix cout price tarif cost", "sargasse sargassum algue seaweed",
		"antillais antillaise antilles caribbean caraibes", "littoral cote plage shore beach beache coast",
		"collecte ramasser recueillir collect gather", "renovation renover renovate refurbished refurbishment reparer repair",
		"outremer ultramarin overseas", "hopital hospital", "enfant child children kid pediatrique pediatric paediatric",
		"ecole scolaire scolarite schooling school education educatif educational learning", "eleve student pupil etudiant etudient",
		"enseignant professeur teacher", "examen epreuve exam test examination", "baccalaureat bac baccalaureate",
		"formation instruction training instruire", "critere criterion criteria condition requirement circumstance",
		"parlement parliament parlementaire depute assembly mp assemblee", "dissolution dissoudre dissolve dissout dissolving",
		"election legislative", "majorite majority", "president presidentiel presidential elysee presidency", "mandat tenure term",
		"renouveler renouvelable renouvellement reelection", "annuel annuelle annually annual year yearly an ans annee",
		"constitution constitutionnel constitutional", "voter votation ballot vote referendum electeur elector electorate",
		"universite university universitaire", "selection admission recruter recruit admit admitting",
		"controle control supervision", "syndicat union syndical", "juge magistrat judge judiciary magistrate",
		"interdire interdiction ban outlaw prohibition", "impot taxe tax fiscalite taxation fiscal duties duty",
		"succession heritage heriter heritent inherit inheritance", "logement loger habitation housing home house",
		"emploi travail employment job employee salarie worker ouvrier", "fermer ferme fermeture close closure closes",
		"indemniser indemnisation compensation indemnity indemnite indemnise", "argent fonds finance financer financing fund funding",
		"pret emprunt loan lending", "banque bancaire banking bank", "depot deposit", "achat payer buy purchasing purchase acheteur",
		"voiture automobile car vehicule vehicle", "batterie electrique electric battery", "industrie industriel manufacturing fabriquer fabrique produced",
		"medical medicale sante health", "derogation exception exemption souplesse flexibilite temporary temporarily experimental",
		"etablir definir fix determine setting", "paix peace", "regle rule regulation reglement norme standard",
		"transport trajet deplacement travel trip", "chauffage heating chauffe", "emettre emission allowance quota",
		"public publique state", "quitter retire retirer withdraw leave sortir retrait", "moratoire moratorium suspend suspendre",
		"vent wind eolien eolienne", "caserne barrack", "vacant inoccupe desaffecte vide disused unused empty",
		"artificialisation urbanisation development urbaniser", "sol soil land", "territoire area",
		"barrage dam hydroelectric", "prive private privatiser privatisation privatise", "envoi colis package parcel paquet shipment",
		"confiance confidence censure censurer renverser topple", "reseau network", "programme program",
		"gouvernement government cabinet", "nommer nommerait appoint", "victoire elected won",
		"reexamen revue review reviewing", "confier confierait",
		"construction construire chantier building", "permis permit autoriser approving", "remplacer replace",
		"divulguer disclose publier transparence transparent", "adherer adhesion join membership membre member",
	} {
		terms := strings.Fields(group)
		for _, term := range terms {
			out[term] = terms[0]
		}
	}
	return out
}()

func debateTerms(text, language string) []string {
	text = debatePhraseTerms.Replace(" " + normalize(text) + " ")
	var terms []string
	if language == "en" {
		terms = englishProseTerms(strings.ReplaceAll(text, " un ", " onu "))
	} else {
		terms = retrievalTerms(text)
	}
	terms = slices.DeleteFunc(terms, func(w string) bool { return debateQuestionNoise[w] })
	for i, word := range terms {
		stem := word
		if len(word) >= 5 {
			stem = strings.TrimSuffix(word, "s")
		}
		terms[i] = cmp.Or(debateLexicalFamily[word], debateLexicalFamily[stem], stem)
	}
	slices.Sort(terms)
	return slices.Compact(terms)
}

func (c *snapshot) prepareDebateQuery(args answerArgs, language string) *debateQuery {
	if c.contract.major("debats") != dataMajor || args.Constraints != nil || len(args.Include) != 0 || !strings.HasSuffix(strings.TrimSpace(args.Question), "?") ||
		strings.ContainsAny(args.Question, "\"«»“”") || strings.Contains(args.Question, "://") {
		return nil
	}
	text := normalize(args.Question)
	people, homonyms, topic := c.answerCandidateMatches(text)
	if len(people) != 1 || len(homonyms) != 0 || answerHas(topic, "programme", "manifesto", "as of", "a la date", "sondage", "poll", "suffrages", "scrutin", "a vote", "voted", "droit en vigueur") {
		return nil
	}
	archive := people[0].WithdrawnOn != ""
	if archive && !answerHas(topic, "avait", "did", "proposait", "previously", "avant son retrait", "before withdrawing") && !asksRetrievalArchive(topic) {
		return nil
	}
	terms := debateTerms(topic, language)
	if len(terms) < 2 || len(terms) > 18 {
		return nil
	}
	return &debateQuery{person: people[0], terms: terms, topic: topic, language: language, archive: archive}
}

func (c *snapshot) rankDebatePassage(index *retrievalIndex, query debateQuery) (int, bool) {
	ids := index.debates[query.person.ID]
	if len(ids) == 0 {
		return 0, false
	}
	var english englishEdition
	if query.language == "en" {
		var err error
		english, err = c.englishEdition()
		if err != nil {
			return 0, false
		}
	}
	type match struct {
		id          int
		weights     []int
		hits, title int
		score       float64
	}
	byTerm := make([]int, len(query.terms))
	orientationTerms := make([]int, len(query.terms))
	var hits, orientations []match
	for _, id := range ids {
		item := index.items[id].item
		if item.Status != "campagne" && item.Status != "orientation" && !(query.archive && item.Status == "archive") {
			continue
		}
		title, summary := item.Title, item.Summary
		if query.language == "en" {
			copy, ok := english.policies[item.Version]
			if !ok || copy.Review != "editorial" || !strings.Contains(item.URL, "/"+copy.ID+"/") {
				continue
			}
			title, summary = copy.Title, copy.Summary
		}
		head := tokenSet(debateTerms(title, query.language))
		body := tokenSet(debateTerms(summary, query.language))
		source := item.Sources[0]
		passage := tokenSet(debateTerms(source.Passage+" "+source.Document, "fr"))
		m := match{id: id, weights: make([]int, len(query.terms))}
		if publisher := c.bySource[source.ID]; publisher.Kind == "presse" && answerHas(query.topic, normalize(publisher.Publisher)) {
			m.score = 7
		}
		frequency := byTerm
		if item.Status == "orientation" {
			frequency = orientationTerms
		}
		for j, term := range query.terms {
			switch {
			case head[term]:
				m.title++
				m.weights[j] = 4
			case passage[term]:
				m.weights[j] = 3
			case body[term]:
				m.weights[j] = 2
			default:
				continue
			}
			frequency[j]++
			m.hits++
		}
		if item.Status == "orientation" {
			if m.title > 0 && m.hits >= 2 {
				orientations = append(orientations, m)
			}
		} else if m.hits >= 2 && (m.title != 0 || m.hits >= 3) {
			hits = append(hits, m)
		}
	}
	// The orientation index is a fallback. A nearby interview on the
	// same topic must not displace or reweight a campaign proposal.
	if len(hits) == 0 {
		hits, byTerm = orientations, orientationTerms
	}
	for i, m := range hits {
		for j, weight := range m.weights {
			hits[i].score += float64(weight) * (1 + math.Log1p(float64(len(ids))/float64(1+byTerm[j])))
		}
	}
	slices.SortFunc(hits, func(a, b match) int {
		x, y := index.items[a.id].item, index.items[b.id].item
		return cmp.Or(cmp.Compare(b.score, a.score), cmp.Compare(y.Date, x.Date), cmp.Compare(x.ID, y.ID))
	})
	if len(hits) == 0 {
		return 0, false
	}
	best := hits[0]
	if best.score < 9 {
		return 0, false
	}
	bestURL := index.items[best.id].item.URL
	for _, m := range hits[1:] {
		if pageOfDebate(bestURL) != pageOfDebate(index.items[m.id].item.URL) {
			if m.score >= best.score*.92 || index.items[best.id].item.Status == "orientation" && !distinguishesDebate(best.weights, m.weights) {
				return 0, false
			}
		}
	}
	return best.id, true
}

// Do not choose an orientation based solely on words shared by several
// extracts (e.g. the place and event from a single interview).
func distinguishesDebate(best, other []int) bool {
	for j, w := range best {
		if w != 0 && other[j] == 0 {
			return true
		}
	}
	return false
}

func pageOfDebate(link string) string {
	page, _, _ := strings.Cut(link, "#")
	return page
}

func (c *snapshot) debateAnswerItem(item answerItem) answerItem {
	if slug, ok := strings.CutPrefix(pageOfDebate(item.URL), site+"/mesures/"); ok {
		id := strings.TrimSuffix(slug, "/")
		if n, known := c.byID[id]; known && c.Measures[n].Candidate == item.Person {
			item.ID = id
		}
	}
	return item
}

func (c *snapshot) recoverDebatePassage(ctx context.Context, result *documentaryAnswer, query debateQuery) error {
	// Ranking a nearby video cannot resolve an explicit number, exclusion,
	// comparison or condition left unanswered by the documentary selectors.
	topic := debateArchiveContext.Replace(query.topic)
	// A lexical proposal match may predate video recovery. Keep the
	// record and its citations, but never certify a missing detail.
	if result.Intent == "proposition" && result.State == "documente" && len(result.Results) == 1 {
		first := result.Results[0]
		if first.Status == "campagne" && first.Person == query.person.ID && slices.ContainsFunc(first.Sources, timedDebateSource) {
			var translated englishItemPresentation
			if query.language == "en" {
				ed, err := c.englishEdition()
				if err != nil {
					return err
				}
				translated = ed.policies[first.Version]
			}
			if campaignUnsupportedDetail(topic, first, translated) {
				result.describe("partiel", "precision_non_etablie", "La fiche documente la proposition mais ne permet pas de confirmer la précision demandée.")
			}
		}
		return nil
	}
	referendum := result.Intent == "scrutin" && answerHas(topic, "public vote", "referendum") && answerHas(topic, "would", "propose", "proposes")
	if result.Absence != nil || result.specificScope ||
		!referendum && !answerHas(result.Intent, "proposition", "source", "territoire") ||
		!answerHas(result.Reason, "aucune_correspondance", "sujet_a_preciser", "mesure_a_preciser", "commune_a_preciser", "passage_pertinent") {
		return nil
	}
	restricted := strings.ContainsFunc(topic, unicode.IsDigit) || programmeMetricQuestion.MatchString(topic) ||
		answerHas(topic, "sans", "sauf", "hors", "uniquement", "seulement", "avant", "en cas de", "a condition", "a titre personnel", "without", "except", "only", "before", "unless", "how many", "how much")
	return c.retrieval.withIndex(ctx, c, func(index *retrievalIndex) {
		id, found := c.rankDebatePassage(index, query)
		if !found {
			return
		}
		item := c.debateAnswerItem(index.items[id].item)
		if (result.Intent == "proposition" || referendum || result.Intent == "territoire" && query.archive) &&
			c.completeCampaignVideo(result, query, item) {
			return
		}
		if restricted || referendum {
			return
		}
		if answerHas(topic, "apres", "after") && !debateEventMatches(topic, item) {
			return
		}
		covered := result.Intent == "proposition" && c.coversDebatePosition(query, item)
		if len(result.Results) != 0 {
			first := &result.Results[0]
			if pageOfDebate(first.URL) == pageOfDebate(item.URL) {
				first.Sources = slices.Clone(first.Sources)
				first.addSource(item.Sources[0])
				if covered && len(result.Results) == 1 && first.ID == item.ID && first.Version == item.Version &&
					first.Summary == item.Summary && len(first.Sources) == 1 && sameDebateCitation(first.Sources[0], item.Sources[0]) {
					result.finish(1, debatePositionExplanation)
				}
				return
			}
			if result.Reason != "passage_pertinent" || len(result.Results) != 1 || first.Person != query.person.ID {
				return
			}
			result.addRelatedDocument(*first, strings.Join(query.terms, " "))
			result.Results = result.Results[:0]
		}
		// A retrieved source cannot simultaneously be an unverified lead.
		result.Leads = slices.DeleteFunc(result.Leads, func(link answerLink) bool {
			return pageOfDebate(link.URL) == pageOfDebate(item.URL)
		})
		result.Results = append(result.Results, item)
		result.Coverage.URL = item.URL
		result.finish(1, debatePositionExplanation)
		if !covered {
			result.describe("partiel", "passage_pertinent", "La fiche renvoie au passage filmé le plus proche de la question. Vérifiez le repère et les précisions données dans l’intervention.")
		}
	})
}

const debatePositionExplanation = "La fiche et le passage cité documentent cette prise de position."

// The video export may omit the separate, un-timed publication link.
func sameDebateCitation(a, b answerSource) bool {
	return a.ID != "" && a.ID == b.ID && a.URL == b.URL && a.Passage == b.Passage &&
		a.Document == b.Document && a.Publication == b.Publication && a.Consultation == b.Consultation
}

// Ranking alone is not evidence. Only restate a current, personally
// attributed position supported by one timed reference. The reviewed
// translation is for matching, never for replacing the source.
func (c *snapshot) coversDebatePosition(query debateQuery, item answerItem) bool {
	n, ok := c.byID[item.ID]
	if !ok || query.archive || item.Status != "orientation" || len(item.Sources) != 1 ||
		answerHas(query.topic, "pas", "non", "jamais", "not", "never", "if", "si", "condition", "conditions", "quand", "when") {
		return false
	}
	m := c.Measures[n]
	if !programmeAuthorMatches(m, query.person, "personnel") || m.Scope != item.Status || len(m.SourceRefs) != 1 ||
		m.Candidate != query.person.ID || item.Person != m.Candidate || item.Version != m.ID+"-v"+strconv.Itoa(m.Revision) ||
		item.URL != measureURL(m.ID, m.Revision) || m.Description == "" || item.Summary != m.Description {
		return false
	}
	source := c.answerCitation(m.SourceRefs[0])
	if !sameDebateCitation(source, item.Sources[0]) || !timedDebateSource(source) {
		return false
	}
	title, summary := m.Title, m.Description
	if query.language == "en" {
		edition, err := c.englishEdition()
		if err != nil {
			return false
		}
		policy := edition.policies[item.Version]
		if policy.ID != m.ID || policy.Review != "editorial" || policy.Summary == "" {
			return false
		}
		title, summary = policy.Title, policy.Summary
	}
	return debatePositionSupported(query, title, summary, m.Description, source.Passage)
}

// A past event can identify the interview. Keep the temporal guard for
// deadlines, eligibility and anything not found in the cited position.
const debateAttackPlace = `(?:frappes?|attaques?) (?:sur |contre |a |en |de |au )`

var debateAttackLocation = regexp.MustCompile(`\b` + debateAttackPlace + `([a-z]+)\b`)
var debateAttackContext = regexp.MustCompile(`\b(?:apres (?:les |l )?` + debateAttackPlace + `|after (?:the )?(?:strikes?|attacks?) (?:on |against |in ))([a-z]+)$`)

func debateEventMatches(topic string, item answerItem) bool {
	event := debateAttackContext.FindStringSubmatch(topic)
	if event == nil || item.Status != "orientation" || answerHas(strings.TrimSuffix(topic, event[0]), "after", "apres") {
		return false
	}
	text := normalize(item.Title + " " + item.Summary)
	for _, match := range debateAttackLocation.FindAllStringSubmatch(text, -1) {
		if match[1] == event[1] {
			return true
		}
	}
	return false
}
