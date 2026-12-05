package main

import "strings"

func (ref lawReference) structuredFact() (answerFact, bool) {
	fact := ref.Fact
	if fact == nil || fact.Label == "" || fact.Value == "" || fact.Basis == "" {
		return answerFact{}, false
	}
	switch fact.Kind {
	case "date-effet":
		if !dayOK(fact.Value) || fact.Unit != "" {
			return answerFact{}, false
		}
	case "modalite", "nature-regle", "intitule":
		if fact.Unit != "" {
			return answerFact{}, false
		}
	case "option", "delai":
	default:
		return answerFact{}, false
	}
	return answerFact{Label: fact.Label, Value: fact.Value, Unit: fact.Unit, Basis: fact.Basis, Condition: fact.Condition, SourceID: ref.SourceID}, true
}

func (c *snapshot) lawRuleEvidence(id string, row record, rule lawRule, selectFact func(lawReference) (answerFact, bool), excerpt bool) answerItem {
	item := newAnswerItem(id, rule.Title, answerPageURL(row.str("page")))
	item.Status, item.Summary = "droit-en-vigueur", answerText(rule.Body, 720)
	if dayOK(row.str("checked")) {
		item.Date, item.Kind = row.str("checked"), "consultation"
	}
	for _, ref := range rule.Refs {
		source := c.answerCitation(reference{SourceID: ref.SourceID, Locator: ref.Label})
		target := answerDocumentURL(ref.URL)
		registered, _, _ := strings.Cut(source.URL, "#")
		document, _, _ := strings.Cut(target, "#")
		if target == "" || registered != document || ref.Label == "" {
			continue
		}
		source.URL = target
		item.addSource(source)
		if selectFact == nil || len(item.Facts) == answerFactLimit {
			continue
		}
		if fact, ok := selectFact(ref); ok {
			fact.SourceID, fact.URLSource = source.ID, source.URL
			if answerFactURL(fact, item.Sources) != "" {
				item.Facts = append(item.Facts, fact)
			}
		}
	}
	if excerpt && len(item.Sources) > 0 && len(item.Facts) == 0 {
		appendLawEditorialExcerpt(&item, row, rule)
	}
	return item
}

func appendLawEditorialExcerpt(item *answerItem, row record, rule lawRule) {
	const digitalLawPage = site + "/numerique/ce-qui-changerait/"
	// This section of the public dossier prints the rule body verbatim. The
	// editorial passage keeps its own citation, apart from the legal references.
	if row.str("section") == "" || !strings.HasPrefix(item.URL, digitalLawPage) || strings.Contains(item.URL, "#") ||
		item.Date == "" || rule.Title == "" || rule.Body == "" || item.Summary != rule.Body {
		return
	}
	source := answerSource{ID: "polradar-droit:" + row.str("id"), Document: "Polradar · " + row.str("title"), URL: item.URL + "#law-current",
		Passage: rule.Title, Consultation: item.Date}
	item.addSource(source)
	if answerFactURL(answerFact{SourceID: source.ID, URLSource: source.URL}, item.Sources) != "" {
		item.Facts = append(item.Facts, answerFact{Label: "Synthèse publiée par Polradar", Value: rule.Body, SourceID: source.ID, URLSource: source.URL})
	}
}

func asksLawReference(text string) bool {
	return answerHas(text, "quel article", "quels articles", "quel paragraphe", "quels paragraphes", "article cite en premier",
		"premier article", "numero de l article", "numero d article", "numero du paragraphe", "quelle reference juridique", "quelles references juridiques")
}

func lawDossierFact(topic string) func(lawReference) (answerFact, bool) {
	if asksLawReference(topic) {
		return func(ref lawReference) (answerFact, bool) {
			return answerFact{Label: "Référence citée dans le dossier", Value: ref.Label}, true
		}
	}
	return lawReference.structuredFact
}
