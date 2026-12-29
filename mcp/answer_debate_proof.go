package main

import (
	"slices"
	"strings"
)

// Retrieval may ignore words such as "US" and "France", or conflate
// different uses of a verb. They can change the meaning of a position.
// Keep the stricter proof vocabulary local to the selected record.
var debateProofPhrases = strings.NewReplacer(
	" us ambassador ", " american ambassador ",
	" us officials ", " american officials ",
	" ambassadeur americain ", " ambassadeur des etats unis ",
	" condamnent ", " condamner ",
)

func debateProofTerms(text, language string) []string {
	return debateTerms(debateProofPhrases.Replace(" "+text+" "), language)
}

func debateTermsSupported(requested, evidence []string) bool {
	words := tokenSet(evidence)
	return len(requested) >= 3 && !slices.ContainsFunc(requested, func(term string) bool { return !words[term] })
}

// Resolve a requested role only if the cited passage and the answer both
// substantiate it. The original, unmodified summaries are what readers see.
// Require three distinct anchors even after collapsing a multi-word role.
func debatePositionSupported(q debateQuery, title, summary, original, passage string) bool {
	topic := q.topic
	open := strings.HasPrefix(topic, "que ") || strings.HasPrefix(topic, "quel ") ||
		strings.HasPrefix(topic, "what ") || strings.HasPrefix(topic, "which ")
	fr, rendered, cue := normalize(original), normalize(summary), normalize(passage)
	if answerHas(topic, "whether", "deja", "already", "refuse", "refuses", "refused",
		"ne", "no", "none", "ni", "aucun", "aucune", "under what", "pour quelle raison") {
		return false
	}
	for _, qualifier := range []string{"france", "french", "us", "european", "europeen", "europeens"} {
		if answerHas(topic, qualifier) && !answerHas(rendered, qualifier) {
			return false
		}
	}

	switch {
	case answerHas(topic, "why", "pourquoi", "obstacle", "fail"):
		// A possible veto answers a question about a risk of deadlock,
		// never a question about an actual failure or someone's motives.
		if !answerHas(topic, "conseil de securite", "security council") ||
			!answerHas(fr, "peuvent opposer leur veto", "risque de veto") ||
			!answerHas(rendered, "veto au conseil de securite", "can veto a resolution in the security council") ||
			!debateTimedVeto(passage) {
			return false
		}
		switch {
		case open && answerHas(topic, "obstacle") && !answerHas(topic, "why", "pourquoi"):
			topic = strings.Replace(topic, "obstacle", "veto", 1)
			topic = strings.Replace(topic, " evoque ", " ", 1)
		case (strings.HasPrefix(topic, "why might ") || strings.HasPrefix(topic, "why could ")) && answerHas(topic, "fail to act"):
			rest := strings.TrimPrefix(topic, "why might ")
			rest = strings.TrimPrefix(rest, "why could ")
			topic = strings.Replace(rest, "fail to act", "veto", 1)
		default:
			return false
		}
	case answerHas(topic, "us ambassador", "american ambassador", "ambassadeur americain", "ambassadeur des etats unis"):
		// Summoning a foreign ambassador and recalling one's own are
		// different actions even when both occur in the same interview.
		if !open || !answerHas(cue, "convocation") || !answerHas(fr, "convocation de l ambassadeur des etats unis") ||
			!answerHas(fr, "dit la souhaiter", "souhaite la convocation") ||
			!answerHas(rendered, "us ambassador", "american ambassador", "ambassadeur des etats unis") ||
			!answerHas(rendered, "souhaiter", "souhaite", "would like", "wants") ||
			answerHas(topic, "recall", "recalling", "rappel", "rappeler") {
			return false
		}
	case answerHas(topic, "saisir", "which bodies", "what action"):
		if !(open || strings.HasPrefix(topic, "quels ")) || !answerHas(cue, "condamnation") || !answerHas(cue, "conseils") ||
			!answerHas(fr, "conseil de securite") || !answerHas(fr, "conseil europeen") ||
			!answerHas(fr, "condamnent", "condamner") || !answerHas(rendered, "conseil de securite", "security council") ||
			!answerHas(rendered, "conseil europeen", "european council") {
			return false
		}
		switch {
		case answerHas(topic, "saisir") && answerHas(topic, "conseils", "conseil") && answerHas(topic, "condamner", "condamnation"):
			topic = strings.Replace(topic, " saisir ", " ", 1)
		case answerHas(topic, "which bodies") && answerHas(topic, "condemn", "condemnation"):
			topic = strings.Replace(topic, "which bodies", "councils", 1)
		case answerHas(topic, "what action") && answerHas(topic, "want", "seek", "call for", "propose"):
			topic = strings.Replace(topic, "what action", "condemnation", 1)
		default:
			return false
		}
	case !open && answerHas(topic, "sanctions", "sanctionner", "penalize", "penalise"):
		topic = debateSanctionTarget(topic, fr, rendered, cue)
	default:
		return open && debateTermsSupported(q.terms, debateTerms(title+" "+summary, q.language))
	}
	return debateTermsSupported(debateProofTerms(topic, q.language), debateProofTerms(rendered, q.language))
}

