package main

import (
	"context"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

const (
	answerTool        = "polradar_answer"
	answerLimit       = 3
	answerMaxQuestion = 300
	answerFactLimit   = 8
)

type answerArgs struct {
	Offset           int                `json:"offset,omitempty" jsonschema:"Décalage renvoyé par couverture.suivant en mode recherche. Fournir expectedRevision pour continuer dans la même édition."`
	Mode             string             `json:"mode,omitempty" jsonschema:"recherche pour retrouver des documents par mots ou par identifiant du catalogue public."`
	Question         string             `json:"question,omitempty" jsonschema:"Question documentaire, jusqu’à 300 caractères, si requests est absent."`
	ExpectedRevision string             `json:"expectedRevision,omitempty" jsonschema:"Révision du site attendue, si connue."`
	Format           string             `json:"format,omitempty" jsonschema:"court pour une réponse concise, dossier pour les détails."`
	Constraints      *answerConstraints `json:"constraints,omitempty" jsonschema:"Contraintes structurées sur les résultats et leurs preuves."`
	Requests         []answerRequest    `json:"requests,omitempty" jsonschema:"Deux à quatre questions indépendantes. Remplace question; mode et contraintes se renseignent par volet."`
	Cursor           string             `json:"cursor,omitempty" jsonschema:"En mode recherche, debut demande un curseur. Continuez avec couverture.curseurSuivant et les mêmes paramètres, sans offset."`
	Language         string             `json:"language,omitempty" jsonschema:"Set en for English questions and available translations; fr is the default. Sources and exact passages remain in their original language."`
	Include          []string           `json:"include,omitempty" jsonschema:"Ajouter funding et/ou currentLaw aux pièces documentaires. Sans pagination ni requests."`
}

type answerSource struct {
	ID                   string `json:"id"`
	Document             string `json:"document"`
	URL                  string `json:"url"`
	Passage              string `json:"passage"`
	Publication          string `json:"publication,omitempty"`
	PublicationYear      string `json:"anneePublication,omitempty"`
	PublicationReference string `json:"justificatifPublication,omitempty"`
	Consultation         string `json:"consultation,omitempty"`
}

type answerFact struct {
	Label         string `json:"libelle"`
	Value         string `json:"valeur"`
	ValeurCitable string `json:"valeurCitable,omitempty" jsonschema:"Valeur courte déjà formulée, avec l’unité lorsqu’elle est nécessaire. Pour un champ de valeur, recopier cette valeur telle quelle. Voir séparément le libellé, la période, la base et la condition."`
	URLSource     string `json:"urlSource,omitempty" jsonschema:"URL du document qui étaye ce fait. Conserver le repère du passage."`
	Unit          string `json:"unite,omitempty"`
	Period        string `json:"periode,omitempty"`
	Basis         string `json:"base,omitempty"`
	Condition     string `json:"condition,omitempty" jsonschema:"Condition ou exception documentée qui qualifie ce chiffre."`
	SourceID      string `json:"sourceId,omitempty"`
	SourcePassage string `json:"repereSource,omitempty" jsonschema:"Repère exact du fait dans la source."`
	SourceStatus  string `json:"etatPreuve,omitempty" jsonschema:"Motif pour lequel la preuve précise du fait n’a pas pu être attribuée."`
	ClaimID       string `json:"affirmationId,omitempty"`
}

type answerRelation struct {
	ID              string `json:"id"`
	Qualification   string `json:"qualification"`
	Justification   string `json:"justification"`
	Status          string `json:"statut"`
	CitedVersion    string `json:"versionCitee"`
	CurrentVersion  string `json:"versionCourante"`
	VersionRule     string `json:"regleVersion"`
	CitedObserved   string `json:"dateVersionCitee,omitempty" jsonschema:"Date d’observation de la version citée lorsque la relation est à revoir."`
	CurrentObserved string `json:"dateVersionCourante,omitempty" jsonschema:"Date d’observation de la version courante lorsque la relation est à revoir."`
}

type answerBiographicalFact struct {
	Text   string       `json:"texte"`
	Source answerSource `json:"source"`
}

type answerItem struct {
	Passage           *documentPassage           `json:"passageIndexe,omitempty"`
	Passages          []documentPassage          `json:"passagesComplementaires,omitempty"`
	PassagesTruncated bool                       `json:"passagesTronques,omitempty"`
	Content           string                     `json:"contenuDisponible,omitempty"`
	ID                string                     `json:"id"`
	Version           string                     `json:"versionId,omitempty"`
	Person            string                     `json:"candidatureAssociee,omitempty"`
	CandidateStatus   string                     `json:"statutCandidature,omitempty" jsonschema:"Statut documenté du dossier associé dans le corpus servi, distinct du statut de la pièce."`
	CurrentStatus     string                     `json:"statutCandidatureActuel,omitempty" jsonschema:"Statut actuel du dossier associé, y compris pour une pièce archivée."`
	WithdrawnOn       string                     `json:"dateRetrait,omitempty" jsonschema:"Date documentée du retrait de la candidature."`
	StatusSource      string                     `json:"sourceStatut,omitempty" jsonschema:"URL de la source qui atteste le statut de candidature."`
	Title             string                     `json:"titre"`
	Summary           string                     `json:"resume,omitempty"`
	Author            string                     `json:"auteur,omitempty"`
	Status            string                     `json:"statut,omitempty"`
	Date              string                     `json:"date,omitempty"`
	Kind              string                     `json:"typeDate,omitempty"`
	URL               string                     `json:"url"`
	Sources           []answerSource             `json:"sources"`
	Facts             []answerFact               `json:"chiffres"`
	Biography         []answerBiographicalFact   `json:"biographie,omitempty"`
	Relation          *answerRelation            `json:"relation,omitempty"`
	Comparison        *answerCandidateComparison `json:"comparaison,omitempty"`
}

type answerLink struct {
	Label string `json:"libelle"`
	URL   string `json:"url"`
}

type answerCoverage struct {
	Next          *int                      `json:"suivant,omitempty"`
	NextCursor    string                    `json:"curseurSuivant,omitempty"`
	Unrepresented []string                  `json:"candidaturesSansResultatAttribue,omitempty"`
	Scope         string                    `json:"perimetre"`
	Total         *int                      `json:"total"`
	Limit         int                       `json:"limite"`
	URL           string                    `json:"url"`
	Comparison    *answerComparisonCoverage `json:"comparaison,omitempty"`
}

type documentaryAnswer struct {
	HistoryAt       *answerHistoryAtDate            `json:"historiqueDate,omitempty"`
	HistoryVersions *answerHistoryVersionComparison `json:"historiqueVersions,omitempty"`
	Presentation    *englishAnswerPresentation      `json:"presentation,omitempty"`
	State           string                          `json:"etat"`
	Intent          string                          `json:"intention"`
	Title           string                          `json:"titre"`
	Explanation     string                          `json:"explication"`
	Reason          string                          `json:"motif,omitempty"`
	Absence         *answerAbsence                  `json:"absence,omitempty"`
	Coverage        answerCoverage                  `json:"couverture"`
	Results         []answerItem                    `json:"resultats"`
	Links           []answerLink                    `json:"liens"`
	Clarifications  []answerLink                    `json:"clarifications,omitempty"`
	Indicators      []answerIndicator               `json:"indicateurs,omitempty"`
	Leads           []answerLink                    `json:"pistes,omitempty" jsonschema:"Documents connexes à consulter. Ils n’étayent pas la demande et ne doivent pas être cités comme preuves."`
	Parts           []answerPart                    `json:"volets,omitempty"`
	PollClaim       *answerPollClaim                `json:"verificationSondages,omitempty"`
	specificScope   bool
	fieldLanguage   string
	Constraints     *answerConstraints `json:"contraintes,omitempty"`
}

type answerRoute struct{ title, scope, path, action string }

var answerRoutes = map[string]answerRoute{
	"dossier":      {"Dossier de preuves", "Volets demandés et pièces qui les documentent", "/questions/", "Explorer les questions documentées"},
	"calendrier":   {"Dates annoncées de la présidentielle", "Calendrier général du scrutin et source de l’annonce", "/reperes/#dates-scrutin", "Consulter le calendrier électoral"},
	"breve":        {"Brèves de campagne", "Dates et sources des brèves publiées par Polradar", "/breves/", "Consulter les brèves de campagne"},
	"candidature":  {"Candidatures suivies", "Parcours publics et statuts documentés par Polradar", "/candidats/", "Consulter les candidatures suivies"},
	"proposition":  {"Propositions documentées", "Fiches courantes de campagne, de parti et d’orientation", "/recherche/", "Consulter le catalogue des propositions"},
	"comparaison":  {"Comparer des propositions", "Questions et positions documentées dans la grille comparative", "/comparer/", "Ouvrir le comparateur"},
	"source":       {"Sources et passages", "Sources associées aux fiches et catalogue documentaire", "/sources/", "Consulter le catalogue des sources"},
	"recherche":    {"Pièces documentaires retrouvées", "Pièces sourcées de plusieurs collections de l’édition", "/recherche/", "Ouvrir la recherche"},
	"scrutin":      {"Scrutins et votes documentés", "Scrutins du registre parlementaire indexé", "/votes/recherche/", "Explorer le registre parlementaire"},
	"radar":        {"Le Radar", "Données, méthode et preuves de l’édition du Radar", "/radar/", "Voir Le Radar"},
	"sondage":      {"Scénarios de sondage", "Scénarios enregistrés et notices correspondantes", "/sondages/", "Lire les sondages par scénario"},
	"opinion":      {"Enquêtes d’opinion", "Tableaux publiés et populations interrogées", "/sondages/enquetes/", "Consulter les enquêtes de campagne"},
	"economie":     {"Séries économiques", "Indicateurs économiques publiés", "/economie/", "Consulter les séries économiques"},
	"historique":   {"Évolutions documentées", "Versions, corrections et changements suivis par Polradar", "/evolution/", "Consulter l’évolution des propositions"},
	"juridique":    {"Droit en vigueur documenté", "Dossiers de droit en vigueur et textes cités", "/numerique/ce-qui-changerait/", "Consulter le droit en vigueur"},
	"financement":  {"Financements documentés", "Montants et hypothèses sourcés", "/budget-programmes/", "Consulter les budgets des programmes"},
	"verification": {"Déclarations vérifiées", "Déclarations rapprochées d’une mesure officielle", "/economie/declarations/", "Consulter les déclarations examinées"},
	"simulation":   {"Simulations documentées", "Simulateurs et hypothèses disponibles", "/economie/simulateurs/", "Choisir un simulateur"},
	"territoire":   {"Données territoriales", "Données par commune, selon la couverture de chaque source", "/territoires/", "Ouvrir Ma commune"},
	"inconnue":     {"Question hors périmètre", "Publications et données documentées", "/methode/", "Consulter le périmètre de Polradar"},
}

func newDocumentaryAnswer(intent string) documentaryAnswer {
	route := answerRoutes[intent]
	return documentaryAnswer{
		Intent: intent, Title: route.title,
		Coverage: answerCoverage{Scope: route.scope, Limit: answerLimit, URL: site + route.path},
		Results:  []answerItem{},
		Links:    []answerLink{{route.action, site + route.path}},
	}
}

func (a *documentaryAnswer) describe(state, reason, text string) {
	a.State, a.Reason, a.Explanation = state, reason, text
}

func (a *documentaryAnswer) finish(total int, explanation string) {
	a.Coverage.Total = &total
	if total == 0 {
		a.describe("sans-resultat", "aucune_correspondance", "Aucun élément retrouvé dans le périmètre de cette édition n’établit la demande.")
		return
	}
	a.describe("documente", "", explanation)
	if total > len(a.Results) {
		a.describe("partiel", "liste_bornee", explanation+" Le lien de la rubrique permet de poursuivre la consultation.")
	}
}

func newAnswerItem(id, title, url string) answerItem {
	return answerItem{ID: id, Title: title, URL: url, Sources: []answerSource{}, Facts: []answerFact{}}
}

func validateAnswerArgs(a answerArgs) error {
	if a.Language != "" && a.Language != "fr" && a.Language != "en" {
		return errFilter
	}
	if a.Include != nil && !validAnswerInclude(a) {
		return errFilter
	}
	if a.Requests != nil {
		return validateAnswerBatch(a)
	}
	if a.Offset < 0 || a.Offset > 100_000 || a.Offset != 0 && (a.Mode != "recherche" || a.ExpectedRevision == "") ||
		!utf8.ValidString(a.Question) || utf8.RuneCountInString(a.Question) > answerMaxQuestion ||
		strings.IndexFunc(a.Question, unicode.IsControl) >= 0 || normalize(a.Question) == "" ||
		a.ExpectedRevision != "" && !commitID.MatchString(a.ExpectedRevision) ||
		a.Mode != "" && a.Mode != "recherche" || a.Format != "" && a.Format != "court" && a.Format != "dossier" ||
		a.Cursor != "" && (a.Mode != "recherche" || a.Offset != 0 || !validAnswerCursor(a.Cursor)) {
		return errFilter
	}
	return a.Constraints.validate()
}

var smallOrdinals = map[string]int{
	"premier": 1, "premiere": 1, "second": 2, "seconde": 2, "deuxieme": 2,
	"troisieme": 3, "quatrieme": 4, "cinquieme": 5, "sixieme": 6,
	"septieme": 7, "huitieme": 8, "neuvieme": 9, "dixieme": 10,
}

var smallCardinals = strings.Fields("zero un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize")

func answerHas(text string, phrases ...string) bool {
	for _, phrase := range phrases {
		if phrase != "" && strings.Contains(" "+text+" ", " "+phrase+" ") {
			return true
		}
	}
	return false
}

var (
	answerID       = regexp.MustCompile(`\b[a-z0-9]+(?:-[a-z0-9]+)+\b`)
	answerBallot   = regexp.MustCompile(`(?i)\b(?:VTANR5L(?:15|16|17)V[1-9][0-9]{0,5}|MTG-PL-[0-9]{4}-[0-9]{2}-[0-9]{2}-DEC-[1-9][0-9]{0,7})\b`)
	answerISODate  = regexp.MustCompile(`\b[0-9]{4}-[0-9]{2}-[0-9]{2}\b`)
	answerISOWords = regexp.MustCompile(`\b[0-9]{4} [0-9]{2} [0-9]{2}\b`)
	answerLongDate = regexp.MustCompile(`\b([0-9]{1,2})(?:er)? ([a-z]+) ([0-9]{4})\b`)
	answerVersion  = regexp.MustCompile(`\bversion[- ]([1-9][0-9]{0,5})\b`)
	answerQuote    = regexp.MustCompile(`«([^»]+)»|"([^"]+)"`)
)

var answerMonths = strings.Fields(retirementQuery.Months)

func answerDates(question string) []string {
	dates := []string{}
	add := func(date string) {
		if dayOK(date) && !slices.Contains(dates, date) {
			dates = append(dates, date)
		}
	}
	for _, raw := range answerISODate.FindAllString(question, -1) {
		add(raw)
	}
	for _, match := range answerLongDate.FindAllStringSubmatch(normalize(question), -1) {
		month := slices.Index(answerMonths, match[2]) + 1
		if month > 0 {
			day, _ := strconv.Atoi(match[1])
			year, _ := strconv.Atoi(match[3])
			date := time.Date(year, time.Month(month), day, 0, 0, 0, 0, time.UTC)
			if date.Day() == day && int(date.Month()) == month {
				add(date.Format(time.DateOnly))
			}
		}
	}
	sort.Strings(dates)
	return dates
}

func (c *snapshot) answerCandidateMatches(text string) (selected, shared []candidate, topic string) {
	// A full name takes precedence over the other names that intersect it.
	selected = []candidate{}
	search := " " + text + " "
	for _, person := range c.Candidates {
		full := normalize(person.Name)
		if full == "" || !strings.Contains(full, " ") || !answerHas(search, full) {
			continue
		}
		selected = append(selected, person)
		search = strings.ReplaceAll(search, " "+full+" ", " ")
	}
	counts := map[string]int{}
	for _, person := range c.Candidates {
		for _, alias := range answerCandidateAliases(person) {
			if answerHas(search, alias) {
				counts[alias]++
			}
		}
	}
	for _, person := range c.Candidates {
		aliases := answerCandidateAliases(person)
		if slices.ContainsFunc(aliases, func(alias string) bool { return counts[alias] > 1 }) {
			shared = append(shared, person)
		}
		if slices.ContainsFunc(selected, func(entry candidate) bool { return entry.ID == person.ID }) {
			continue
		}
		if !slices.ContainsFunc(aliases, func(alias string) bool { return counts[alias] == 1 }) {
			continue
		}
		selected = append(selected, person)
		for _, alias := range aliases {
			if counts[alias] == 1 {
				search = strings.ReplaceAll(search, " "+alias+" ", " ")
			}
		}
	}
	// Use the order of names in the question, otherwise the published order.
	sort.SliceStable(selected, func(i, j int) bool {
		return answerNamePosition(text, selected[i]) < answerNamePosition(text, selected[j])
	})
	return selected, shared, strings.Join(strings.Fields(search), " ")
}

func answerCandidateAliases(person candidate) []string {
	_, surname, _ := strings.Cut(person.Name, " ")
	return uniqueAnswerEntries([]string{normalize(surname), normalize(person.ID)})
}

func (c *snapshot) answerCandidates(text string) ([]candidate, string) {
	selected, _, topic := c.answerCandidateMatches(text)
	return selected, topic
}

func answerNamePosition(text string, person candidate) int {
	text = " " + text + " "
	position := len(text)
	_, surname, _ := strings.Cut(person.Name, " ")
	for _, name := range []string{person.Name, surname, person.ID} {
		if name == "" {
			continue
		}
		if at := strings.Index(text, " "+normalize(name)+" "); at >= 0 && at < position {
			position = at
		}
	}
	return position
}

var answerNoise = wordSet("actuellement an annees aujourd hui autres candidature candidatures candidat candidats cas ces cet ceux chaque cite citer defend defendent " +
	"combien comme comment comparer concernant concerne concernent connaitre consiste consistent contexte date demande depuis dit document dossier donne donnees droit elle entre est eux explique expliquez faire faut fiche " +
	"figures france francaise historique ici il info information informations je jusqu justifie leur leurs lui moi montre montrez maintenant nouveaux nous on ont original ou " +
	"pages passage passe peut peux piece politique polradar pourquoi precedent prevoit prevoient preuve preuves propose proposent proposait proposee " +
	"proposition propositions publie publiees qu quand que quel quelle quelles quels qui retrouve retrouver resume s sa savoir selon sont son souhaite souhaitent source sources " +
	"sujet t te toutes tous trouve trouver veut veulent voter votent vote votes votez voudrais voudrait vous")

func answerTerms(text string) []string {
	terms := []string{}
	for _, word := range lexicalTerms(text) {
		if !answerNoise[word] && !slices.Contains(terms, word) {
			terms = append(terms, word)
		}
	}
	return terms
}

func asksSavingsHorizon(text string) bool {
	return answerHas(text, "affectation", "affectations", "repartition") &&
		answerHas(text, "economies", "economie") &&
		answerHas(text, "horizon", "periodicite", "est ce annuel", "sont elles annuelles")
}

func answerIntent(text string, people []candidate, ballot string) string {
	poll := asksPollScenario(text) || answerHas(text, "sondage", "sondages", "scenarios", "terrain", "opinionway", "ifop", "ipsos") || asksPollMetadata(text) || asksPublishedPresidentialSurveys(text)
	switch {
	case answerHas(text, "qui va gagner", "qui gagnera", "qui sera elu", "prevoir le vainqueur", "predire le vainqueur"):
		return "inconnue"
	case answerBallotNumber.MatchString(text):
		return "scrutin"
	case asksPublishedVerificationValue(text) || answerHas(text, "verifie", "verifier", "est ce vrai", "est il vrai", "affirmation") ||
		len(people) <= 1 && asksVerificationParaphrase(text):
		return "verification"
	case answerHas(text, "simuler", "simulation", "simulateur"):
		return "simulation"
	case asksBrief(text) && ballot == "":
		return "breve"
	case ballot == "" && len(people) == 0 && !poll && asksElectionDates(text):
		return "calendrier"
	case asksLawPublication(text) || len(people) == 0 && asksLawCodeDefinition(text):
		return "juridique"
	case ballot == "" && len(people) == 0 && (asksEuropeanLaw(text) || asksElectionMediaRules(text)):
		return "juridique"
	case ballot != "" || answerHas(text, "scrutin", "scrutins", "a vote", "ont vote", "quels votes", "vote nominatif", "votes nominatifs", "vote personnel") || asksDatedVoteTotals(text) || asksDatedCensureResult(text) ||
		!poll && (asksRollCallTally(text) || len(people) == 0 && asksLegislativeOutcome(text)) ||
		answerHas(text, "senat", "parlement europeen") && answerHas(text, "archive", "archives", "releve") &&
			answerHas(text, "position", "positions", "vote", "votes", "seance") &&
			(answerLongDate.MatchString(text) || answerISOWords.MatchString(text)) ||
		answerHas(text, "parlement europeen") && answerEuropeanAmendment.MatchString(text) &&
			answerHas(text, "voix", "adopte", "adoptee", "rejete", "rejetee"):
		return "scrutin"
	case poll:
		return "sondage"
	case answerHas(text, "archive", "archives", "version", "evolution", "evolutions", "qu est ce qui a change", "qu est ce qui change", "ont change"):
		return "historique"
	case len(people) == 2 && answerHas(text, "compare", "comparez", "comparer", "comparaison", "comparatif", "tous deux", "tous les deux") &&
		housingSupplyScope(text, people):
		return "comparaison"
	case answerHas(text, "source", "sources", "texte original", "document original", "preuve", "preuves"):
		return "source"
	case answerHas(text, "compare", "comparer", "comparaison", "comparatif") || len(people) > 1:
		return "comparaison"
	case answerHas(text, "droit en vigueur", "regles en vigueur", "est il legal", "est elle legale", "autorise par la loi", "qui peut utiliser le chiffrement") ||
		len(people) == 0 && answerHas(text, "retraite", "retraites") && answerHas(text, "age legal") &&
			!answerHas(text, "propose", "proposent", "proposition", "propositions", "programme", "programmes") ||
		answerHas(text, "lcen") && answerHas(text, "article", "droit", "loi"):
		return "juridique"
	case len(people) == 1 && answerHas(text, "financement") && !asksFundingAmount(text) &&
		answerHas(strings.Join(lexicalTerms(text), " "), "circuits financiers narcotrafic"):
		return "proposition"
	case asksSavingsHorizon(text) || answerHas(text, "financement", "financements", "chiffrage", "chiffrages", "cout de la mesure", "cout de cette mesure"):
		return "financement"
	case answerHas(text, "propose", "proposent", "proposition", "propositions", "programme", "programmes") ||
		len(people) == 1 && answerHas(text, "financer") && answerHas(text, "veut", "compte", "entend", "souhaite", "envisage"):
		return "proposition"
	case answerHas(text, "vote", "votes", "votent") && !answerHas(text, "quel vote avant", "quel vote faudrait"):
		return "scrutin"
	case answerHas(text, "commune", "territoire", "code insee", "sru", "mon territoire") || len(people) == 0 && asksAPLUnit(text):
		return "territoire"
	case answerHas(text, "indicateur", "indicateurs", "eurostat", "ipch", "inflation", "taux de chomage", "dette publique", "croissance", "taux d emploi"):
		return "economie"
	default:
		return "proposition"
	}
}

func (c *snapshot) answer(a answerArgs) (any, bool, error) {
	return c.answerContext(context.Background(), a)
}

func (c *snapshot) answerContext(ctx context.Context, a answerArgs) (any, bool, error) {
	if err := ctx.Err(); err != nil {
		return nil, false, err
	}
	if err := validateAnswerArgs(a); err != nil {
		return nil, false, err
	}
	if err := c.checkRevision(a.ExpectedRevision); err != nil {
		return nil, false, err
	}
	if len(a.Requests) != 0 {
		result, empty, err := c.answerBatch(ctx, a)
		return c.presentAnswer(result, empty, err, a.Language, true)
	}
	offset := a.Offset
	if a.Cursor != "" && a.Cursor != "debut" {
		var err error
		offset, err = c.answerCursorOffset(a)
		if err != nil {
			return nil, false, err
		}
	}
	if offset == 0 && a.Constraints == nil && len(a.Include) == 0 && c.contract.major("territoires") == dataMajor {
		result, handled, language, err := c.findMunicipalAnswer(a.Question, a.Language)
		if err != nil {
			return nil, false, err
		}
		if handled {
			value, empty, err := finalizeAnswer(result, a.Format)
			return c.presentAnswer(value, empty, err, language, false)
		}
	}
	resolved := a
	var discovery *englishDiscovery
	if _, exact := c.catalogueQuestion(strings.TrimSpace(a.Question)); !exact {
		if resolved.Language == "" && isEnglishQuestion(a.Question) {
			resolved.Language = "en"
		}
		if resolved.Language == "en" {
			resolved.Question = englishQuestion(a.Question)
			if a.Mode == "recherche" && !strings.ContainsAny(a.Question, `"“”«»`) {
				edition, err := c.englishEdition()
				if err != nil {
					return nil, false, err
				}
				if id := edition.questionTitles[normalize(a.Question)]; id != "" {
					resolved.Question = "question-" + id
				} else if !strings.Contains(a.Question, "://") {
					people, topic := c.answerCandidates(normalize(a.Question))
					discovery = edition.discover(a.Question, topic, len(people) != 0)
				}
			}
		}
	}
	debate := c.prepareDebateQuery(a, resolved.Language)
	value, empty, err := c.answerQuestionContext(ctx, resolved, offset, discovery, debate)
	if result, ok := value.(documentaryAnswer); ok && len(a.Include) != 0 {
		value, empty, err = c.answerIncluded(ctx, resolved, result)
	}
	if result, ok := value.(documentaryAnswer); ok && a.Cursor != "" && result.Coverage.Next != nil {
		result.Coverage.NextCursor = c.encodeAnswerCursor(a, *result.Coverage.Next)
		value = result
	}
	return c.presentAnswer(value, empty, err, resolved.Language, false)
}

func (c *snapshot) answerQuestionContext(ctx context.Context, a answerArgs, offset int, discovery *englishDiscovery, debate *debateQuery) (any, bool, error) {
	subject := strings.TrimSpace(a.Question)
	navigation := navigateToDocument.FindStringSubmatch(subject)
	if navigation != nil {
		subject = strings.Trim(navigation[1], " \t«»\"?!.")
	}
	if key, exact := c.catalogueQuestion(subject); exact || a.Mode == "recherche" || navigation != nil {
		result, err := c.discoverFilteredDocuments(ctx, subject, key, exact, offset, a.Constraints, discovery, debate)
		if err != nil {
			return nil, false, err
		}
		return c.finalizeScopedAnswer(result, a.Format)
	}
	text := normalize(a.Question)
	people, homonyms, topic := c.answerCandidateMatches(text)
	if a.Constraints == nil {
		if len(people) == 1 && len(homonyms) == 0 {
			if gap, ok := c.explicitFieldGap(a.Question, topic, people[0]); ok {
				return c.finalizeScopedAnswer(gap, a.Format)
			}
		}
		if result, handled := c.answerOpinion(a.Question); handled {
			return finalizeAnswer(result, a.Format)
		}
	}
	if len(homonyms) > 0 {
		result := newDocumentaryAnswer("candidature")
		result.describe("ambigu", "candidature_a_preciser", "Plusieurs candidatures portent ce nom. Précisez le prénom pour consulter le bon dossier.")
		for _, person := range homonyms[:min(len(homonyms), answerLimit)] {
			result.Links = append(result.Links, answerLink{person.Name, site + "/candidats/" + person.ID + "/"})
		}
		return c.finalizeScopedAnswer(result, a.Format)
	}
	if result, handled, err := c.scopedProgrammeParts(ctx, a); handled || err != nil {
		if err != nil {
			return nil, false, err
		}
		return c.finalizeScopedAnswer(result, a.Format)
	}
	if result, handled := c.answerDocumentDivergences(a, text); handled {
		return finalizeAnswer(result, a.Format)
	}
	if a.Constraints != nil && (a.Constraints.hasFilters() || a.Constraints.Edition != "") {
		people, topic := c.answerCandidates(text)
		intent := answerIntent(text, people, strings.ToUpper(answerBallot.FindString(a.Question)))
		if len(people) == 1 && asksCandidateProfile(topic) {
			intent = "candidature"
		}
		result := newDocumentaryAnswer(intent)
		if handled, err := c.answerConstrained(ctx, &result, a, topic, people); err != nil {
			return nil, false, err
		} else if handled {
			if err := c.answerLocatedPassages(ctx, &result, topic); err != nil {
				return nil, false, err
			}
			return c.finalizeScopedAnswer(result, a.Format)
		}
	}
	if result, handled, err := c.answerSurveyClaim(a, text, people); handled || err != nil {
		if err != nil {
			return nil, false, err
		}
		return finalizeAnswer(result, a.Format)
	}
	if result, handled, err := c.answerRadar(a, text, people); handled || err != nil {
		if err != nil {
			return nil, false, err
		}
		return c.finalizeScopedAnswer(result, a.Format)
	}
	if a.Constraints == nil && len(a.Include) == 0 {
		if result, handled, err := c.answerRetirementDossier(a.Question); handled || err != nil {
			if err != nil {
				return nil, false, err
			}
			return c.finalizeScopedAnswer(result, a.Format)
		}
	}
	if result, handled, err := c.answerAsOf(a, text); handled || err != nil {
		if err != nil {
			return nil, false, err
		}
		return c.finalizeScopedAnswer(result, a.Format)
	}
	if result, handled, err := c.answerBundle(a.Question); handled || err != nil {
		if err != nil {
			return nil, false, err
		}
		return c.finalizeScopedAnswer(result, a.Format)
	}
	if result, handled, err := c.answerEconomicScenario(a, text); handled || err != nil {
		if err != nil {
			return nil, false, err
		}
		return c.finalizeScopedAnswer(result, a.Format)
	}
	if a.Constraints == nil {
		if result, handled, err := c.answerPublicAccounts(a.Question); handled {
			if err != nil {
				return nil, false, err
			}
			return c.finalizeScopedAnswer(result, a.Format)
		}
	}
	ballot := strings.ToUpper(answerBallot.FindString(a.Question))
	intentText := text
	for _, id := range answerID.FindAllString(strings.ToLower(a.Question), -1) {
		if _, known := c.byID[id]; known {
			// A fiche identifier locates its source. Its words do not describe the requested action.
			intentText = strings.ReplaceAll(" "+intentText+" ", " "+normalize(id)+" ", " ")
		}
	}
	intent := answerIntent(intentText, people, ballot)
	if a.Constraints == nil && (intent == "proposition" || intent == "source" || intent == "verification" || intent == "juridique" || intent == "economie") {
		if len(people) == 1 {
			if answer, ok, err := c.attributedVerification(a.Question, topic, people[0]); ok || err != nil {
				if err != nil {
					return nil, false, err
				}
				return c.finalizeScopedAnswer(answer, a.Format)
			}
			if answer, ok := c.archivedRemuneration(people[0], topic); ok {
				return c.finalizeScopedAnswer(answer, a.Format)
			}
			topic = c.editionStatus(topic)
		} else if len(people) == 0 {
			if answer, ok, err := c.specificLawRule(a.Question, topic); ok || err != nil {
				if err != nil {
					return nil, false, err
				}
				return c.finalizeScopedAnswer(answer, a.Format)
			}
			if answer, ok, err := c.answerWalletLaw(a.Question, topic); ok || err != nil {
				if err != nil {
					return nil, false, err
				}
				return c.finalizeScopedAnswer(answer, a.Format)
			}
			if answer, ok, err := c.lawTransition(a.Question, topic); ok || err != nil {
				if err != nil {
					return nil, false, err
				}
				return c.finalizeScopedAnswer(answer, a.Format)
			}
		}
	}
	plannedVote := ""
	if intent == "scrutin" && len(people) == 1 && people[0].WithdrawnOn == "" {
		plannedVote = plannedVoteKeyword(a.Question, text, ballot)
		if plannedVote != "" {
			intent = "proposition"
		}
	}
	if len(people) == 1 && (intent == "proposition" || intent == "source") && asksCandidateProfile(topic) && c.matchesStatusDate(people[0], topic) {
		intent = "candidature"
	}
	if len(people) == 0 && (intent == "proposition" || intent == "source") {
		if result, documented := c.answerCurrentLaw(a.Question, text); documented {
			return c.finalizeScopedAnswer(result, a.Format)
		}
	}
	result := newDocumentaryAnswer(intent)
	var err error
	switch intent {
	case "candidature":
		c.answerCandidateProfile(&result, people[0], topic)
	case "proposition", "source":
		if plannedVote != "" {
			words := programmeWords(plannedVoteQuestion.ReplaceAllString(topic, " "))
			err = c.answerCandidateCommitment(&result, people[0], words, plannedVote)
			break
		}
		if handled, lookupErr := c.answerFicheFields(&result, a.Question); handled {
			err = lookupErr
			break
		}
		if len(people) == 1 && housingSupplyScope(topic, people) {
			if handled, lookupErr := c.answerHousingScope(&result, people); handled || lookupErr != nil {
				err = lookupErr
				break
			}
		}
		if len(people) == 0 {
			if answer, handled, lookupErr := c.answerNamedAgenda(a.Question, text); handled || lookupErr != nil {
				result, err = answer, lookupErr
				result.specificScope = true
				break
			}
		}
		err = c.answerProposals(&result, a.Question, topic, people)
	case "breve":
		if !answerHas(text, "breve", "breves") {
			if answer, handled, lookupErr := c.answerNamedAgenda(a.Question, text); handled || lookupErr != nil {
				result, err = answer, lookupErr
				result.specificScope = true
				break
			}
		}
		err = c.answerBriefs(&result, a.Question, topic, people)
	case "calendrier":
		err = c.answerElectionDates(&result, a.Question)
	case "comparaison":
		err = c.answerComparison(&result, topic, people, a.Question)
	case "scrutin":
		err = c.answerScrutinies(&result, a.Question, topic, people, ballot)
	case "sondage":
		err = c.answerPolls(&result, a.Question, topic, people)
	case "economie":
		err = c.answerEconomy(&result, a.Question, topic)
	case "juridique":
		if asksLawPublication(intentText) || asksLawCodeDefinition(intentText) {
			err = c.answerLawPublication(&result, a.Question, topic)
		} else if asksElectionMediaRules(intentText) {
			err = c.answerElectionMediaRules(&result, a.Question)
		} else if asksEuropeanLaw(intentText) {
			err = c.answerEuropeanLaw(&result, a.Question, topic)
		} else if asksDatedLawValidity(topic) {
			result.describe("partiel", "date_droit_non_documentee", "Les dossiers décrivent les règles vérifiées aux dates qu’ils indiquent. Consultez la version du texte applicable à la date demandée.")
		} else {
			err = c.answerLaw(&result, topic)
		}
	case "historique":
		err = c.answerHistory(&result, a.Question, topic, people)
	case "verification":
		err = c.answerVerification(&result, a.Question)
	case "territoire", "financement":
		if intent == "financement" {
			if handled, lookupErr := c.answerFicheFields(&result, a.Question); handled {
				err = lookupErr
				break
			}
			if m, ok := c.requestedMeasure(a.Question); ok {
				c.answerMeasureFunding(&result, m)
				break
			}
			if len(people) == 1 && asksSavingsHorizon(topic) && c.contract.major("financements") == dataMajor {
				if found, lookupErr := c.answerSavingsHorizon(&result, people[0]); found || lookupErr != nil {
					err = lookupErr
					break
				}
			}
			if len(people) == 1 {
				c.answerProgrammeMetrics(&result, people[0], topic)
				if len(result.Results) > 0 {
					break
				}
			}
		}
		if len(people) == 1 && people[0].WithdrawnOn == "" {
			position := newDocumentaryAnswer("proposition")
			if found, lookupErr := c.answerCandidateQuestion(&position, topic, people[0]); found || lookupErr != nil {
				result, err = position, lookupErr
				break
			}
			if intent == "financement" && !asksFundingAmount(text) {
				subject := qualitativeFundingSubject(topic)
				if words := programmeWords(subject); words != "" {
					err = c.answerCandidateCommitment(&position, people[0], words, "financement")
					if err == nil && len(position.Results) == 0 {
						c.answerFundingAfterReform(&position, people[0], subject)
					}
					if err != nil || len(position.Results) > 0 {
						result = position
						break
					}
				}
			}
		}
		if intent == "territoire" {
			err = c.answerTerritory(&result, a.Question)
		} else {
			result.describe("ambigu", "mesure_a_preciser", "Indiquez l’identifiant d’une proposition pour examiner ses montants et son financement documenté.")
		}
	case "simulation":
		if c.contract.major("simulation-budgetaire") == dataMajor &&
			answerHas(topic, "budget", "finances publiques", "deficit public", "solde public") {
			result.Coverage.URL = site + "/economie/simulateur-budgetaire/"
			result.Links = []answerLink{
				{"Explorer les scénarios à partir des comptes publics", result.Coverage.URL},
				{"Lire les unités et hypothèses du calcul", site + "/api/simulation-budgetaire.json"},
			}
			result.describe("partiel", "hypotheses_a_preciser", "Indiquez les variations de recettes et de dépenses en points de PIB. Le scénario est calculé à PIB constant sur les comptes annuels de référence.")
		} else {
			result.describe("partiel", "hypotheses_a_preciser", "Choisissez le dispositif à examiner. La rubrique donne les hypothèses et les sources documentées.")
		}
	case "inconnue":
		result.describe("hors-perimetre", "prediction_hors_perimetre", "Le corpus documente la campagne, les enquêtes et leurs limites. Il ne permet pas d’établir le résultat d’un scrutin à venir.")
	}
	if err != nil {
		return nil, false, err
	}
	if a.Constraints == nil && len(result.Results) == 0 && result.Absence == nil && !result.specificScope && (result.Reason == "question_comparative_a_preciser" || result.Intent == "proposition" && result.Reason == "aucune_correspondance") {
		c.recoverMetricComparison(&result, a.Question, topic, people)
	}
	if a.Constraints == nil && (result.Intent == "financement" || result.Intent == "proposition") && len(result.Results) == 0 && result.Absence == nil && !result.specificScope {
		if err := c.recoverBudgetEvidence(&result, a.Question, topic, people); err != nil {
			return nil, false, err
		}
	}
	c.answerOfficialVerification(&result, a.Question, intentText, people)
	if result.Intent == "proposition" && result.State == "sans-resultat" {
		if len(people) == 1 {
			c.documentedQuantityGap(&result, people[0], a.Question, topic)
		}
		if result.Absence == nil {
			c.answerReviewedProgrammeGap(&result, topic, people)
		}
	}
	if err := c.recoverDocumentaryPiecesContext(ctx, &result, a.Question, people); err != nil {
		return nil, false, err
	}
	if debate != nil {
		if err := c.recoverDebatePassage(ctx, &result, *debate); err != nil {
			return nil, false, err
		}
	}
	if result.Intent == "proposition" {
		c.recoverMetricEvidence(&result, a.Question, topic, people)
		for i := range result.Results {
			item := &result.Results[i]
			if n, ok := c.byID[item.ID]; ok && item.Passage == nil && item.Version != "" {
				c.attachMeasurePassages(item, c.Measures[n], topic)
			}
		}
	}
	if err := c.answerLocatedPassages(ctx, &result, topic); err != nil {
		return nil, false, err
	}
	return c.finalizeScopedAnswer(result, a.Format)
}

func finalizeAnswer(result documentaryAnswer, format string) (any, bool, error) {
	result.Results = slices.Clone(result.Results)
	result.Links = slices.Clone(result.Links)
	// Bind against the original item sources before projecting reading links.
	result.bindFactCitations()
	for i := range result.Results {
		item := &result.Results[i]
		if p := item.Passage; p != nil {
			primary := *p
			primary.ID = stableAnswerID("passage-", indexedPassageIdentity(*item, primary))
			item.Passage = &primary
			// Existing clients read resume and sources. Keep that projection
			// usable while preserving a long excerpt in its dedicated field.
			if (item.Summary == "" || result.Intent == "recherche" && p.Nature == "donnee-documentee") && len(p.Text) <= 2000 {
				item.Summary = p.Text
			}
			item.Sources = slices.Clone(item.Sources)
			for _, ref := range p.References {
				item.addSource(answerSource{ID: p.Source.ID, Document: ref.Label, URL: ref.URL, Passage: p.Source.Passage})
			}
		}
	}
	if result.State == "documente" && slices.ContainsFunc(result.Results, func(row answerItem) bool { return len(row.Sources) == 0 }) {
		result.describe("partiel", "piece_non_disponible", "Une référence originale manque dans la réponse. La rubrique indique le périmètre des données disponibles.")
	}
	result.qualifyFactSupport()
	if format == "court" {
		result = compactDocumentaryAnswer(result)
	} else {
		boundAnswerPassages(&result, answerSupplementBytes, answerSupplementTotalBytes)
		result.Links = uniqueAnswerEntries(result.Links)
	}
	return result, len(result.Results) == 0, nil
}
