package main

import (
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

type answerHistoryVersionComparison struct {
	ID                  string                  `json:"mesureId"`
	Before              answerHistoryAtVersion  `json:"avant"`
	After               answerHistoryAtVersion  `json:"apres"`
	Changes             []answerHistoryAtChange `json:"champsModifies"`
	SharedSourceAddress bool                    `json:"adresseSourcePartagee,omitempty"`
}

var (
	// Retain the whole numbered series so a request for three versions
	// cannot be silently reduced to a pair.
	historyVersionSeries = regexp.MustCompile(`\bversions? (?:n |no |numero )?[0-9]{1,6}\b(?: (?:(?:et|a|avec|contre|ou) )?[0-9]{1,6}\b)*`)
	historyVersionNumber = regexp.MustCompile(`[0-9]{1,6}`)
	historyVersionShort  = regexp.MustCompile(`\bv([0-9]{1,6})\b`)
)

func (c *snapshot) requestedHistoryVersions(question, text string) (numbers []int, measures []string, handled bool) {
	if !answerHas(text, "compare", "comparer", "comparez", "comparaison", "differe", "difference", "differences",
		"changement", "changements", "change", "ecart", "ecarts", "evolution", "evolue") {
		return nil, nil, false
	}
	versionText := " " + text + " "
	for _, id := range answerID.FindAllString(strings.ToLower(question), -1) {
		at := strings.LastIndex(id, "-v")
		if at < 0 {
			continue
		}
		base, suffix := id[:at], id[at+2:]
		value, err := strconv.Atoi(suffix)
		if err != nil || len(suffix) > 6 {
			continue
		}
		// A suffix in a version ID does not also designate a free-standing
		// version of whichever fiche is eventually selected.
		versionText = strings.ReplaceAll(versionText, " "+normalize(id)+" ", " ")
		if _, ok := c.byID[base]; !ok {
			continue
		}
		numbers = append(numbers, value)
		if !slices.Contains(measures, base) {
			measures = append(measures, base)
		}
	}
	for _, series := range historyVersionSeries.FindAllString(versionText, -1) {
		for _, token := range historyVersionNumber.FindAllString(series, -1) {
			value, _ := strconv.Atoi(token)
			numbers = append(numbers, value)
		}
	}
	for _, short := range historyVersionShort.FindAllStringSubmatch(versionText, -1) {
		value, _ := strconv.Atoi(short[1])
		numbers = append(numbers, value)
	}
	return numbers, measures, len(numbers) >= 2
}

func (c *snapshot) answerHistoryVersions(question, text string) (documentaryAnswer, bool) {
	numbers, measures, handled := c.requestedHistoryVersions(question, text)
	if !handled {
		return documentaryAnswer{}, false
	}
	result := newDocumentaryAnswer("historique")
	result.Title = "Comparaison de deux versions documentaires"
	slices.Sort(numbers)
	numbers = slices.Compact(numbers)
	if len(numbers) != 2 || numbers[0] < 1 {
		result.describe("ambigu", "versions_historique_a_preciser", "Indiquez deux numéros de version distincts pour une même fiche.")
		return result, true
	}
	if len(measures) == 1 {
		question += " " + measures[0]
	}
	people, topic := c.answerCandidates(text)
	matches, _, clarification := c.historyMeasures(question, topic, people)
	if len(measures) > 1 || len(matches) != 1 || clarification != "" {
		result.describe("ambigu", "fiche_historique_a_preciser", "Indiquez l’identifiant ou le titre exact d’une seule fiche pour comparer ses deux versions.")
		return result, true
	}
	m := matches[0]
	versions := c.history[m.ID]
	indices := [2]int{}
	for i, number := range numbers {
		indices[i] = slices.IndexFunc(versions, func(v edition) bool { return v.Number == number })
		if indices[i] == -1 {
			zero := 0
			result.Coverage.Total = &zero
			result.describe("sans-resultat", "version_historique_absente", "La version "+strconv.Itoa(number)+" n’est pas disponible pour cette fiche dans l’édition consultée.")
			return result, true
		}
	}
	before, after := &versions[indices[0]], &versions[indices[1]]
	comparison := &answerHistoryVersionComparison{
		ID: m.ID, Before: *historyAtVersion(before), After: *historyAtVersion(after),
		Changes: historyAtChanges(before, after), SharedSourceAddress: c.historySharesSource(before, after),
	}
	result.HistoryVersions = comparison
	for _, version := range []*edition{before, after} {
		item := c.measureAnswer(c.versionMeasure(m, *version))
		item.Date, item.Kind = version.Observed, "observation"
		result.Results = append(result.Results, item)
	}
	q := url.Values{"mesure": {m.ID}, "avant": {strconv.Itoa(before.Number)}, "apres": {strconv.Itoa(after.Number)}}
	link := site + "/historique/?" + q.Encode() + "#comparaison-historique"
	result.Coverage.Scope = "Deux versions numérotées de la même fiche"
	result.Coverage.URL = link
	result.Links = []answerLink{{"Comparer les versions de la fiche", link}}
	explanation := "Les pièces, les chiffres et les dates restent associés à leur propre version. Les champs modifiés décrivent les écarts entre les relevés."
	if len(comparison.Changes) == 0 {
		explanation = "Aucun changement n’a été relevé dans les champs comparés. La nature et le résumé de chaque version figurent dans le journal."
	}
	if comparison.SharedSourceAddress {
		explanation += " Une adresse source est commune aux deux versions. Les liens versionnés renvoient aux relevés conservés par Polradar."
	}
	result.finish(len(result.Results), explanation)
	if slices.ContainsFunc(result.Results, func(item answerItem) bool { return len(item.Sources) == 0 }) {
		result.describe("partiel", "source_version_historique_indisponible", explanation+" Il manque une référence source pour au moins une version dans l’édition consultée.")
	}
	return result, true
}