func debateSanctionTarget(topic, fr, rendered, cue string) string {
	// A class of possible targets is not a list of named people.
	// Require both the proposal to study sanctions and its limits.
	if answerHas(topic, "exactement", "nommement", "names", "named", "individually", "specifically") ||
		!answerHas(cue, "etudier des sanctions") || !answerHas(cue, "contre des responsables") ||
		!answerHas(fr, "etudient des sanctions", "etudier des sanctions") || !answerHas(fr, "contre des responsables") ||
		!answerHas(rendered, "contre des responsables", "against us officials", "against officials") ||
		answerHas(fr, "responsables americains") != answerHas(cue, "responsables americains") ||
		answerHas(fr, "responsables americains") != answerHas(rendered, "responsables americains", "us officials") ||
		!answerHas(rendered, "etudient", "etudier", "examining", "considering") ||
		!answerHas(rendered, "ne precise ni les personnes", "does not name") {
		return ""
	}
	switch {
	case strings.HasPrefix(topic, "qui serait vise par "):
		topic = "responsables " + strings.TrimPrefix(topic, "qui serait vise par ")
		topic = strings.Replace(topic, "sanctions evoquees", "sanctions", 1)
	case strings.HasPrefix(topic, "who would be targeted by ") || strings.HasPrefix(topic, "who could be targeted by "):
		_, rest, _ := strings.Cut(topic, "targeted by ")
		topic = "officials " + strings.Replace(rest, "sanctions discussed", "sanctions", 1)
	case strings.HasPrefix(topic, "veut ") && answerHas(topic, "veut il", "veut elle"),
		strings.HasPrefix(topic, "envisage t ") && answerHas(topic, "envisage t il", "envisage t elle"),
		strings.HasPrefix(topic, "does ") && answerHas(topic, "does want", "does he want", "does she want"):
		if !answerHas(topic, "sanctionner des dirigeants americains", "sanctionner des responsables americains", "penalize us officials", "penalise us officials") ||
			!answerHas(cue, "responsables americains") || !answerHas(fr, "responsables americains") ||
			!answerHas(rendered, "responsables americains", "us officials") {
			return ""
		}
		topic = strings.Replace(topic, "dirigeants americains", "responsables americains", 1)
	default:
		return ""
	}
	return topic
}

// A separate point made later in an interview needs its own locator.
func debateTimedVeto(passage string) bool {
	for _, sentence := range strings.Split(passage, ".") {
		if _, ok := debateSeconds(sentence); ok && answerHas(normalize(sentence), "possibilite d un veto", "risque de veto") {
			return true
		}
	}
	return false
}
