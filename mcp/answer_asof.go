package main

import (
	"net/url"
	"reflect"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
)

const answerAsOfStepLimit = 5

var (
	// Match the complete French date when the year is present. A missing
	// year is a clarification, never an inferred campaign date.
	answerAsOfCalendar = `(?:[0-9]{4} [0-9]{2} [0-9]{2}|[0-9]{1,2}(?:er)? (?:janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)(?: [0-9]{4})?)`
	answerAsOfMarker   = regexp.MustCompile(`\b(?:au|en date du|a la date du|jusqu au|entre(?: le| les)?) ` + answerAsOfCalendar + `\b`)
	answerAsOfDate     = regexp.MustCompile(`\b` + answerAsOfCalendar + `\b`)
	answerAsOfParis    = sync.OnceValues(func() (*time.Location, error) { return time.LoadLocation("Europe/Paris") })
)

type answerHistoryAtDate struct {
	From       string                 `json:"dateAvant"`
	To         string                 `json:"dateApres,omitempty"`
	DateBasis  string                 `json:"baseDate"`
	TimeZone   string                 `json:"fuseau"`
	Matches    int                    `json:"fichesCorrespondantes"`
	Incomplete int                    `json:"fichesSansVersionDateePourAuMoinsUneDate"`
	Entries    []answerHistoryAtEntry `json:"fiches"`
}

type answerHistoryAtVersion struct {
	ID       string `json:"versionId"`
	URL      string `json:"urlVersion"`
	Observed string `json:"observeLe"`
	Recorded string `json:"enregistreLe"`
	Kind     string `json:"nature"`
	Summary  string `json:"resume"`
}

type answerHistoryAtChange struct {
	Field  string  `json:"champ"`
	Before *string `json:"avant,omitempty"`
	After  *string `json:"apres,omitempty"`
}

type answerHistoryAtWithdrawal struct {
	Date   string       `json:"dateRetrait"`
	Source answerSource `json:"source"`
}

type answerHistoryAtEntry struct {
	ID                  string                     `json:"mesureId"`
	Before              *answerHistoryAtVersion    `json:"avant"`
	After               *answerHistoryAtVersion    `json:"apres,omitempty"`
	Changes             []answerHistoryAtChange    `json:"champsModifies"`
	Steps               []answerHistoryAtVersion   `json:"etapes"`
	StepTotal           int                        `json:"totalEtapesDatees"`
	Undated             int                        `json:"versionsNonDatees"`
	SharedSourceAddress bool                       `json:"adresseSourcePartagee,omitempty"`
	Withdrawal          *answerHistoryAtWithdrawal `json:"retraitDeCandidature,omitempty"`
}

func asksPositionAtDate(question, text string) bool {
	if !answerAsOfMarker.MatchString(text) || answerBallot.MatchString(question) ||
		answerVersion.MatchString(text) ||
		answerHas(text, "scrutin", "scrutins", "vote nominatif", "a vote", "sondage", "sondages", "terrain", "droit en vigueur") {
		return false
	}
	if answerHas(text, "quels changements", "quelles corrections", "quelles evolutions") &&
		!answerHas(text, "position", "positions", "fiche", "fiches", "version", "versions") {
		return false
	}
	return answerHas(text, "proposait", "proposaient", "avait propose", "avait publie", "avaient publie",
		"avait promis", "disait", "savait", "connaissait", "position", "positions", "programme", "programmes",
		"proposition", "propositions", "version", "versions", "fiche", "fiches")
}

func historyDates(text string) ([]string, bool) {
	dates := []string{}
	for _, matched := range answerAsOfDate.FindAllString(text, -1) {
		parts := strings.Fields(matched)
		if len(parts[0]) == 4 {
			matched = strings.Join(parts, "-")
		}
		parsed := answerDates(matched)
		if len(parsed) != 1 || strings.HasPrefix(parsed[0], "0000-") {
			return nil, false
		}
		dates = append(dates, parsed[0])
	}
	return dates, len(dates) >= 1 && len(dates) <= 2 && slices.IsSorted(dates)
}

