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
