package main

import (
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

const electionMediaRecommendation = "arcom-recommandation-audiovisuel-2027"

var electionMediaYear = regexp.MustCompile(`\ben (20[0-9]{2})\b`)

func asksElectionMediaRules(text string) bool {
	return answerHas(text, "temps de parole", "temps d antenne") && answerHas(text, "arcom", "presidentielle", "2027") &&
		answerHas(text, "equite", "egalite", "principe", "regle", "regles", "periode", "periodes") &&
		!answerHas(text, "sondage", "sondages", "programme", "proposition", "propositions", "proposent", "a droit", "a parle")
}

func (c *snapshot) answerElectionMediaRules(result *documentaryAnswer, question string) error {
	const path = "/breves/arcom-calendrier-temps-de-parole/"
	result.Title = "Règles de temps de parole et d’antenne"
	result.Coverage.Scope = "Périodes du calendrier de pluralisme publiées dans cette édition"
	result.Coverage.URL = site + path
	result.Links = []answerLink{{"Consulter le calendrier de l’Arcom", site + path}}
	if c.contract.major("agenda") != dataMajor {
		result.describe("hors-perimetre", "calendrier_audiovisuel_non_documente", "Le calendrier de pluralisme est absent de cette édition.")
		return nil
	}
	var agenda struct {
		ElectionMediaRules []struct {
			ID, Kind, DateKind, Date, Title, Description string
			Sources                                      []string
		}
	}
	if err := readData(filepath.Join(c.root, "api", collections["agenda"].file), 2<<20, &agenda); err != nil {
		return err
	}
	if len(agenda.ElectionMediaRules) == 0 {
		result.describe("hors-perimetre", "calendrier_audiovisuel_non_documente", "Les périodes de pluralisme sont absentes de cet export.")
		return nil
	}
	dates := answerDates(question)
	if !validAnswerDates(question) || len(dates) > 1 {
		result.describe("ambigu", "periode_a_preciser", "Indiquez une seule date de début de période.")
		return nil
	}
	text := normalize(question)
	if answerHas(text, "se termine", "prend fin", "date de fin", "jusqu a quand", "fin de la periode") {
		result.describe("partiel", "fin_de_periode_a_consulter", "Cet export identifie les dates de début. La recommandation de l’Arcom détaille la fin de chaque période.")
		return nil
	}
	years := append(electionYear.FindAllStringSubmatch(text, -1), electionMediaYear.FindAllStringSubmatch(text, -1)...)
	equity, equality := answerHas(text, "equite"), answerHas(text, "egalite")
	principle := answerHas(text, "principe", "regle", "regles") && !answerHas(text, "date", "quand", "quel jour")
	currentYear := !slices.ContainsFunc(years, func(year []string) bool { return year[1] != "2027" })
	phase := ""
	switch {
	case answerHas(text, "second tour", "deuxieme tour", "2e tour"):
		result.describe("hors-perimetre", "periode_audiovisuelle_non_documentee", "Ce calendrier détaille les échéances menant au premier tour de 2027.")
		return nil
	case answerHas(text, "pendant la campagne officielle", "durant la campagne officielle"):
		if principle && currentYear && len(dates) == 0 {
			item := newAnswerItem(electionMediaRecommendation, "Temps de parole et d’antenne pendant la campagne officielle", result.Coverage.URL)
			item.addSource(c.answerCitation(reference{SourceID: electionMediaRecommendation, Locator: "Section 1.4, 3°"}))
			if len(item.Sources) == 1 {
				item.Facts = append(item.Facts, answerFact{Label: "Principe", Value: "Égalité", SourceID: electionMediaRecommendation})
				result.Results = append(result.Results, item)
			}
			result.finish(len(result.Results), "L’égalité s’apprécie dans des conditions de programmation comparables.")
			return nil
		}
		phase = "arcom-egalite-avril-2027"
	case equity && !equality && answerHas(text, "temps d antenne", "deuxieme periode", "seconde periode"):
		phase = "arcom-equite-antenne-mars-2027"
	case equity && !equality && answerHas(text, "premiere periode", "debut", "debute", "commence", "premier jour"):
		phase = "arcom-equite-janvier-2027"
	case equality && !equity:
		phase = "arcom-egalite-avril-2027"
	}
	for _, event := range agenda.ElectionMediaRules {
		if !slices.Contains(event.Sources, "arcom-presidentielle-2027-regles") || event.Kind != "announced" ||
			event.DateKind != "evenement" || !dayOK(event.Date) || event.Title == "" || event.Description == "" ||
			phase != "" && event.ID != phase || len(dates) == 1 && dates[0] != event.Date ||
			slices.ContainsFunc(years, func(year []string) bool { return !strings.HasPrefix(event.Date, year[1]+"-") }) {
			continue
		}
		item := newAnswerItem(event.ID, event.Title, result.Coverage.URL)
		item.Date, item.Kind, item.Status = event.Date, "evenement", "annonce"
		item.Summary = answerText(event.Description, 720)
		item.addSource(c.answerCitation(reference{SourceID: electionMediaRecommendation, Locator: "Sections 1.1 et 1.4 · " + event.Title}))
		if len(item.Sources) == 0 {
			item.addSource(c.answerCitation(reference{SourceID: "arcom-presidentielle-2027-regles", Locator: "Calendrier électoral · " + event.Title}))
		}
		if len(item.Sources) != 1 {
			continue
		}
		if principle {
			for _, value := range []struct{ label, term string }{{"Équité", "equitablement"}, {"Égalité", "durees egales"}} {
				if answerHas(normalize(event.Title), normalize(value.label)) || answerHas(normalize(event.Description), value.term) {
					item.Facts = append(item.Facts, answerFact{Label: "Principe", Value: value.label, SourceID: item.Sources[0].ID})
				}
			}
		} else {
			item.Facts = append(item.Facts, answerFact{Label: "Début de la période", Value: event.Date, SourceID: item.Sources[0].ID})
		}
		result.Results = append(result.Results, item)
		if len(result.Results) == answerLimit {
			break
		}
	}
	if phase == "arcom-egalite-avril-2027" && len(result.Results) == 0 && len(dates) == 0 && currentYear {
		result.describe("partiel", "date_egalite_a_confirmer", "L’égalité s’applique pendant la campagne officielle. Cette édition ne confirme pas sa date de début.")
		return nil
	}
	result.finish(len(result.Results), "La recommandation précise les médias et les candidatures visés pour chaque période.")
	return nil
}
