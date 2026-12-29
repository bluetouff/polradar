package main

import (
	"context"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

const answerConstraintLabelLimit = 120
const answerConstraintVersionLimit = 100000

var answerConstraintTypes = []string{
	"agenda", "breve", "candidat", "consultation", "dossier", "droit", "evenement", "evolution",
	"indicateur", "mesure", "question", "repere", "simulateur", "sondage",
	"source", "territoire", "theme", "verification", "vote",
}

var (
	answerConstraintID     = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)
	answerConstraintYear   = regexp.MustCompile(`^[1-9][0-9]{3}$`)
	answerPublicationYear  = regexp.MustCompile(`\b(?:publie(?:s|e|es)?|par(?:u|us|ue|ues)) en ([1-9][0-9]{3})\b`)
	answerConstraintScopes = []string{"campagne", "parti", "orientation", "archive"}
)

type answerConstraints struct {
	CatalogueYear string `json:"catalogueYear,omitempty" jsonschema:"Millésime affiché dans le catalogue Web, distinct de la date de publication d’une source."`

	Candidates []string `json:"candidates,omitempty" jsonschema:"Liste de candidatures admissibles, par identifiant. Les candidatures nommées dans la question doivent appartenir à cette liste."`
	Party      string   `json:"party,omitempty" jsonschema:"Nom exact d’une formation apparaissant comme auteur du document de parti."`
	Author     string   `json:"author,omitempty" jsonschema:"Nom exact de l’auteur documentaire, en ignorant les accents et la casse."`
	Theme      string   `json:"theme,omitempty" jsonschema:"Identifiant d’un thème principal ou secondaire."`
	Type       string   `json:"type,omitempty" jsonschema:"Type documentaire du catalogue, si le moteur peut le garantir pour cette question."`
	Year       string   `json:"year,omitempty" jsonschema:"Année de publication au format AAAA."`
	From       string   `json:"from,omitempty" jsonschema:"Borne incluse de publication au format AAAA-MM-JJ."`
	To         string   `json:"to,omitempty" jsonschema:"Borne incluse de publication au format AAAA-MM-JJ."`
	Scope      string   `json:"scope,omitempty" jsonschema:"Statut documentaire d’une fiche : campagne, parti, orientation ou archive."`
	Archives   *bool    `json:"archives,omitempty" jsonschema:"Inclure les fiches documentaires archivées. Les propositions les excluent par défaut."`
	Version    *int     `json:"version,omitempty" jsonschema:"Numéro de version d’une fiche désignée précisément par la question."`
	Edition    string   `json:"edition,omitempty" jsonschema:"Date d’édition du corpus, au format AAAA-MM-JJ. Seule l’édition servie est interrogeable."`
}

func (f *answerConstraints) validate() error {
	if f == nil {
		return nil
	}
	if f.CatalogueYear != "" && !answerConstraintYear.MatchString(f.CatalogueYear) || len(f.Candidates) > answerComparisonLimit || f.Type != "" && !slices.Contains(answerConstraintTypes, f.Type) ||
		f.Scope != "" && !slices.Contains(answerConstraintScopes, f.Scope) ||
		f.Version != nil && (*f.Version < 1 || *f.Version > answerConstraintVersionLimit) || f.Year != "" && !answerConstraintYear.MatchString(f.Year) {
		return errFilter
	}
	for i, id := range f.Candidates {
		if !constraintID(id) || slices.Contains(f.Candidates[:i], id) {
			return errFilter
		}
	}
	if f.Theme != "" && !constraintID(f.Theme) {
		return errFilter
	}
	for _, label := range []string{f.Party, f.Author} {
		if label != "" && (!utf8.ValidString(label) || utf8.RuneCountInString(label) > answerConstraintLabelLimit ||
			strings.IndexFunc(label, unicode.IsControl) >= 0 || normalize(label) == "") {
			return errFilter
		}
	}
	for _, date := range []string{f.From, f.To, f.Edition} {
		if date != "" && (!dayOK(date) || !answerConstraintYear.MatchString(date[:4])) {
			return errFilter
		}
	}
	if f.From != "" && f.To != "" && f.From > f.To {
		return errFilter
	}
	return nil
}

