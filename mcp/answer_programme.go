package main

import (
	"fmt"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"
)

type digitalReview struct {
	Checked   string
	Topics    []digitalTopic
	Documents map[string][]string
}

type digitalTopic struct {
	ID         string
	MeasureIDs []string
}

func programmeWords(topic string) string {
	for _, lead := range []string{"c est quoi ", "qu est ce que ", "peux tu me dire ", "dis moi "} {
		if rest, ok := strings.CutPrefix(topic, lead); ok {
			topic = rest
			break
		}
	}
	topic = strings.NewReplacer(" en matiere de ", " ", " sur la question de ", " ", " sur le sujet de ", " ").Replace(topic)
	terms := slices.DeleteFunc(answerTerms(topic), func(word string) bool {
		switch word {
		case "programme", "programmes", "volet", "mesure", "mesures", "contient", "quoi":
			return true
		}
		return false
	})
	return strings.Join(terms, " ")
}

var programmeObjectQuestion = regexp.MustCompile(`^(?:quel|quels|quelle|quelles) (?:dispositifs?|mecanismes?|propositions?|mesures?|solutions?) (?:a (?:(?:t )?(?:il|elle) )?(?:presente|annonce|decrit|detaille)|met (?:t )?(?:il|elle) en avant|(?:prevoit|envisage|propose|entend) (?:t )?(?:il|elle))\b`)
var programmePartyQuestion = regexp.MustCompile(`^que (?:propose|prevoit|defend|recommande) (?:le parti de|son parti|la formation politique de|sa formation politique)\b`)
var programmeSubjectPrefix = regexp.MustCompile(`\b(?:sur|pour|concernant|en matiere de|au sujet de)\b`)
var programmePersonalPhrases = []string{"personnellement", "a titre personnel", "en son nom propre", "en son propre nom"}

// A qualifier that modifies the subject itself is part of the search terms.
func programmeQuestionHead(topic string) int {
	if prefix := programmeSubjectPrefix.FindStringIndex(topic); prefix != nil {
		return prefix[0]
	}
	return len(topic)
}

func programmeAuthorQualifier(topic string) string {
	personal := answerHas(strings.TrimSpace(topic[:programmeQuestionHead(topic)]), programmePersonalPhrases...)
	party := programmePartyQuestion.MatchString(topic)
	switch {
	case personal && party:
		return "ambigu"
	case personal:
		return "personnel"
	case party:
		return "parti"
	default:
		return ""
	}
}

func programmeAuthorMatches(m measure, person candidate, qualifier string) bool {
	switch qualifier {
	case "personnel":
		return (m.Scope == "campagne" || m.Scope == "orientation") && m.DisplayAuthor == person.Name
	case "parti":
		return m.Scope == "parti" && normalize(m.DisplayAuthor) == normalize(person.Party)
	default:
		return true
	}
}

var programmeNaturalPhrases = strings.NewReplacer(
	" ancien conjoint ", " ex conjoint ",
	" ancienne conjointe ", " ex conjointe ",
)

func naturalProgrammeTopic(topic, qualifier string) string {
	if qualifier == "parti" {
		topic = strings.TrimSpace(programmePartyQuestion.ReplaceAllString(topic, " "))
	}
	if qualifier == "personnel" {
		end := programmeQuestionHead(topic)
		head := " " + strings.TrimSpace(topic[:end]) + " "
		for _, phrase := range programmePersonalPhrases {
			head = strings.ReplaceAll(head, " "+phrase+" ", " ")
		}
		topic = strings.TrimSpace(head + topic[end:])
	}
	topic = strings.TrimPrefix(topic, "d apres ")
	topic = strings.TrimPrefix(topic, "a la lecture du programme ")
	topic = strings.TrimPrefix(topic, "que propose contre ")
	topic = strings.TrimSuffix(topic, " d apres")
	text := " " + programmeObjectQuestion.ReplaceAllString(topic, " ") + " "
	return strings.Join(strings.Fields(programmeNaturalPhrases.Replace(text)), " ")
}