func (c *snapshot) historyTheme(topic string) (theme, bool) {
	start := programmeSubjectPrefix.FindStringIndex(topic)
	if start == nil {
		return theme{}, false
	}
	subject := strings.TrimSpace(topic[start[1]:])
	if marker := answerAsOfMarker.FindStringIndex(subject); marker != nil {
		subject = strings.TrimSpace(subject[:marker[0]])
	}
	for _, tail := range []string{" et depuis", " aujourd hui", " avec l edition actuelle"} {
		if before, _, found := strings.Cut(subject, tail); found {
			subject = strings.TrimSpace(before)
		}
	}
	for _, article := range []string{"la question de ", "le sujet de ", "l ", "les ", "la ", "le ", "des ", "du "} {
		if rest, ok := strings.CutPrefix(subject, article); ok {
			subject = rest
			break
		}
	}
	// The labels in the corpus use '&'. Also accept its written equivalent.
	subject = strings.ReplaceAll(subject, " et ", " ")
	for _, group := range [][]theme{c.Themes, c.SearchThemes} {
		for _, t := range group {
			if subject == normalize(t.ID) || subject == normalize(t.Label) {
				return t, true
			}
		}
	}
	return theme{}, false
}

func (c *snapshot) historyMeasures(question, topic string, people []candidate) ([]measure, string, string) {
	ids := map[string]bool{}
	for _, id := range answerID.FindAllString(strings.ToLower(question), -1) {
		if _, ok := c.byID[id]; ok {
			ids[id] = true
		}
	}
	if len(people) > 1 || len(ids) > 1 {
		return nil, "", "Précisez une fiche ou une candidature et un thème pour la comparaison à date."
	}
	if exact, ok := c.requestedMeasure(question); ok {
		if len(people) == 1 && people[0].ID != exact.Candidate {
			return nil, "", "La fiche désignée et la candidature demandée correspondent à deux dossiers différents."
		}
		return []measure{exact}, "Versions enregistrées de la fiche désignée", ""
	}
	// A title from a former edition may differ from the current title.
	if quotes := answerQuote.FindAllStringSubmatch(question, -1); len(quotes) == 1 {
		title := normalize(quotes[0][1] + quotes[0][2])
		if title != "" {
			matches := []measure{}
			for _, m := range c.Measures {
				if len(people) == 1 && people[0].ID != m.Candidate {
					continue
				}
				if slices.ContainsFunc(c.history[m.ID], func(v edition) bool { return normalize(v.Snapshot.Title) == title }) {
					matches = append(matches, m)
				}
			}
			if len(matches) == 1 {
				return matches, "Versions enregistrées de la fiche désignée", ""
			}
		}
		return nil, "", "Le titre cité ne désigne pas une seule fiche. Précisez son identifiant."
	}
	subject, ok := c.historyTheme(topic)
	if len(people) != 1 || !ok {
		return nil, "", "Indiquez le titre exact ou l’identifiant d’une fiche, ou une candidature et un thème du corpus."
	}
	matches := []measure{}
	for _, m := range c.Measures {
		if m.Candidate == people[0].ID && m.Scope != "archive" &&
			(m.Theme == subject.ID || slices.Contains(m.SecondaryThemes, subject.ID)) {
			matches = append(matches, m)
		}
	}
	return matches, "Fiches hors archives classées dans le dossier de " + people[0].Name + " · " + subject.Label, ""
}

func historyRecordingDate(value *string, loc *time.Location) string {
	if value == nil {
		return ""
	}
	t, err := time.Parse(time.RFC3339Nano, *value)
	if err != nil {
		return ""
	}
	return t.In(loc).Format(time.DateOnly)
}

func historyVersionAt(versions []edition, day string, loc *time.Location) (*edition, int, bool) {
	var selected *edition
	undated, latestUndated := 0, 0
	for i := range versions {
		v := &versions[i]
		recordedDay := historyRecordingDate(v.Recorded, loc)
		switch {
		case recordedDay == "":
			undated++
			if v.Observed <= day {
				latestUndated = max(latestUndated, v.Number)
			}
		case recordedDay <= day && (selected == nil || v.Number > selected.Number):
			selected = v
		}
	}
	return selected, undated, selected != nil && selected.Number < latestUndated
}

