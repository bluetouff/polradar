package main

import (
	"encoding/json"
	"strings"
)

func asksSRURateBasis(text string) bool {
	return answerHas(text, "sru", "inventaire des logements sociaux") &&
		answerHas(text, "taux", "part", "proportion", "pourcentage", "ratio") &&
		answerHas(text, "denominateur", "base de calcul", "comment est calcule", "comment est calculee", "comment calcule",
			"rapporte a", "rapporte au", "rapporte aux", "rapportee a", "rapportee au", "rapportee aux",
			"sur quelle base", "sur quel ensemble", "par rapport a", "par rapport au", "par rapport aux")
}

func asksAPLUnit(text string) bool {
	return answerHas(text, "unite", "dans quelle unite") &&
		answerHas(text, "accessibilite", "apl") &&
		answerHas(text, "medecin generaliste", "medecins generalistes", "generalistes") &&
		!answerHas(text, "infirmiers", "sages femmes", "kinesitherapeutes", "dentistes", "compare", "comparer")
}

func (c *snapshot) answerAPLUnit(result *documentaryAnswer, topic string) error {
	data, err := c.loadTerritories()
	if err != nil {
		return err
	}
	var definition record
	if raw := data.Definitions["apl"]; len(raw) != 0 && json.Unmarshal(raw, &definition) != nil {
		return invalidCorpus
	}
	var year json.Number
	if raw := definition["millesime"]; len(raw) != 0 && json.Unmarshal(raw, &year) != nil {
		return invalidCorpus
	}
	unit, source, page := definition.str("unite"), answerDocumentURL(definition.str("source")), answerPageURL(definition.str("dossier"))
	if unit == "" || source == "" || page == "" || year == "" {
		result.finish(0, "")
		return nil
	}
	for _, requested := range programmeGapYear.FindAllString(topic, -1) {
		if requested != year.String() {
			result.describe("hors-perimetre", "millesime_apl_non_documente", "L’unité est documentée pour le millésime indiqué dans le dossier.")
			return nil
		}
	}
	const title = "Accessibilité potentielle localisée aux médecins généralistes"
	const id = "apl"
	item := newAnswerItem(id, title, page)
	item.addSource(answerSource{ID: id, Document: "Drees · Accessibilité aux soins de premier recours", URL: source,
		Passage: "Définition et lecture du tableau d’accessibilité aux médecins généralistes"})
	item.Facts = append(item.Facts, answerFact{Label: "Unité de l’accessibilité aux généralistes", Value: unit,
		Period: year.String(), Basis: definition.str("champ"), SourceID: id, URLSource: source})
	result.Title, result.Coverage.URL = title, page
	result.Results = append(result.Results, item)
	result.finish(1, "L’unité est celle employée par la Drees après standardisation selon la structure d’âge.")
	return nil
}

func (c *snapshot) answerSRURateBasis(result *documentaryAnswer) error {
	data, err := c.loadTerritories()
	if err != nil {
		return err
	}
	// This edition records the reference population as part of the rate's unit.
	var definition record
	if raw := data.Definitions["sru"]; len(raw) != 0 && json.Unmarshal(raw, &definition) != nil {
		return invalidCorpus
	}
	basis, known := strings.CutPrefix(definition.str("unite"), "% des ")
	basis = strings.TrimSpace(basis)
	period := definition.str("inventaire")
	source := answerDocumentURL(definition.str("source"))
	if !known || basis == "" || !dayOK(period) || source == "" {
		result.finish(0, "")
		return nil
	}
	const title = "Base de calcul du taux de logements sociaux SRU"
	const id = "inventaire-sru"
	page := answerPageURL(definition.str("dossier"))
	if page == "" {
		page = result.Coverage.URL
	}
	item := newAnswerItem(id, title, page)
	item.addSource(answerSource{ID: id, Document: "Communes et inventaire SRU", URL: source, Passage: "Définition et structure du taux de logements sociaux"})
	item.Facts = append(item.Facts, answerFact{Label: "Dénominateur du taux SRU", Value: basis, Period: period, SourceID: id})
	result.Title = title
	result.Coverage.Scope = "Définition de l’indicateur de l’inventaire SRU"
	result.Coverage.URL = page
	result.Links = []answerLink{{"Consulter le dossier sur le logement social", page}}
	result.Results = append(result.Results, item)
	result.finish(1, "Le taux de logements sociaux de l’inventaire SRU est rapporté aux "+basis+".")
	return nil
}