func (c *snapshot) answerRefinedProgramme(result *documentaryAnswer, person candidate, words, qualifier string) error {
	if words == "" || utf8.RuneCountInString(words) > maxSearchQueryLength {
		result.describe("ambigu", "sujet_a_preciser", "Précisez le sujet de la proposition que vous souhaitez examiner.")
		return nil
	}
	if qualifier == "" {
		return c.answerMatchedProposals(result, searchArgs{Query: words, Candidate: person.ID, Limit: answerLimit})
	}
	search := searchArgs{Candidate: person.ID}
	if qualifier == "parti" {
		search.Scope = "parti"
		result.Coverage.Scope = "Fiches de " + person.Party + " dans le dossier de " + person.Name
	} else {
		result.Coverage.Scope = "Fiches directement attribuées à " + person.Name
	}
	query := measureQuery(strings.Join(lexicalTokens(words), " "))
	terms := lexicalTerms(query)
	if len(terms) == 0 {
		result.describe("ambigu", "sujet_a_preciser", "Précisez le sujet de la proposition que vous souhaitez examiner.")
		return nil
	}
	type match struct{ index, rank int }
	matches := []match{}
	for i := range c.searchIndex.rows(search, terms, len(c.Measures)) {
		m := c.Measures[i]
		if m.Candidate != person.ID || m.Scope == "archive" || !programmeAuthorMatches(m, person, qualifier) {
			continue
		}
		if rank, ok := c.lexical[i].rank(query, terms); ok {
			matches = append(matches, match{i, rank})
		}
	}
	slices.SortFunc(matches, func(a, b match) int {
		if a.rank != b.rank {
			return b.rank - a.rank
		}
		if order := strings.Compare(c.lexical[a.index].title, c.lexical[b.index].title); order != 0 {
			return order
		}
		return strings.Compare(c.Measures[a.index].ID, c.Measures[b.index].ID)
	})
	for _, hit := range matches[:min(len(matches), answerLimit)] {
		result.Results = append(result.Results, c.measureAnswer(c.Measures[hit.index]))
	}
	result.finish(len(matches), "Chaque fiche indique le document et le passage qui l’étayent.")
	return nil
}

// A theme heading identifies a catalogue, while a narrower query keeps its terms.
func (c *snapshot) answerProgrammeTopic(result *documentaryAnswer, words string, people []candidate) (bool, error) {
	if words == "" {
		return false, nil
	}
	person := candidate{}
	if len(people) == 1 {
		person = people[0]
	}
	digital, detail, liberty := digitalSubject(words)
	if digital && person.WithdrawnOn == "" {
		return c.answerDigitalProgramme(result, person, detail, liberty)
	}
	themes := c.SearchThemes
	if len(themes) == 0 {
		themes = c.Themes
	}
	for _, subject := range themes {
		if words != programmeWords(normalize(subject.Label)) && words != programmeWords(normalize(subject.ID)) {
			continue
		}
		args := searchArgs{Theme: subject.ID, Candidate: person.ID, Limit: answerLimit}
		if person.ID == "" {
			args.CandidateStatus = "actives"
		}
		data, _, err := c.matchMeasures(args)
		if err != nil {
			return true, err
		}
		page := data.(map[string]any)
		result.Title = subject.Label + " dans les programmes"
		result.Coverage.Scope = "Fiches courantes rattachées au thème « " + subject.Label + " »"
		themeURL := site + "/themes/" + subject.ID + "/"
		if !slices.ContainsFunc(c.Themes, func(primary theme) bool { return primary.ID == subject.ID }) {
			themeURL = site + "/recherche/#type=mesure&theme=" + subject.ID
		}
		result.Coverage.URL = themeURL
		result.Links = []answerLink{{"Parcourir le thème " + subject.Label, themeURL}}
		if person.ID != "" {
			result.Title = subject.Label + " dans le dossier de " + person.Name
			result.Coverage.Scope += " pour " + person.Name
			candidateURL := site + "/candidats/" + person.ID + "/"
			result.Links = append([]answerLink{{"Consulter le dossier de " + person.Name, candidateURL}}, result.Links...)
		}
		for _, row := range page["resultats"].([]map[string]any) {
			result.Results = append(result.Results, c.measureAnswer(c.Measures[c.byID[row["id"].(string)]]))
		}
		result.finish(page["total"].(int), "Les fiches du thème indiquent l’auteur et le document d’origine.")
		return true, nil
	}
	return false, nil
}

func digitalSubject(words string) (digital bool, detail string, liberty bool) {
	if words == "liberte expression" {
		return true, "", true
	}
	terms := strings.Fields(words)
	if slices.Contains(terms, "numerique") {
		rest := slices.DeleteFunc(terms, func(w string) bool {
			return w == "numerique" || w == "strategie" || w == "transition"
		})
		narrow := strings.Join(rest, " ")
		return true, narrow, narrow == "liberte expression"
	}
	return false, "", false
}