func historyAtVersion(v *edition) *answerHistoryAtVersion {
	if v == nil {
		return nil
	}
	recorded := ""
	if v.Recorded != nil {
		recorded = *v.Recorded
	}
	return &answerHistoryAtVersion{
		ID: v.ID, URL: measureURL(v.MeasureID, v.Number), Observed: v.Observed,
		Recorded: recorded, Kind: v.Kind, Summary: answerText(v.Summary, 300),
	}
}

func historyAtChanges(a, b *edition) []answerHistoryAtChange {
	changes := []answerHistoryAtChange{}
	if a == nil || b == nil || a.ID == b.ID {
		return changes
	}
	x, y := a.Snapshot, b.Snapshot
	for _, field := range []struct {
		name          string
		before, after *string
	}{
		{"beneficiaires", x.Beneficiaries, y.Beneficiaries}, {"calendrier", x.Timing, y.Timing},
		{"financement", x.Financing, y.Financing},
	} {
		if !reflect.DeepEqual(field.before, field.after) {
			short := func(value *string) *string {
				if value == nil {
					return nil
				}
				s := answerText(*value, 280)
				return &s
			}
			changes = append(changes, answerHistoryAtChange{field.name, short(field.before), short(field.after)})
		}
	}
	for _, field := range []struct {
		name string
		diff bool
	}{
		{"titre", x.Title != y.Title}, {"texte", x.Description != y.Description},
		{"auteur", a.Author != b.Author}, {"statut", x.Scope != y.Scope}, {"edition", x.Edition != y.Edition},
		{"sources", !reflect.DeepEqual(x.SourceRefs, y.SourceRefs)},
		{"chiffres", !reflect.DeepEqual(x.Metrics, y.Metrics)}, {"montants", !reflect.DeepEqual(x.Amounts, y.Amounts)},
	} {
		if field.diff {
			changes = append(changes, answerHistoryAtChange{Field: field.name})
		}
	}
	return changes
}

func (c *snapshot) historySharesSource(a, b *edition) bool {
	if a == nil || b == nil || a.ID == b.ID {
		return false
	}
	for _, ref := range a.Snapshot.SourceRefs {
		address := c.bySource[ref.SourceID].URL
		if address != "" && slices.ContainsFunc(b.Snapshot.SourceRefs, func(other reference) bool {
			return c.bySource[other.SourceID].URL == address
		}) {
			return true
		}
	}
	return false
}

