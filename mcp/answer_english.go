package main

import (
	"regexp"
	"strings"
)

type englishAlias struct {
	pattern *regexp.Regexp
	text    string
}

func alias(pattern, text string) englishAlias {
	return englishAlias{regexp.MustCompile(`(?i)\b` + pattern + `\b`), text}
}

// These phrases identify English queries that lack a question word, including
// keywords entered in the catalogue.
var englishTopicPhrases = []englishAlias{
	alias("encryption", "chiffrement"),
	alias("cyber ?security", "cybersécurité"),
	alias("backdoors?", "porte dérobée"),
	alias("anti ?social behavio[u]?r", "incivilités"),
	alias("(?:loss|deprivation|revocation) of (?:French )?(?:citizenship|nationality)", "déchéance de nationalité"),
	alias("(?:France['’]s |French )?(?:pension|retirement)(?: system)? (?:reforms?|overhaul)(?: in France)?", "réforme des retraites"),
	alias("(?:reforms?|changes) (?:to|of|in) (?:France['’]s |(?:the )?French |the )?(?:pension|retirement) system", "réforme des retraites"),
	alias("cost of living|purchasing power", "pouvoir d’achat"),
	alias("minimum wage", "SMIC"),
	alias("unemployment (?:benefits?|insurance)", "assurance chômage"),
	alias("inheritance tax(?:es)?", "droits de succession"),
	alias("health ?care (?:reforms?|overhaul)", "réforme de la santé"),
	alias("housing (?:shortage|crisis)", "crise du logement"),
	alias("housing (?:supply|production)", "production de logements"),
	alias("dock dues", "octroi de mer"),
	alias("public land", "terrains publics"),
	alias("outermost regions?", "régions ultrapériphériques"),
	alias("(?:EU|European) (?:standards|rules)", "normes européennes"),
	alias("immigration policy", "politique d’immigration"),
	alias("public spending", "dépenses publiques"),
	alias("defen[cs]e spending", "dépenses de défense"),
	alias(`(?:(?:the )?financial networks? behind drug trafficking|(?:the )?money (?:made by|from) drug (?:gangs?|traffickers?)|drug traffickers?['’](?:s)? money)`, "circuits financiers du narcotrafic"),
	alias(`drug trafficking`, "narcotrafic"),
}

// Match phrases before their component words. Keep names, identifiers and
// text quoted by the caller intact; these can be exact documentary keys.
var englishPhrases = []englishAlias{
	alias(`what retirement age (?:does|do)`, "quel âge de départ à la retraite propose"),
	alias(`nuclear (?:power|energy|electricity(?: generation)?)`, "électricité nucléaire"),
	alias(`nuclear deterrence`, "dissuasion nucléaire"),
	alias(`nuclear (?:policy|proposals?)`, "nucléaire"),
	alias(`(?:the )?pension contribution (?:period|years|requirements)`, "durée de cotisation pour la retraite"),
	alias(`(?:the )?contribution (?:period|years)`, "durée de cotisation"),
	alias(`(?:legal|statutory) retirement age`, "âge légal de départ à la retraite"),
	alias(`retirement age`, "âge de départ à la retraite"),
	alias(`(?:the )?candidates propose`, "proposent les candidats"),
	alias(`open|find|look up`, "retrouve"),
	alias(`compare (?:the )?documents`, "compare les documents"),
	alias(`documentary (?:differences|discrepancies)`, "divergences documentaires"),
	alias(`(?:under|according to) (?:the )?(?:current |existing )?law`, "selon le droit en vigueur"),
	alias(`current law|law in force`, "droit en vigueur"),
	alias(`what changed|what has changed`, "qu’est-ce qui a changé"),
	alias(`as of|on the date of`, "au"),
	alias(`who (?:will|is going to) win`, "qui va gagner"),
	alias(`who (?:is|are)`, "qui est"),
	alias(`when (?:is|are|will be)(?: the)?`, "quand aura lieu"),
	alias(`compare (?:the )?(?:positions|proposals) of`, "compare les positions de"),
	alias(`(?:the )?source (?:for|of)`, "la source de"),
	alias(`how (?:did|does|would)`, "comment"),
	alias(`how many|how much`, "combien"),
	alias(`what (?:does|do)`, "que"),
	alias(`what did`, "que"),
	alias(`what (?:alliance|coalition) did`, "quelle coalition"),
	alias(`which countries did`, "quels pays"),
	alias(`(?:call|called) for`, "propose"),
	alias(`(?:go|going) after`, "cibler"),
	alias(`(?:mention(?:s|ed)?|say|said)`, "cite"),
	alias(`strikes on Cuba`, "frappes à Cuba"),
	alias(`(?:at )?(?:the )?Cuba solidarity rally`, "au rassemblement de soutien à Cuba"),
	alias(`after the`, "après les"),
	alias(`for his`, "pour sa"),
	alias(`(?:the )?Caribbean`, "Caraïbes"),
	alias(`Mexico`, "Mexique"),
	alias(`Brazil`, "Brésil"),
	alias(`(?:for )?cooperation with`, "coopération avec"),
	alias(`what (?:is|are|was|were)(?: the)?|which`, "quel"),
	alias(`dates (?:of|for) the (?:French )?(?:([0-9]{4}) )?(?:French )?presidential election`, "dates de la présidentielle $1"),
	alias(`(?:French )?(?:([0-9]{4}) )?(?:French )?presidential election dates`, "dates de la présidentielle $1"),
	alias(`(?:French )?([0-9]{4}) (?:French )?presidential election`, "la présidentielle $1"),
	alias(`French presidential election`, "la présidentielle"),
	alias(`presidential election`, "présidentielle"),
	alias(`first round`, "premier tour"),
	alias(`second round|run-off|runoff`, "second tour"),
	alias(`fieldwork (?:dates|period)`, "dates de terrain"),
	alias(`sample size`, "taille de l’échantillon"),
	alias(`voting intentions`, "intentions de vote"),
	alias(`latest|most recent`, "dernier"),
	alias(`public services?`, "service public"),
	alias(`social housing`, "logement social"),
	alias("imports", "importations"),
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
	alias(`in`, "en"),
	alias(`and`, "et"),
	alias(`of`, "de"),
}

