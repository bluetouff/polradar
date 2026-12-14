package main

import (
	"encoding/json"
	"regexp"
	"slices"
	"strings"
)

type europeanLawSource struct {
	id    string
	terms []string
}

var europeanLawSources = []europeanLawSource{
	{"eurlex-dsa", []string{"dsa", "reglement europeen sur les services numeriques", "reglement sur les services numeriques"}},
	{"eurlex-rgpd", []string{"rgpd", "reglement general sur la protection des donnees"}},
	{"eurlex-dma", []string{"dma", "reglement sur les marches numeriques"}},
}

var lawArticleQuestion = regexp.MustCompile(`\b(?:article|articles|art) ([0-9]+)(?:er)?\b`)
var lawArticleList = regexp.MustCompile(`\b(?:article|articles|art) [0-9]+(?:er)? (?:et|ou|a) [0-9]+(?:er)?\b`)
var lawParagraphQuestion = regexp.MustCompile(`\b(?:paragraphe ([1-9][0-9]?)|([1-9][0-9]?)(?:er|e|eme) paragraphe|(?:premier|deuxieme|troisieme|quatrieme) paragraphe)\b`)
var lawArticleNumber = regexp.MustCompile(`^[1-9][0-9]{0,2}$`)
var lawQuestionFraming = wordSet("article articles art paragraphe premier deuxieme troisieme quatrieme dsa rgpd dma reglement europeen general protection services numeriques marches droit droits disposition loi intitule nom obligation oblige impose interdit autorise prevu prevoit applicable contient type cadre donnees personnelles caractere personne terme")

type lawReference struct {
	SourceID, Label, URL string
	Fact                 *lawFact
}
type lawFact struct{ Kind, Label, Value, Unit, Basis, Condition string }

type lawRule struct {
	Title, Body string
	Refs        []lawReference
}

type lawSection struct{ article, paragraph string }

func (ref lawReference) requestedFact(topic string) (answerFact, bool) {
	if ref.Fact == nil || asksLawReference(topic) {
		return answerFact{}, false
	}
	fact := ref.Fact
	requestsOption := fact.Kind == "option" && answerHas(topic, "option", "options")
	requestsDeadline := fact.Kind == "delai" && answerHas(topic, "delai", "combien de temps", "combien d heures")
	requestsTitle := fact.Kind == "intitule" && answerHas(topic, "comment s appelle", "quel est le nom", "quel est l intitule", "quel intitule", "quel nom")
	if !requestsOption && !requestsDeadline && !requestsTitle {
		return answerFact{}, false
	}
	return ref.structuredFact()
}

func asksEuropeanLaw(text string) bool {
	return slices.ContainsFunc(europeanLawSources, func(source europeanLawSource) bool { return answerHas(text, source.terms...) }) &&
		answerHas(text, "article", "articles", "art", "paragraphe", "droit", "regle", "regles", "obligation", "oblige", "impose", "interdit") &&
		!answerHas(text, "candidats", "candidatures", "proposition", "propositions", "propose", "proposent", "programme", "programmes", "scrutin", "scrutins", "a vote", "ont vote", "quels votes", "reforme du dsa")
}

func citedLawSections(label string) []lawSection {
	_, tail, ok := strings.Cut(label, "art. ")
	if !ok {
		return nil
	}
	words := strings.Fields(tail)
	var sections []lawSection
	for i := 0; i < len(words) && lawArticleNumber.MatchString(words[i]); i++ {
		article := words[i]
		if i+2 < len(words) && words[i+1] == "§" && lawArticleNumber.MatchString(words[i+2]) {
			for i += 2; i < len(words) && lawArticleNumber.MatchString(words[i]); i += 2 {
				sections = append(sections, lawSection{article, words[i]})
				if i+1 == len(words) || words[i+1] != "et" {
					break
				}
			}
			break
		}
		sections = append(sections, lawSection{article, ""})
		if i+1 == len(words) || words[i+1] != "et" {
			break
		}
		i++
	}
	return sections
}

