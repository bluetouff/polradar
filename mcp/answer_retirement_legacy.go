package main

import (
	"encoding/json"
	"regexp"
	"slices"
	"strings"
)

var legacyRetirementDeparture = regexp.MustCompile(`\b(?:depart(?: a la retraite)?|partir|partirai|prise d effet(?: de la pension)?|retraite) (?:prevu |envisage )?en (20[0-9]{2})\b`)

func outsideFrenchScope(text string) bool {
	return answerHas(text, "belgique", "suisse", "luxembourg", "allemagne", "canada", "quebec", "royaume uni", "espagne", "italie", "portugal", "a l etranger", "hors de france")
}

func (c *snapshot) answerLegacyRetirementLaw(question, text string) (documentaryAnswer, bool, error) {
	result := economicScenarioAnswer("retraites")
	result.Intent = "juridique"
	if outsideFrenchScope(text) {
		result.describe("ambigu", "contexte_juridique_a_preciser", "Le tableau couvre le cas général du régime général français. Précisez le régime applicable.")
		return result, true, nil
	}
	if answerHas(text, "projet", "programme", "propose", "proposent", "mesure 108") {
		return documentaryAnswer{}, false, nil
	}
	rows, err := c.answerRecords("droit")
	if err != nil {
		return result, true, err
	}
	for _, row := range rows {
		if row.str("id") != "retraite-regime-general" {
			continue
		}
		law, ok := legacyRetirementData(row)
		if !ok {
			break
		}
		birthText := legacyRetirementDeparture.ReplaceAllString(text, " ")
		births := scenarioBirths(birthText)
		departure := legacyRetirementDeparture.FindAllStringSubmatch(text, -1)
		if len(births) != 1 || len(slices.Compact(scenarioYear.FindAllString(birthText, -1))) != 1 ||
			!validAnswerDates(question) || len(departure) > 1 ||
			len(departure) == 0 && answerHas(text, "depart en", "partir en", "partir le", "depart le", "pension prenant effet", "avant la reforme") {
			result.describe("ambigu", "cohorte_a_preciser", "Indiquez le mois ou l’année de naissance et, si nécessaire, la date de prise d’effet de la pension.")
			return result, true, nil
		}
		if len(departure) == 1 && departure[0][1]+"-01-01" < law.EffectiveFrom {
			if departure[0][1]+"-12-31" < law.EffectiveFrom {
				result.describe("hors-perimetre", "depart_anterieur_a_la_grille", "La date demandée précède la prise d’effet de la grille publiée.")
			} else {
				result.describe("ambigu", "date_effet_a_preciser", "L’année demandée recouvre plusieurs régimes. Précisez la date de prise d’effet de la pension.")
			}
			return result, true, nil
		}
		err := law.answer(&result, economicScenarioArgs{Scenario: "retraites", births: births})
		return result, true, err
	}
	// An edition without a usable cohort table can still serve its legal dossier.
	err = c.answerLaw(&result, text)
	return result, true, err
}

// The original legal export identifies its cohorts by ID and display label.
// Adapt only the known complete table; gaps must not inherit a preceding rule.
func legacyRetirementData(row record) (retirementScenarioData, bool) {
	var law retirementScenarioData
	law.ReviewedOn, law.EffectiveFrom = row.str("checked"), row.str("effectiveFrom")
	page := answerPageURL(row.str("page"))
	if page == "" || json.Unmarshal(row["automaticAgeMonths"], &law.AutomaticAgeMonths) != nil ||
		json.Unmarshal(row["cohorts"], &law.Cohorts) != nil || json.Unmarshal(row["sources"], &law.LegalSources) != nil ||
		!dayOK(law.ReviewedOn) || !dayOK(law.EffectiveFrom) || len(law.LegalSources) < 2 ||
		!answerHas(normalize(law.LegalSources[0].Label), "l 161 17 2") || !answerHas(normalize(law.LegalSources[0].Label), "l 161 17 3") ||
		!answerHas(normalize(law.LegalSources[1].Label), "l 351 8") {
		return retirementScenarioData{}, false
	}
	legacyCohorts := [...]struct{ id, label, birthFrom string }{
		{"1961-septembre", "sept a dec 1961", "1961-09"},
		{"1962", "1962", "1962-01"},
		{"1963-mars-1965", "janv 1963 a mars 1965", "1963-01"},
		{"1965-avril", "avril a dec 1965", "1965-04"},
		{"1966", "1966", "1966-01"},
		{"1967", "1967", "1967-01"},
		{"1968", "1968", "1968-01"},
		{"1969-et-apres", "1969 et apres", "1969-01"},
	}
	if len(law.Cohorts) != len(legacyCohorts) {
		return retirementScenarioData{}, false
	}
	for i, known := range legacyCohorts {
		cohort := &law.Cohorts[i]
		if cohort.ID != known.id || normalize(cohort.Label) != known.label || cohort.BirthFrom != "" && cohort.BirthFrom != known.birthFrom {
			return retirementScenarioData{}, false
		}
		cohort.BirthFrom, cohort.URL = known.birthFrom, page
		if i < len(legacyCohorts)-1 {
			cohort.URL = strings.TrimSuffix(page, "/") + "/" + known.id + "/"
		}
	}
	return law, true
}