func constraintID(id string) bool {
	return len(id) <= 96 && answerConstraintID.MatchString(id)
}

func (f answerConstraints) publicationFiltered() bool {
	return f.Year != "" || f.From != "" || f.To != ""
}

func (f answerConstraints) matchesPublication(value string) bool {
	if !f.publicationFiltered() {
		return true
	}
	if len(value) == 4 && answerConstraintYear.MatchString(value) {
		// Year-only evidence can establish a date range only if the range
		// includes the whole year. An overlap is not proof of inclusion.
		return (f.Year == "" || value == f.Year) &&
			(f.From == "" || value+"-01-01" >= f.From) &&
			(f.To == "" || value+"-12-31" <= f.To)
	}
	return dayOK(value) && (f.Year == "" || value[:4] == f.Year) && dateOverlaps(value, f.From, f.To)
}

func (f answerConstraints) sourcesInPeriod(c *snapshot, refs []reference) bool {
	if !f.publicationFiltered() {
		return true
	}
	for _, ref := range refs {
		s := c.bySource[ref.SourceID]
		value := ""
		if s.Published != nil {
			value = *s.Published
		} else if s.PublishedYear != nil {
			value = *s.PublishedYear
		}
		if !f.matchesPublication(value) {
			return false
		}
	}
	return len(refs) > 0
}

func (f answerConstraints) hasFilters() bool {
	return f.CatalogueYear != "" || len(f.Candidates) != 0 || f.Party != "" || f.Author != "" || f.Theme != "" ||
		f.Type != "" || f.publicationFiltered() || f.Scope != "" || f.Archives != nil || f.Version != nil
}

func (f answerConstraints) caseFiltersOnly() bool {
	return f.Theme == "" && !f.publicationFiltered() && f.Scope == "" && f.Archives == nil && f.Version == nil &&
		f.Party == "" && f.Author == ""
}

func (a *documentaryAnswer) unsupportedConstraint(text string) {
	a.describe("partiel", "contrainte_non_applicable", text)
}

func (a *documentaryAnswer) contradictoryConstraints(text string) {
	a.describe("ambigu", "contraintes_contradictoires", text)
}