var englishWhitespace = regexp.MustCompile("[\\s\\p{Zs}]+")

var documentaryLiteral = regexp.MustCompile(`«[^»]+»|"[^"\n]+"|https?://[^\s]+|[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)+`)

var englishMonthDate = regexp.MustCompile(`(?i)\b(january|february|march|april|may|june|july|august|september|october|november|december) ([0-9]{1,2})(?:st|nd|rd|th)?,? ([0-9]{4})\b`)
var englishDayMonth = regexp.MustCompile(`(?i)\b([0-9]{1,2})(?:st|nd|rd|th)? (january|february|march|april|may|june|july|august|september|october|november|december) ([0-9]{4})\b`)
var englishMonths = map[string]string{
	"january": "janvier", "february": "février", "march": "mars", "april": "avril",
	"may": "mai", "june": "juin", "july": "juillet", "august": "août",
	"september": "septembre", "october": "octobre", "november": "novembre", "december": "décembre",
}

var englishQuestionStart = regexp.MustCompile(`(?i)^\s*(?:what (?:is|are|was|were|does|do|changed|retirement age)|who (?:is|are|will)|when (?:is|are|will)|how (?:many|much|did|does)|compare (?:the )?documents)\b`)

func isEnglishQuestion(question string) bool {
	if englishQuestionStart.MatchString(question) {
		return true
	}
	for _, segment := range documentaryLiteral.Split(question, -1) {
		segment = strings.Join(strings.Fields(segment), " ")
		for _, phrase := range englishTopicPhrases {
			if phrase.pattern.MatchString(segment) {
				return true
			}
		}
	}
	return false
}

func replaceEnglishPhrases(text string) string {
	text = englishWhitespace.ReplaceAllString(text, " ")
	for _, phrase := range englishTopicPhrases {
		text = phrase.pattern.ReplaceAllString(text, phrase.text)
	}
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
	case "precision_non_etablie":
		guidance = "The record documents the proposal but does not establish the requested detail."
	case "seuil_non_precise":
		guidance = "The proposal concerns small parcels. The candidate gives no value threshold."
	case "competence_non_precisee":
		guidance = "The proposal distinguishes where the council would allow development from the mayor’s role in issuing permits. It does not say who would have the final say."
	case "autres_positions":
		guidance = "This answer summarises the additional positions. Open the comparison for the conditions and passages behind each proposal."
	case "version_depassee":
		guidance = "Some passages cite earlier versions. Check both the cited version and the current record before describing a position today."
	case "passages_pertinents", "passages_sur_le_sujet":
		guidance = "These records contain passages close to your question. Check the original wording and its scope before drawing a conclusion."
	case "valeurs_documentaires_incompatibles", "passages_contradictoires":
		guidance = "The cited passages disagree on the same documented point. Check both sources and their scope before citing either account."
	}
	return &englishAnswerPresentation{Language: "en", Title: englishAnswerTitles[intent], Guidance: guidance}
}