func (c *snapshot) answerDigitalProgramme(result *documentaryAnswer, person candidate, detail string, liberty bool) (bool, error) {
	dossiers, err := c.dossiers()
	if err != nil {
		return true, err
	}
	review := dossiers.Digital
	if review == nil {
		// Older site releases can still be read through the proof search.
		return false, nil
	}
	if !dayOK(review.Checked) || len(review.Topics) == 0 {
		return true, invalidCorpus
	}

	title := "Le numérique"
	if liberty {
		title = "La liberté d’expression"
		detail = ""
	}
	result.Title = title + " dans les programmes"
	result.Coverage.Scope = "Fiches de la revue documentaire du numérique"
	result.Coverage.URL = site + "/numerique/candidats/"
	if person.ID != "" {
		result.Title = title + " dans le dossier de " + person.Name
		result.Coverage.Scope += " pour " + person.Name
		result.Coverage.URL += "#" + person.ID
	}
	result.Links = []answerLink{{"Consulter les fiches et les documents examinés", result.Coverage.URL}}
	if liberty {
		result.Links = append(result.Links, answerLink{"Consulter le dossier Liberté d’expression", site + "/numerique/liberte-expression/"})
	}
	if person.ID != "" {
		result.Links = append(result.Links, answerLink{"Ouvrir le dossier de " + person.Name, site + "/candidats/" + person.ID + "/"})
	}

	seen := map[string]bool{}
	groups := make([][]int, 0, len(review.Topics))
	total, relevant := 0, 0
	terms := lexicalTerms(detail)
	for _, topic := range review.Topics {
		if liberty && topic.ID != "liberte-expression" {
			continue
		}
		matches := []int{}
		for _, id := range topic.MeasureIDs {
			i, ok := c.byID[id]
			if !ok || seen[id] || c.Measures[i].Scope == "archive" {
				return true, invalidCorpus
			}
			seen[id] = true
			m := c.Measures[i]
			if person.ID != "" && person.ID != m.Candidate || c.people[m.Candidate].WithdrawnOn != "" {
				continue
			}
			relevant++
			if _, matchesTerms := c.lexical[i].rank(detail, terms); matchesTerms {
				matches = append(matches, i)
			}
		}
		total += len(matches)
		if len(matches) > 0 {
			groups = append(groups, matches)
		}
	}

	// Take one result per editorial topic before taking a second from a topic.
	for i := 0; len(result.Results) < answerLimit && len(result.Results) < total; i++ {
		for _, group := range groups {
			if i < len(group) {
				result.Results = append(result.Results, c.measureAnswer(c.Measures[group[i]]))
				if len(result.Results) == answerLimit {
					break
				}
			}
		}
	}
	if total == 0 {
		if len(terms) > 0 {
			data, empty, err := c.matchMeasures(searchArgs{
				Query: "numerique " + detail, Candidate: person.ID, CandidateStatus: "actives", Limit: answerLimit,
			})
			if err != nil {
				return true, err
			}
			if !empty {
				page := data.(map[string]any)
				result.Coverage.Scope = "Fiches courantes du corpus mentionnant le numérique et les termes de la question"
				for _, row := range page["resultats"].([]map[string]any) {
					result.Results = append(result.Results, c.measureAnswer(c.Measures[c.byID[row["id"].(string)]]))
				}
				result.finish(page["total"].(int), "Les fiches correspondent aux termes recherchés dans le corpus. Le dossier numérique donne accès à la sélection thématique.")
				return true, nil
			}
		}
		result.Coverage.Total = &total
		switch {
		case relevant != 0:
			result.describe("sans-resultat", "sujet_non_retrouve", "Les mots de la question ne correspondent à aucune fiche de la sélection. Le dossier donne accès aux sujets documentés.")
		case person.ID != "" && len(review.Documents[person.ID]) == 0:
			result.describe("sans-resultat", "revue_non_documentee", "La revue de ce dossier reste à compléter. Le dossier du candidat permet de consulter les autres sources disponibles.")
		default:
			result.describe("sans-resultat", "aucune_fiche_dans_la_revue", "Les documents examinés sont accessibles dans la revue. Aucune fiche précise n’est reliée à cette question dans ce périmètre.")
		}
		return true, nil
	}
	explanation := "La revue relie une fiche à ses sources."
	if total > 1 {
		explanation = fmt.Sprintf("La revue relie %d fiches à leurs sources.", total)
	}
	result.finish(total, explanation)
	return true, nil
}