func (c *snapshot) answerEuropeanLaw(result *documentaryAnswer, question, topic string) error {
	var instruments []string
	for _, source := range europeanLawSources {
		if answerHas(topic, source.terms...) {
			instruments = append(instruments, source.id)
		}
	}
	articles := lawArticleQuestion.FindAllStringSubmatch(topic, -1)
	paragraphs := lawParagraphQuestion.FindAllStringSubmatch(topic, -1)
	if len(instruments) != 1 || len(articles) > 1 || len(paragraphs) > 1 || lawArticleList.MatchString(topic) {
		result.describe("ambigu", "reference_a_preciser", "Indiquez le règlement et l’article à consulter.")
		return nil
	}
	if answerHas(topic, "applicable le", "en vigueur le", "en vigueur au", "a la date du") {
		result.describe("hors-perimetre", "edition_juridique_non_documentee", "Le dossier décrit la règle vérifiée à la date indiquée sur sa page.")
		return nil
	}
	article, paragraph := "", ""
	if len(articles) == 1 {
		article = articles[0][1]
	}
	if len(paragraphs) == 1 {
		match := paragraphs[0]
		paragraph = match[1] + match[2]
		if paragraph == "" {
			paragraph = map[string]string{"premier": "1", "deuxieme": "2", "troisieme": "3", "quatrieme": "4"}[strings.Fields(match[0])[0]]
		}
	}
	if c.contract.major("droit") != dataMajor {
		result.describe("hors-perimetre", "droit_non_documente", "Cette édition ne contient pas les dossiers de droit en vigueur.")
		return nil
	}
	rows, err := c.answerRecords("droit")
	if err != nil {
		return err
	}
	subject := lawArticleQuestion.ReplaceAllString(withoutAnswerDates(question, topic), " ")
	subject = lawParagraphQuestion.ReplaceAllString(subject, " ")
	terms := slices.DeleteFunc(answerTerms(subject), func(word string) bool { return lawQuestionFraming[word] || lawArticleNumber.MatchString(word) })
	type candidateRule struct {
		row      record
		rule     lawRule
		ref      lawReference
		sections []lawSection
	}
	var matches []candidateRule
	best := 0
	for _, row := range rows {
		raw, hasRules := row["rules"]
		if !hasRules && row.str("id") == "retraite-regime-general" {
			// The historical pension dossier contains cohorts, but no list of rules.
			continue
		}
		var rules []lawRule
		if json.Unmarshal(raw, &rules) != nil || len(rules) == 0 {
			return invalidCorpus
		}
		for _, rule := range rules {
			keys := indexedTerms(rule.Title + " " + rule.Body + " " + row.str("id"))
			score := 0
			for _, term := range terms {
				if keys[term] {
					score++
				}
			}
			if (article == "" && score < 2) || (article != "" && len(terms) > 0 && score == 0) || score < best {
				continue
			}
			for _, ref := range rule.Refs {
				if ref.SourceID != instruments[0] {
					continue
				}
				sections := slices.DeleteFunc(citedLawSections(ref.Label), func(s lawSection) bool {
					return article != "" && article != s.article || paragraph != "" && paragraph != s.paragraph
				})
				if len(sections) == 0 {
					continue
				}
				if score > best {
					best, matches = score, nil
				}
				matches = append(matches, candidateRule{row, rule, ref, sections})
			}
		}
	}
	if len(matches) == 0 {
		result.describe("hors-perimetre", "article_non_documente", "Le corpus ne relie pas cette question à un passage précis du règlement demandé.")
		return nil
	}
	if len(matches) > 1 {
		result.describe("ambigu", "reference_a_preciser", "Plusieurs passages correspondent. Précisez l’article ou le sujet exact.")
		return nil
	}
	match := matches[0]
	path := answerPageURL(match.row.str("page"))
	if path == "" {
		return invalidCorpus
	}
	match.rule.Refs = []lawReference{match.ref}
	item := c.lawRuleEvidence(match.row.str("id"), match.row, match.rule, func(ref lawReference) (answerFact, bool) {
		return ref.requestedFact(topic)
	}, false)
	if len(item.Sources) != 1 {
		return invalidCorpus
	}
	// One article may cover several paragraphs. Preserve the full locator.
	if len(item.Facts) == 0 && len(match.sections) > 1 && asksLawReference(topic) && article == "" && paragraph == "" {
		item.Facts = append(item.Facts, answerFact{Label: "Référence citée", Value: match.ref.Label, SourceID: match.ref.SourceID, URLSource: item.Sources[0].URL})
	}
	if len(item.Facts) == 0 && len(match.sections) == 1 {
		loc := match.sections[0]
		source := item.Sources[0]
		item.Facts = append(item.Facts, answerFact{Label: "Article cité", Value: "Article " + loc.article, SourceID: source.ID, URLSource: source.URL})
		if loc.paragraph != "" {
			item.Facts = append(item.Facts, answerFact{Label: "Paragraphe cité", Value: "Paragraphe " + loc.paragraph, SourceID: source.ID, URLSource: source.URL})
		}
	}
	result.Coverage.URL = path
	result.Links = []answerLink{{"Lire le dossier de droit en vigueur", path}}
	result.Results = append(result.Results, item)
	result.finish(1, "Le passage indique la règle documentée et sa référence dans le règlement.")
	return nil
}