func (c *snapshot) answerConstrained(ctx context.Context, result *documentaryAnswer, args answerArgs, topic string, people []candidate) (bool, error) {
	f := *args.Constraints
	f.Party, f.Author = strings.TrimSpace(f.Party), strings.TrimSpace(f.Author)
	acknowledged := f
	result.Constraints = &acknowledged
	for _, id := range f.Candidates {
		if c.people[id].ID == "" {
			return true, errFilter
		}
	}
	if f.Theme != "" {
		match := func(t theme) bool { return t.ID == f.Theme }
		if !slices.ContainsFunc(c.Themes, match) && !slices.ContainsFunc(c.SearchThemes, match) {
			return true, errFilter
		}
	}
	if f.Edition != "" && f.Edition != c.Meta.Edition {
		result.unsupportedConstraint("L’édition demandée n’est pas celle du corpus accessible. Choisissez l’édition en cours pour obtenir une réponse.")
		return true, nil
	}
	if !f.hasFilters() {
		return false, nil
	}
	if f.Scope == "archive" && f.Archives != nil && !*f.Archives {
		result.contradictoryConstraints("Le statut Archive et l’exclusion des archives ne peuvent pas être appliqués ensemble.")
		return true, nil
	}
	if f.Year != "" && !dateOverlaps(f.Year, f.From, f.To) {
		result.contradictoryConstraints("L’année demandée est en dehors de la période de publication sélectionnée.")
		return true, nil
	}
	if match := answerPublicationYear.FindStringSubmatch(normalize(args.Question)); match != nil {
		if !dateOverlaps(match[1], f.From, f.To) || f.Year != "" && match[1] != f.Year {
			result.contradictoryConstraints("L’année de publication écrite dans la question est incompatible avec les dates sélectionnées.")
			return true, nil
		}
		f.Year = match[1]
		topic = strings.Join(strings.Fields(answerPublicationYear.ReplaceAllString(topic, " ")), " ")
	}

	if len(f.Candidates) != 0 {
		for _, person := range people {
			if !slices.Contains(f.Candidates, person.ID) {
				result.contradictoryConstraints("La question nomme une candidature absente du filtre. Modifiez la question ou la sélection de candidatures.")
				return true, nil
			}
		}
		if len(people) == 0 {
			for _, id := range f.Candidates {
				people = append(people, c.people[id])
			}
		}
	}
	if f.Theme != "" {
		if named, ok := c.historyTheme(topic); ok && named.ID != f.Theme {
			result.contradictoryConstraints("Le thème indiqué dans la question diffère du thème sélectionné.")
			return true, nil
		}
	}
	if result.Intent == "recherche" {
		if f.Version != nil || f.From != "" || f.To != "" || f.Year != "" || f.Party != "" {
			result.unsupportedConstraint("Les passages du catalogue ne garantissent pas la version de fiche, la formation ou la période de publication demandée. Utilisez la recherche de propositions ou modifiez le filtre.")
			return true, nil
		}
		return false, nil
	}
	if f.CatalogueYear != "" { // The catalogue year is not a source publication date.
		key, exact := c.catalogueQuestion(args.Question)
		found, err := c.discoverFilteredDocuments(ctx, args.Question, key, exact, args.Offset, &f, nil, nil)
		*result = found
		return true, err
	}
	switch result.Intent {
	case "proposition", "source", "historique", "financement":
		if f.Type == "" || f.Type == "mesure" {
			return true, c.answerConstrainedMeasures(result, args.Question, topic, people, f)
		}
	case "candidature":
		if (f.Type == "" || f.Type == "candidat") && f.caseFiltersOnly() && len(people) == 1 {
			c.answerCandidateProfile(result, people[0], topic)
			return true, nil
		}
	case "comparaison":
		if (f.Type == "" || f.Type == "question") && f.caseFiltersOnly() {
			return true, c.answerComparison(result, topic, people, args.Question)
		}
	case "sondage":
		if (f.Type == "" || f.Type == "sondage") && f.Party == "" && f.Theme == "" && f.Scope == "" && f.Archives == nil && f.Version == nil {
			return true, c.answerPollsWhere(result, args.Question, topic, people, &f)
		}
	}
	if f.Type != "" {
		result.unsupportedConstraint("Le type de document sélectionné ou son association avec les autres filtres ne peut pas être appliqué à cette question. Modifiez les filtres pour poursuivre.")
	} else {
		result.unsupportedConstraint("Le moteur ne peut pas appliquer tous ces filtres aux preuves de cette question. Modifiez les filtres pour poursuivre.")
	}
	return true, nil
}