func (c *snapshot) answerAsOf(a answerArgs, text string) (documentaryAnswer, bool, error) {
	if result, handled := c.answerHistoryVersions(a.Question, text); handled {
		return result, true, nil
	}
	if !asksPositionAtDate(a.Question, text) {
		return documentaryAnswer{}, false, nil
	}
	result := newDocumentaryAnswer("historique")
	result.Title = "Versions documentaires à une date donnée"
	dates, ok := historyDates(text)
	if !ok {
		result.describe("ambigu", "dates_historique_a_preciser", "Indiquez une ou deux dates complètes, dans l’ordre chronologique.")
		return result, true, nil
	}
	end := c.Meta.Edition
	if !dayOK(end) {
		end = c.Meta.Updated
	}
	if dates[len(dates)-1] > end {
		result.describe("hors-perimetre", "date_apres_edition", "La date demandée dépasse l’édition documentaire consultée ("+end+").")
		return result, true, nil
	}
	h := &answerHistoryAtDate{From: dates[0], DateBasis: "enregistrement-polradar", TimeZone: "Europe/Paris", Entries: []answerHistoryAtEntry{}}
	result.HistoryAt = h
	compare := len(dates) == 2 || answerHas(text, "aujourd hui", "maintenant", "depuis", "version actuelle", "avec l edition actuelle")
	if compare {
		h.To = end
		if len(dates) == 2 {
			h.To = dates[1]
		}
		result.Coverage.Limit = answerComparisonLimit
	}
	people, topic := c.answerCandidates(text)
	matches, scope, clarification := c.historyMeasures(a.Question, topic, people)
	if clarification != "" {
		result.describe("ambigu", "fiche_historique_a_preciser", clarification)
		return result, true, nil
	}
	h.Matches = len(matches)
	result.Coverage.Scope = scope + " · dates civiles d’enregistrement"
	loc, err := answerAsOfParis()
	if err != nil {
		return documentaryAnswer{}, true, invalidCorpus
	}
	total, visible := 0, 0
	unplaced, stepsBounded, sharedSource := false, false, false
	for _, m := range matches {
		versions := c.history[m.ID]
		before, undated, beforeUnplaced := historyVersionAt(versions, h.From, loc)
		var after *edition
		var afterUnplaced bool
		if compare {
			after, _, afterUnplaced = historyVersionAt(versions, h.To, loc)
		}
		if before == nil || compare && after == nil {
			h.Incomplete++
		}
		unplaced = unplaced || beforeUnplaced || afterUnplaced
		if before == nil && after == nil && len(matches) != 1 {
			continue
		}
		visible++
		selected := []*edition{}
		if before != nil {
			selected = append(selected, before)
		}
		if after != nil && after != before {
			selected = append(selected, after)
		}
		total += len(selected)
		if len(h.Entries) == answerLimit {
			continue
		}
		entry := answerHistoryAtEntry{
			ID: m.ID, Before: historyAtVersion(before), After: historyAtVersion(after),
			Changes: historyAtChanges(before, after), Steps: []answerHistoryAtVersion{}, Undated: undated,
			SharedSourceAddress: c.historySharesSource(before, after),
		}
		sharedSource = sharedSource || entry.SharedSourceAddress
		if compare {
			for i := range versions {
				v := &versions[i]
				day := historyRecordingDate(v.Recorded, loc)
				if day <= h.From || day > h.To {
					continue
				}
				entry.StepTotal++
				if len(entry.Steps) < answerAsOfStepLimit {
					entry.Steps = append(entry.Steps, *historyAtVersion(v))
				}
			}
		}
		stepsBounded = stepsBounded || entry.StepTotal > len(entry.Steps)
		person := c.people[m.Candidate]
		last := max(h.From, h.To)
		if dayOK(person.WithdrawnOn) && person.WithdrawnOn <= last {
			source := c.answerCitation(reference{SourceID: person.StatusSource})
			proofDay := source.Publication
			if !dayOK(proofDay) {
				proofDay = source.Consultation
			}
			if source.ID != "" && source.URL != "" && dayOK(proofDay) && proofDay <= last {
				entry.Withdrawal = &answerHistoryAtWithdrawal{Date: person.WithdrawnOn, Source: source}
			}
		}
		h.Entries = append(h.Entries, entry)
		for _, v := range selected {
			item := c.measureAnswer(c.versionMeasure(m, *v))
			item.Date, item.Kind = historyRecordingDate(v.Recorded, loc), "enregistrement"
			result.Results = append(result.Results, item)
		}
		q := url.Values{"mesure": {m.ID}, "mode": {"dates"}, "dateAvant": {h.From}, "dateApres": {last}, "revision": {c.commit}}
		link := site + "/historique/?" + q.Encode() + "#comparaison-historique"
		result.Links = append(result.Links, answerLink{"Comparer les versions de la fiche", link})
		if len(matches) == 1 {
			result.Coverage.URL = link
		}
	}
	result.Coverage.Total = &total
	switch {
	case len(matches) == 0:
		result.describe("sans-resultat", "aucune_fiche_dans_le_perimetre", "Aucune fiche correspondante dans cette édition et ce périmètre.")
	case total == 0:
		result.describe("sans-resultat", "aucune_version_datee", "Aucune version horodatée ne peut être placée aux dates demandées. La position à ces dates reste indéterminée dans cette édition.")
	case h.Incomplete > 0 || unplaced:
		result.describe("partiel", "historique_date_incomplet", "Des versions horodatées sont disponibles. La comparaison reste incomplète aux dates où des versions ne peuvent pas être placées.")
	case visible > len(h.Entries) || stepsBounded:
		result.describe("partiel", "liste_bornee", "La réponse montre jusqu’à trois fiches et cinq étapes par fiche. Le lien du registre permet de poursuivre la consultation.")
	default:
		result.describe("documente", "", "Les versions retenues sont celles enregistrées dans Polradar à la fin de chaque jour demandé, heure de Paris. Les sources conservent leurs dates de publication connues.")
	}
	if sharedSource {
		result.Explanation += " Une adresse source est commune aux deux versions. Les liens versionnés renvoient aux relevés conservés par Polradar."
	}
	return result, true, nil
}
