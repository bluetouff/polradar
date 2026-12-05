package main

import (
	"net/url"
	"slices"
	"strings"
)

var lawPublicationFraming = wordSet("acte correspondant decret ete journal jour loi n no numero officiel ordonnance " +
	"parait paru parue parution publication publiait publie publiee republie republique relative relatif")

func asksLawPublication(text string) bool {
	return answerHas(text, "loi", "decret", "ordonnance") &&
		answerHas(text, "publication", "parution", "publie", "publiee", "paru", "parue") &&
		answerHas(text, "quel jour", "quand", "date", "publication", "parution")
}

type legalPublicationRelation struct {
	Origin, Target struct{ ID string }
	Date           struct{ Type, Value string }
	Sources        []answerSource
}

func lawSourceDate(source answerSource, allowOldLocator bool) string {
	if source.Publication != "" {
		if dayOK(source.Publication) {
			return source.Publication
		}
		return ""
	}
	if !allowOldLocator {
		return ""
	}
	// Older editions carry the publication date in the official citation.
	head, _, _ := strings.Cut(source.Passage, " · ")
	text, ok := strings.CutPrefix(normalize(head), "journal officiel du ")
	if !ok || answerLongDate.FindString(text) != text {
		return ""
	}
	if dates := answerDates(text); len(dates) == 1 {
		return dates[0]
	}
	return ""
}

func (c *snapshot) answerLawPublication(result *documentaryAnswer, question, topic string) error {
	terms := slices.DeleteFunc(answerTerms(withoutAnswerDates(question, topic)),
		func(word string) bool { return lawPublicationFraming[word] })
	dates := answerDates(question)
	if len(terms) == 0 || len(dates) > 1 {
		result.describe("ambigu", "texte_a_preciser", "Indiquez le titre ou le numéro du texte.")
		return nil
	}
	const missing = "Aucune date de publication au Journal officiel n’est documentée pour le texte demandé."
	if c.contract.major("relations") != dataMajor {
		result.describe("hors-perimetre", "publication_jorf_non_documentee", missing)
		return nil
	}
	graph, err := c.proofGraph(collections["relations"].file)
	if err != nil {
		return err
	}
	var match answerItem
	input, err := openJSONInput(graph.path, relationsLimit)
	if err != nil {
		return err
	}
	defer input.Close()
	for _, i := range graph.lawPublications {
		var relation legalPublicationRelation
		if graph.relations[i].read(input, &relation) != nil {
			return invalidCorpus
		}
		termsInRelation := indexedTerms(relation.Origin.ID + " " + relation.Target.ID)
		if slices.ContainsFunc(terms, func(word string) bool { return !termsInRelation[word] }) {
			continue
		}
		for _, source := range relation.Sources {
			u, err := url.Parse(source.URL)
			if source.ID != relation.Target.ID || err != nil || u.Scheme != "https" || u.User != nil ||
				u.Host != "www.legifrance.gouv.fr" || !strings.HasPrefix(u.Path, "/jorf/") && !strings.HasPrefix(u.Path, "/eli/") {
				continue
			}
			promulgation := relation.Date.Type == "promulgation" && dayOK(relation.Date.Value)
			date := lawSourceDate(source, promulgation)
			if date == "" || promulgation && date < relation.Date.Value ||
				len(dates) == 1 && dates[0] != date && (!promulgation || dates[0] != relation.Date.Value) {
				continue
			}
			if match.ID != "" && (match.ID != relation.Target.ID || match.Date != date) {
				result.describe("ambigu", "texte_a_preciser", "Plusieurs références correspondent. Indiquez le numéro du texte.")
				return nil
			}
			if match.ID == "" {
				match = newAnswerItem(relation.Target.ID, "Publication au Journal officiel", u.String())
				match.Date, match.Kind, match.Status = date, "publication", "droit-en-vigueur"
				match.Facts = append(match.Facts, answerFact{
					Label: "Date de publication au Journal officiel", Value: date, SourceID: source.ID,
				})
				result.Coverage.URL = u.String()
				result.Links = []answerLink{{"Lire le texte publié au Journal officiel", u.String()}}
			}
			source.Document = "Journal officiel"
			source.Publication = date
			match.addSource(source)
		}
	}
	if match.ID == "" {
		result.describe("hors-perimetre", "publication_jorf_non_documentee", missing)
		return nil
	}
	result.Results = append(result.Results, match)
	result.finish(1, "La date correspond à la publication au Journal officiel.")
	return nil
}
