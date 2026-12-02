package main

import "regexp"

const programmeGapReviewedOn = "2026-12-01"

var programmeGapYear = regexp.MustCompile(`\b(?:19|20)[0-9]{2}\b`)

func asksRNPetitionThreshold(topic string) bool {
	if !answerHas(topic, "rassemblement national", "rn") || !answerHas(topic, "petition", "formulaire") ||
		answerHas(topic, "projet de loi", "proposition de loi") {
		return false
	}
	signatures := answerHas(topic, "signature", "signatures", "signataires")
	if signatures && answerHas(topic, "ric", "referendum d initiative citoyenne") {
		return answerHas(topic, "seuil", "declencher", "declenchement", "exige", "exiges", "necessaire", "necessaires", "requis", "minimum")
	}
	return answerHas(topic, "seuil") && answerHas(topic, "initiative citoyenne", "initiative des citoyens") &&
		answerHas(topic, "referendum") && !answerHas(topic, "participation", "resultat", "suffrages", "quorum")
}

// These checks concern a specific document as reviewed on the stated date.
// They do not describe the rest of a candidate's programme or older versions.
func (c *snapshot) answerReviewedProgrammeGap(result *documentaryAnswer, topic string, people []candidate) {
	for _, year := range programmeGapYear.FindAllString(topic, -1) {
		if year != "2026" {
			return
		}
	}
	if len(people) == 0 && asksRNPetitionThreshold(topic) {
		if n, ok := c.byID["rn-soutenir-referendum-initiative-citoyenne"]; ok {
			m := c.Measures[n]
			if answerHas(normalize(m.Description), "ne precise ni le nombre de signatures") {
				c.citeProgrammeGap(result, "rn-campagne-petition-ric", "Pétition « Pour le RIC »", "Nombre de signatures non précisé",
					"Le formulaire « Pour le RIC », consulté le 1er décembre 2026, n’indique aucun nombre de signatures pour déclencher un référendum.")
			}
		}
		return
	}
	if len(people) != 1 || people[0].ID != "philippe" {
		return
	}
	switch {
	case answerHas(topic, "volet energie", "programme energie") &&
		answerHas(topic, "parc eolien", "parcs eoliens") && answerHas(topic, "combien", "nombre"):
		c.citeProgrammeGap(result, "philippe-programme-5", "Volet énergie, question sur les énergies renouvelables", "Nombre de parcs éoliens non précisé",
			"Le volet énergie consulté le 1er décembre 2026 prévoit de développer les renouvelables. Il n’indique aucun nombre de parcs éoliens.")
	case answerHas(topic, "volet sante", "programme sante") &&
		answerHas(topic, "fin de vie", "aide a mourir") && answerHas(topic, "article", "articles"):
		c.citeProgrammeGap(result, "philippe-sante-2026", "Volet santé, propositions et questions-réponses", "Aucun article précisé",
			"Le volet santé consulté le 1er décembre 2026 ne mentionne aucun article à réécrire concernant l’aide à mourir.")
	}
}

func (c *snapshot) citeProgrammeGap(result *documentaryAnswer, sourceID, passage, value, explanation string) {
	s, ok := c.bySource[sourceID]
	if !ok || s.Checked > programmeGapReviewedOn || explanation == "" {
		return
	}
	if url := answerDocumentURL(s.URL); url != "" {
		result.Coverage.URL = url
		result.Coverage.Scope = passage
		result.Links = []answerLink{{passage, url}}
		result.describe("sans-resultat", "precision_absente_du_document", explanation)
		result.citeAbsence("document", value, url)
	}
}