func (c *snapshot) answerConstrainedMeasures(result *documentaryAnswer, question, topic string, people []candidate, f answerConstraints) error {
	qualifier := programmeAuthorQualifier(topic)
	if qualifier == "ambigu" || f.Party != "" && qualifier == "personnel" ||
		f.Party != "" && f.Author != "" && normalize(f.Party) != normalize(f.Author) {
		result.contradictoryConstraints("Les indications d’auteur et de formation politique ne désignent pas la même attribution.")
		return nil
	}
	if qualifier != "" && len(people) != 1 {
		result.unsupportedConstraint("Précisez la candidature dont vous souhaitez distinguer les propositions personnelles et les documents de parti.")
		return nil
	}
	version := 0
	if f.Version != nil {
		version = *f.Version
	}
	for _, raw := range answerVersion.FindAllStringSubmatch(normalize(question), -1) {
		n, _ := strconv.Atoi(raw[1])
		if version != 0 && version != n {
			result.contradictoryConstraints("La question et le filtre ne désignent pas la même version documentaire.")
			return nil
		}
		version = n
	}
	includeArchives := f.Archives != nil && *f.Archives
	result.Coverage.Scope = "Fiches et références originales correspondant aux contraintes documentaires"
	keep := func(m measure) bool {
		return (len(people) == 0 || slices.ContainsFunc(people, func(person candidate) bool { return person.ID == m.Candidate })) &&
			(f.Theme == "" || m.Theme == f.Theme || slices.Contains(m.SecondaryThemes, f.Theme)) &&
			(f.Scope == "" && (m.Scope != "archive" || includeArchives) || m.Scope == f.Scope) &&
			(f.Author == "" || normalize(m.DisplayAuthor) == normalize(f.Author)) &&
			(f.Party == "" || m.Scope == "parti" && normalize(m.DisplayAuthor) == normalize(f.Party)) &&
			(qualifier == "" || programmeAuthorMatches(m, people[0], qualifier)) &&
			f.sourcesInPeriod(c, m.SourceRefs)
	}
	if m, ok := c.requestedMeasure(question); ok {
		if len(people) != 0 && !slices.ContainsFunc(people, func(person candidate) bool { return person.ID == m.Candidate }) {
			result.contradictoryConstraints("La fiche désignée appartient à une autre candidature que celles demandées.")
			return nil
		}
		if version != 0 {
			history := c.history[m.ID]
			idx := slices.IndexFunc(history, func(v edition) bool { return version == v.Number })
			if idx < 0 {
				result.finish(0, "")
				return nil
			}
			m = c.versionMeasure(m, history[idx])
		}
		if !keep(m) {
			result.finish(0, "")
			return nil
		}
		if _, request := ficheFieldQuestion(question); request != "" {
			if fields := requestedFicheFields(request); len(fields) > 0 {
				c.answerFieldsFromMeasure(result, m, fields)
				return nil
			}
		}
		if result.Intent == "financement" {
			c.answerMeasureFunding(result, m)
			return nil
		}
		return c.finishConstrainedMeasures(result, []measure{m}, 1)
	}
	if version != 0 || result.Intent != "proposition" {
		result.unsupportedConstraint("Indiquez l’identifiant exact d’une fiche pour appliquer ces filtres à une version, à un financement ou à un passage précis.")
		return nil
	}
	words := programmeWords(naturalProgrammeTopic(topic, qualifier))
	if words == "" && len(people) == 0 || utf8.RuneCountInString(words) > maxSearchQueryLength {
		result.describe("ambigu", "sujet_a_preciser", "Précisez le sujet de la proposition ou choisissez une candidature.")
		return nil
	}
	search := searchArgs{Query: words, Theme: f.Theme, Scope: f.Scope, Limit: answerLimit, includeArchives: includeArchives}
	if len(people) == 1 {
		search.Candidate = people[0].ID
	}
	data, _, err := c.matchMeasuresWhere(search, keep)
	if err != nil {
		return err
	}
	page := data.(map[string]any)
	rows := page["resultats"].([]map[string]any)
	selected := make([]measure, 0, len(rows))
	for _, row := range rows {
		selected = append(selected, c.Measures[c.byID[row["id"].(string)]])
	}
	return c.finishConstrainedMeasures(result, selected, page["total"].(int))
}

func (c *snapshot) finishConstrainedMeasures(result *documentaryAnswer, selected []measure, total int) error {
	for _, m := range selected {
		item := c.measureAnswer(m)
		if len(item.Sources) > 0 {
			result.Results = append(result.Results, item)
		}
	}
	if len(result.Results) < len(selected) {
		result.Coverage.Total = &total
		result.describe("partiel", "piece_non_disponible", "Certains résultats ne disposent pas de référence originale exploitable dans ce périmètre.")
	} else {
		result.finish(total, "Chaque fiche et ses références correspondent aux contraintes documentaires demandées.")
	}
	return nil
}
