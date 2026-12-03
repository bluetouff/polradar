package main

import (
	"regexp"
	"strings"
)

type schoolLevel struct {
	label string
	cycle string
	names []string
}

var assessmentLevels = []schoolLevel{
	{"CP", "primaire", []string{"cp", "cours preparatoire"}},
	{"CE1", "primaire", []string{"ce1"}},
	{"CE2", "primaire", []string{"ce2"}},
	{"CM1", "primaire", []string{"cm1"}},
	{"CM2", "primaire", []string{"cm2"}},
	{"sixième", "college", []string{"sixieme", "6e", "6eme"}},
	{"cinquième", "college", []string{"cinquieme", "5e", "5eme"}},
	{"quatrième", "college", []string{"quatrieme", "4e", "4eme"}},
	{"troisième", "college", []string{"troisieme", "3e", "3eme"}},
	{"seconde", "lycee", []string{"seconde"}},
	{"première", "lycee", []string{"premiere"}},
	{"terminale", "lycee", []string{"terminale"}},
}

var assessmentInterview = regexp.MustCompile(`\b(?:entretien|interview|podcast)\b`)
var assessmentInterviewer = regexp.MustCompile(`\b(?:avec|anime par|mene par) ([a-z]+(?: [a-z]+){1,3})$`)

func (c *snapshot) answerSchoolAssessmentLevels(result *documentaryAnswer, person candidate, question, topic string) bool {
	if !answerHas(topic, "quels niveaux", "quelles classes") ||
		!answerHas(topic, "evaluation", "evaluations", "evaluer") {
		return false
	}
	cycle := ""
	for _, label := range []string{"primaire", "college", "lycee"} {
		if answerHas(topic, label) {
			if cycle != "" {
				return false
			}
			cycle = label
		}
	}
	// A named interview limits the scope of the answer.
	head, _, hasSubject := strings.Cut(question, ",")
	frame := normalize(head)
	if !hasSubject || !assessmentInterview.MatchString(frame) ||
		programmeGapYear.MatchString(topic) || answerHas(topic, programmeMetricMonths...) {
		return false
	}
	identified := assessmentInterviewer.FindStringSubmatch(frame)
	if identified == nil {
		return false
	}
	interviewer := identified[1]
	var selected answerItem
	for _, index := range c.searchIndex.candidates[person.ID] {
		m := c.Measures[index]
		if m.Theme != "education" || !programmeAuthorMatches(m, person, "personnel") {
			continue
		}
		title := normalize(m.Title)
		if !answerHas(title, "evaluation", "evaluations", "evaluer") || !answerHas(title, "eleves") {
			continue
		}
		description := normalize(m.Description)
		var proof answerSource
		for _, ref := range m.SourceRefs {
			// A repère that identifies the interview locates the actual
			// passage among recordings and summaries of the same exchange.
			if !answerHas(normalize(ref.Locator), interviewer) {
				continue
			}
			citation := c.answerCitation(ref)
			if citation.URL == "" || citation.Document == "" {
				continue
			}
			if proof.URL != "" && proof.URL != citation.URL {
				return false
			}
			proof = citation
		}
		if proof.ID == "" || proof.URL == "" {
			continue
		}
		item := c.measureAnswer(m)
		item.Facts = nil
		for _, level := range assessmentLevels {
			if (cycle == "" || cycle == level.cycle) && answerHas(title, level.names...) &&
				answerHas(description, level.names...) {
				item.Facts = append(item.Facts, answerFact{Label: "Niveau où une évaluation est proposée", Value: level.label,
					SourceID: proof.ID, URLSource: proof.URL})
			}
		}
		if len(item.Facts) == 0 || len(item.Facts) > answerFactLimit {
			continue
		}
		if selected.ID != "" {
			return false
		}
		item.Summary = ""
		item.Sources = []answerSource{proof}
		selected = item
	}
	if selected.ID == "" {
		return false
	}
	result.Results = append(result.Results, selected)
	result.finish(1, "Les niveaux sont ceux indiqués pour le périmètre demandé dans cet entretien.")
	return true
}
