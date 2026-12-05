package main

import (
	"regexp"
	"strings"
)

type englishAnswerPresentation struct {
	Language string `json:"language"`
	Title    string `json:"title"`
	Guidance string `json:"guidance"`
}

type englishAlias struct {
	pattern *regexp.Regexp
	text    string
}

func alias(pattern, text string) englishAlias {
	return englishAlias{regexp.MustCompile(`(?i)\b` + pattern + `\b`), text}
}

// Match phrases before their component words. Keep names, identifiers and
// text quoted by the caller intact; these can be exact documentary keys.
var englishPhrases = []englishAlias{
	alias(`compare (?:the )?documents`, "compare les documents"),
	alias(`documentary (?:differences|discrepancies)`, "divergences documentaires"),
	alias(`(?:legal|statutory) retirement age`, "âge légal de départ à la retraite"),
	alias(`(?:under|according to) (?:the )?(?:current |existing )?law`, "selon le droit en vigueur"),
	alias(`current law|law in force`, "droit en vigueur"),
	alias(`what changed|what has changed`, "qu’est-ce qui a changé"),
	alias(`as of|on the date of`, "au"),
	alias(`who (?:will|is going to) win`, "qui va gagner"),
	alias(`who (?:is|are)`, "qui est"),
	alias(`when (?:is|are|will be)(?: the)?`, "quand aura lieu"),
	alias(`compare (?:the )?(?:positions|proposals) of`, "compare les positions de"),
	alias(`(?:the )?source (?:for|of)`, "la source de"),
	alias(`how (?:did|does)`, "comment"),
	alias(`how many|how much`, "combien"),
	alias(`what (?:does|do)`, "que"),
	alias(`what (?:is|are|was|were)(?: the)?|which`, "quel"),
	alias(`presidential election`, "présidentielle"),
	alias(`first round`, "premier tour"),
	alias(`second round|run-off|runoff`, "second tour"),
	alias(`fieldwork (?:dates|period)`, "dates de terrain"),
	alias(`sample size`, "taille de l’échantillon"),
	alias(`voting intentions`, "intentions de vote"),
	alias(`latest|most recent`, "dernier"),
	alias(`public services?`, "service public"),
	alias(`social housing`, "logement social"),
	alias(`health care|healthcare`, "santé"),
	alias(`income tax`, "impôt sur le revenu"),
	alias(`payroll CSG|CSG on wages`, "CSG des salaires"),
	alias(`public debt`, "dette publique"),
	alias(`unemployment rate`, "taux de chômage"),
	alias(`national assembly`, "Assemblée nationale"),
	alias(`european parliament`, "Parlement européen"),
	alias(`voted`, "a voté"),
	alias(`retirement|pensions?`, "retraites"),
	alias(`polls?|polling|surveys?`, "sondage"),
	alias(`parliamentary ballots?`, "scrutin"),
	alias(`election dates`, "dates du scrutin"),
	alias(`candidate status`, "statut de candidature"),
	alias(`funding|financing`, "financement"),
	alias(`proposals`, "propositions"),
	alias(`platform|manifesto|programme|program`, "programme"),
	alias(`between`, "entre"),
	alias(`on|about`, "sur"),
	alias(`and`, "et"),
	alias(`of`, "de"),
}

var documentaryLiteral = regexp.MustCompile(`«[^»]+»|"[^"\n]+"|https?://[^\s]+|[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)+`)

var englishMonthDate = regexp.MustCompile(`(?i)\b(january|february|march|april|may|june|july|august|september|october|november|december) ([0-9]{1,2})(?:st|nd|rd|th)?,? ([0-9]{4})\b`)
var englishDayMonth = regexp.MustCompile(`(?i)\b([0-9]{1,2})(?:st|nd|rd|th)? (january|february|march|april|may|june|july|august|september|october|november|december) ([0-9]{4})\b`)
var englishMonths = map[string]string{
	"january": "janvier", "february": "février", "march": "mars", "april": "avril",
	"may": "mai", "june": "juin", "july": "juillet", "august": "août",
	"september": "septembre", "october": "octobre", "november": "novembre", "december": "décembre",
}

var englishQuestionStart = regexp.MustCompile(`(?i)^\s*(?:what (?:is|are|was|were|does|do|changed)|who (?:is|are|will)|when (?:is|are|will)|how (?:many|much|did|does)|compare (?:the )?documents)\b`)

func isEnglishQuestion(question string) bool {
	return englishQuestionStart.MatchString(question)
}

func replaceEnglishPhrases(text string) string {
	text = englishMonthDate.ReplaceAllStringFunc(text, func(date string) string {
		m := englishMonthDate.FindStringSubmatch(date)
		return m[2] + " " + englishMonths[strings.ToLower(m[1])] + " " + m[3]
	})
	text = englishDayMonth.ReplaceAllStringFunc(text, func(date string) string {
		m := englishDayMonth.FindStringSubmatch(date)
		return m[1] + " " + englishMonths[strings.ToLower(m[2])] + " " + m[3]
	})
	for _, entry := range englishPhrases {
		text = entry.pattern.ReplaceAllString(text, entry.text)
	}
	return text
}

func englishQuestion(question string) string {
	var translated strings.Builder
	start := 0
	for _, literal := range documentaryLiteral.FindAllStringIndex(question, -1) {
		translated.WriteString(replaceEnglishPhrases(question[start:literal[0]]))
		translated.WriteString(question[literal[0]:literal[1]])
		start = literal[1]
	}
	translated.WriteString(replaceEnglishPhrases(question[start:]))
	return translated.String()
}

var englishAnswerTitles = map[string]string{
	"dossier": "Evidence dossier", "calendrier": "Election calendar", "breve": "Campaign updates",
	"candidature": "Candidate profiles", "proposition": "Documented proposals", "comparaison": "Policy comparison",
	"source": "Original sources and passages", "recherche": "Document search", "scrutin": "Parliamentary votes",
	"sondage": "Polling scenarios", "economie": "Economic indicators", "historique": "Document history",
	"juridique": "Current law", "financement": "Costings and funding", "verification": "Documented fact checks",
	"simulation": "Economic scenarios", "territoire": "Local data", "inconnue": "Question outside the covered scope",
}

func englishPresentation(intent, state, reason string) *englishAnswerPresentation {
	guidance := "Use the cited original sources, exact passages, dates and conditions. Source text stays in its original language."
	switch state {
	case "ambigu":
		guidance = "Clarify the subject or reconcile the filters before citing a result."
	case "sans-resultat":
		guidance = "No matching result was found in the covered data. An empty search does not establish that the underlying fact is absent."
	case "hors-perimetre":
		guidance = "The available collections do not support this request."
	case "partiel":
		guidance = "Coverage is partial. Check the original explanation and cite only the evidence each result supports."
	}
	switch reason {
	case "valeurs_documentaires_incompatibles", "passages_contradictoires":
		guidance = "The cited passages disagree on the same documented point. Check both sources and their scope before citing either account."
	}
	return &englishAnswerPresentation{Language: "en", Title: englishAnswerTitles[intent], Guidance: guidance}
}

func presentAnswer(value any, empty bool, err error, language string) (any, bool, error) {
	if result, ok := value.(documentaryAnswer); ok && err == nil && language == "en" {
		result.Presentation = englishPresentation(result.Intent, result.State, result.Reason)
		for i := range result.Parts {
			part := &result.Parts[i]
			if part.ID == "" {
				part.Presentation = englishPresentation(part.Kind, part.State, part.Reason)
			}
		}
		value = result
	}
	return value, empty, err
}
