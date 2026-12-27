package main

import (
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

type answerPollClaim struct {
	Candidate   string   `json:"candidat"`
	Opponent    string   `json:"adversaire"`
	Frequency   string   `json:"frequence"`
	Verdict     string   `json:"verdict" jsonschema:"Verdict sur l’avance stricte dans les listes recensées selon la période et le tour indiqués."`
	Institutes  []string `json:"instituts,omitempty"`
	Round       string   `json:"tour"`
	DateBasis   string   `json:"baseDates"`
	From        string   `json:"debut"`
	To          string   `json:"finDemandee"`
	AsOf        string   `json:"arretCorpus"`
	Complete    bool     `json:"periodeEchue" jsonschema:"Vrai lorsque la fin demandée est atteinte par l’édition du corpus."`
	Surveys     int      `json:"enquetes"`
	Ahead       int      `json:"devant"`
	Behind      int      `json:"derriere"`
	Tied        int      `json:"egalites"`
	Unknown     int      `json:"indetermines"`
	WithoutBoth int      `json:"listesSansLesDeuxCandidats"`
}

var pollClaimAhead = regexp.MustCompile(`\b(?:devance|devancait|(?:passe|passait|est|etait|reste)(?: t)?(?: il| elle)?(?: toujours| jamais| parfois)? devant)\b`)
var pollClaimMonth = regexp.MustCompile(`\b(?:en|de|du mois de|pour) (` + strings.Join(answerMonths, "|") + `)(?: (20[0-9]{2}))?\b`)
var pollClaimRange = regexp.MustCompile(`\b(?:du ` + answerAsOfCalendar + ` au |entre (?:le )?` + answerAsOfCalendar + ` et (?:le )?)` + answerAsOfCalendar + `\b`)
var pollClaimShortRange = regexp.MustCompile(`\bdu ([0-9]{1,2}(?:er)?) au ([0-9]{1,2}(?:er)?) (` + strings.Join(answerMonths, "|") + `) (20[0-9]{2})\b`)
var pollClaimYear = regexp.MustCompile(`\b(?:sondages de|en) (20[0-9]{2})\b`)
var pollClaimRolling = regexp.MustCompile(`\b(?:les |ces )?([1-9][0-9]{0,2}) derniers jours\b`)
var pollClaimOtherPeriod = regexp.MustCompile(`\b(?:aujourd hui|a ce jour|hier|ce matin|ce soir|cette semaine|cette annee|ce mois|veille|derniers? (?:sondages?|mois|jours?|trimestres?)|dernieres? (?:semaines?|annees?|enquetes?|vagues?)|(?:semaine|annee|enquete|vague) dernier[e]?|(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|mois|trimestre) dernier)\b`)
var pollClaimOtherScope = regexp.MustCompile(`\b(?:commandee?s? par|pour le compte de|hors|sans|sauf|excepte[e]?s?|a l exception|en ecartant|excluant|seulement|uniquement|aupres|parmi|sous echantillon|[0-9]+ (?:points?|pour cent)|plus de|moins de|au moins|au maximum|pas)\b`)

func (c *snapshot) answerSurveyClaim(a answerArgs, text string, people []candidate) (documentaryAnswer, bool, error) {
	if a.Constraints != nil || len(a.Include) != 0 || len(people) != 2 ||
		!answerHas(text, "sondage", "sondages", "intentions de vote") {
		return documentaryAnswer{}, false, nil
	}
	predicate := pollClaimAhead.FindAllStringIndex(text, -1)
	if len(predicate) != 1 {
		return documentaryAnswer{}, false, nil
	}
	p := predicate[0]
	subject, object := answerNamePosition(text, people[0]), answerNamePosition(text, people[1])
	if subject >= p[0] || object < p[1] {
		return documentaryAnswer{}, false, nil
	}
	result := newDocumentaryAnswer("radar")
	result.Title = "Vérifier une avance dans les sondages"
	result.Coverage.URL = site + "/radar/verifier/"
	result.Coverage.Limit = 4
	result.Links = []answerLink{{"Ouvrir le vérificateur de sondages", result.Coverage.URL}}
	var d *explorerData
	if c.contract.major("radar") == dataMajor {
		d, _ = c.radarExplorer()
	}
	if d == nil {
		result.describe("partiel", "collection_indisponible", "Les listes de sondages nécessaires à cette vérification sont indisponibles dans l’édition servie.")
		return result, true, nil
	}
	claim := &answerPollClaim{
		Candidate: people[0].ID, Opponent: people[1].ID, Frequency: "constat",
		Round: "premier", DateBasis: "publication", AsOf: d.AsOf,
	}
	if d.names[claim.Candidate] == "" || d.names[claim.Opponent] == "" {
		result.describe("sans-resultat", "candidature_non_testee", "Le Radar ne recense pas cette paire de candidatures.")
		return result, true, nil
	}
	frequencies := []string{}
	for frequency, terms := range map[string][]string{
		"toujours": {"toujours", "tous les sondages", "toutes les enquetes", "chaque sondage"},
		"jamais":   {"jamais", "aucun sondage"},
		"parfois":  {"parfois", "au moins un sondage", "certains sondages", "dans un sondage"},
	} {
		if answerHas(text, terms...) {
			frequencies = append(frequencies, frequency)
		}
	}
	claimText := strings.ReplaceAll(text, "au moins un sondage", "dans un sondage")
	if len(frequencies) > 1 || pollClaimOtherScope.MatchString(claimText) ||
		answerHas(text, "presitrack", "moyenne", "variation", "projection", "probabilite", "evolution", "marge d erreur") {
		result.describe("ambigu", "affirmation_a_preciser", "Précisez une avance stricte entre les deux candidats sur une période et un tour, éventuellement pour un institut.")
		return result, true, nil
	}
	for i := range d.Rows {
		name := d.Rows[i].Institute
		if namedPollField(text, name) && !slices.Contains(claim.Institutes, name) {
			claim.Institutes = append(claim.Institutes, name)
		}
	}
	slices.Sort(claim.Institutes)
	if len(claim.Institutes) == 0 && (answerHas(text, pollInstituteNames...) ||
		answerHas(text, "chez", "realise par", "realises par", "institut")) {
		result.describe("ambigu", "institut_a_preciser", "Précisez le nom de l’institut.")
		return result, true, nil
	}
	if len(frequencies) == 1 {
		claim.Frequency = frequencies[0]
	}
	if answerHas(text, "second tour", "deuxieme tour", "duel", "duels") {
		if answerHas(text, "premier tour") {
			result.describe("ambigu", "tour_a_preciser", "Choisissez un tour pour cette affirmation.")
			return result, true, nil
		}
		claim.Round = "second"
	}
	if answerHas(text, "fin du terrain", "fin de terrain", "realises", "realisees", "interroges") {
		claim.DateBasis = "fin-du-terrain"
	}
	if !claim.readPeriod(a.Question, text) {
		result.describe("ambigu", "periode_sondages_a_preciser", "Indiquez un mois avec son année ou un intervalle entre deux dates complètes.")
		return result, true, nil
	}

	result.PollClaim = claim
	if claim.From > d.AsOf {
		claim.Verdict = "indetermine"
		result.describe("sans-resultat", "periode_apres_edition", "La période demandée commence après l’arrêt du corpus le "+d.AsOf+".")
		return result, true, nil
	}
	rows := claim.observations(d)
	sortEvidenceRows(rows)
	counts := map[string]int{}
	witnesses := map[string]*explorerRow{}
	pair := radarArgs{Candidat: claim.Candidate, Adversaire: claim.Opponent}
	for _, row := range rows {
		state := assertionState(row, pair)
		counts[state]++
		kind := "indetermine"
		if state == "oui" {
			kind = "devant"
			claim.Ahead++
		} else if state == "non" && *row.score(pair.Candidat).Value == *row.score(pair.Adversaire).Value {
			kind = "egalite"
			claim.Tied++
		} else if state == "non" {
			kind = "derriere"
			claim.Behind++
		} else {
			claim.Unknown++
		}
		if witnesses[kind] == nil {
			witnesses[kind] = row
		}
	}
	result.Links = append(result.Links, answerLink{"Données du Radar · listes, scores et dates", site + "/api/radar/explorer.json"})
	claim.Surveys = studyCount(rows, false)
	claim.Verdict = assertionVerdict(claim.Frequency, counts)
	// A decisive witness can settle a quantifier before the period ends.
	// Conclusions that require the whole period still need its end.
	if !claim.Complete && ((claim.Frequency == "toujours" || claim.Frequency == "jamais") && claim.Verdict == "verifie" ||
		claim.Frequency == "parfois" && claim.Verdict == "contredit") {
		claim.Verdict = "indetermine"
	}
	if len(rows) == 0 {
		result.describe("sans-resultat", "aucun_scenario_commun", "Aucune liste publiée ne réunit ces deux personnes sur le tour et la période demandés dans le corpus arrêté au "+d.AsOf+".")
		result.citeAbsence("registre", result.Explanation, site+"/sondages/")
		return result, true, nil
	}
	doc, err := c.analysisData(d)
	if err != nil {
		return result, true, err
	}
	for _, kind := range []string{"devant", "derriere", "egalite", "indetermine"} {
		if row := witnesses[kind]; row != nil {
			result.Results = append(result.Results, pollClaimEvidence(d, doc, row, pair, kind))
		}
	}
	result.Coverage.Scope = "Configurations du même tour dans lesquelles les deux candidatures sont testées"
	result.finish(len(result.Results), fmt.Sprintf("%d configurations de %d enquêtes recensées, sur la période du %s au %s, arrêt du corpus le %s. Chaque comparaison porte sur deux scores de la même configuration. Les égalités sont comptées séparément. Les notices documentent la méthode et l’incertitude propres à chaque enquête.", len(rows), claim.Surveys, claim.From, min(claim.To, d.AsOf), d.AsOf))
	if claim.Verdict == "indetermine" {
		result.describe("partiel", "affirmation_indeterminee", result.Explanation+" Les pièces observées ne permettent pas de trancher l’affirmation pour la période demandée.")
	}
	return result, true, nil
}

func (q *answerPollClaim) readPeriod(question, text string) bool {
	day, _ := time.Parse(time.DateOnly, q.AsOf)
	text = pollClaimShortRange.ReplaceAllString(text, "du ${1} ${3} ${4} au ${2} ${3} ${4}")
	months := pollClaimMonth.FindAllStringSubmatch(text, -1)
	years := pollClaimYear.FindAllStringSubmatch(text, -1)
	rolling := pollClaimRolling.FindAllStringSubmatch(text, -1)
	dates, valid := historyDates(text)
	otherPeriod := pollClaimOtherPeriod.MatchString(pollClaimRolling.ReplaceAllString(text, " "))
	switch {
	case radarDaySlash.MatchString(question), radarInstantToken.MatchString(question),
		!validAnswerDates(question), otherPeriod, len(months)+len(rolling)+len(years) > 1:
		return false
	case len(dates) == 2 && valid && len(months)+len(rolling) == 0 && pollClaimRange.MatchString(text):
		q.From, q.To = dates[0], dates[1]
	case answerAsOfDate.MatchString(text), answerHas(text, "depuis", "jusqu au"):
		return false
	case len(months) == 1:
		month := slices.Index(answerMonths, months[0][1]) + 1
		year, err := strconv.Atoi(months[0][2])
		if err != nil {
			return false
		}
		start := time.Date(year, time.Month(month), 1, 0, 0, 0, 0, time.UTC)
		q.From, q.To = start.Format(time.DateOnly), start.AddDate(0, 1, -1).Format(time.DateOnly)
	case len(years) == 1:
		q.From, q.To = years[0][1]+"-01-01", years[0][1]+"-12-31"
	default:
		days := 30
		if len(rolling) == 1 {
			days, _ = strconv.Atoi(rolling[0][1])
		}
		q.From, q.To = day.AddDate(0, 0, 1-days).Format(time.DateOnly), q.AsOf
	}
	q.Complete = q.To <= q.AsOf
	return true
}

func (q *answerPollClaim) observations(d *explorerData) []*explorerRow {
	var rows []*explorerRow
	for i := range d.Rows {
		row := &d.Rows[i]
		date := row.Published
		if q.DateBasis == "fin-du-terrain" {
			date = row.End
		}
		if row.Round != q.Round || date < q.From || date > q.To ||
			len(q.Institutes) != 0 && !slices.Contains(q.Institutes, row.Institute) {
			continue
		}
		if row.score(q.Candidate) == nil || row.score(q.Opponent) == nil {
			q.WithoutBoth++
			continue
		}
		rows = append(rows, row)
	}
	return rows
}

func sortEvidenceRows(rows []*explorerRow) {
	slices.SortFunc(rows, func(a, b *explorerRow) int {
		if a.Published != b.Published {
			return strings.Compare(b.Published, a.Published)
		}
		return strings.Compare(a.ID, b.ID)
	})
}

func pollClaimEvidence(d *explorerData, doc *analysisDocument, row *explorerRow, pair radarArgs, kind string) answerItem {
	item := newAnswerItem(row.ID, row.Title, row.URL)
	item.Author, item.Date, item.Kind, item.Status = row.Institute, row.Published, "publication", kind
	item.Summary = "Terrain du " + row.Start + " au " + row.End + "."
	sourceID := row.ID + "-resultats"
	item.addSource(answerSource{ID: sourceID, Document: row.Institute + " · résultats", URL: row.Source, Passage: "Résultats de la configuration", Publication: row.Published})
	if questionnaire := doc.questionnaires[row.ID]; questionnaire != "" && questionnaire != row.Source {
		item.addSource(answerSource{ID: row.ID + "-questionnaire", Document: row.Institute + " · questionnaire", URL: questionnaire, Passage: "Libellé de la question et base interrogée"})
	}
	if row.Notice != row.Source && row.Notice != doc.questionnaires[row.ID] {
		item.addSource(answerSource{ID: row.ID + "-notice", Document: row.Institute + " · notice", URL: row.Notice, Passage: "Notice du sondage"})
	}
	for _, id := range []string{pair.Candidat, pair.Adversaire} {
		if score := row.score(id); score.Value != nil {
			value := strings.ReplaceAll(strconv.FormatFloat(*score.Value, 'f', -1, 64), ".", ",")
			item.Facts = append(item.Facts, answerFact{Label: d.names[id], Value: value, Unit: "%", SourceID: sourceID, URLSource: row.Source})
		}
	}
	return item
}
