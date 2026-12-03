package main

import (
	"encoding/json"
	"testing"
	"time"
)

func TestPublishedSRURateBasis(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.contract.check("territoires") != nil || c.commit == answerLegacyCommit {
		t.Skip("édition antérieure aux réponses territoriales")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	const source = "https://www.data.gouv.fr/datasets/communes-et-inventaire-sru"
	for _, question := range []string{
		"Le taux de logements sociaux dans l’inventaire des communes SRU est rapporté à quel ensemble de logements ?",
		"Sur quelle base est calculée la part de logements sociaux dans l’inventaire SRU ?",
		"Quel est le dénominateur du pourcentage SRU ?",
	} {
		t.Run(question, func(t *testing.T) {
			out := answerThroughTransports(t, h, question, c.commit)
			expectComparisonFields(t, out.Data, map[string]any{
				"/intention":                            "territoire",
				"/etat":                                 "documente",
				"/couverture/total":                     float64(1),
				"/resultats/0/chiffres/0/libelle":       "Dénominateur du taux SRU",
				"/resultats/0/chiffres/0/valeurCitable": "résidences principales",
				"/resultats/0/chiffres/0/sourceId":      "inventaire-sru",
				"/resultats/0/chiffres/0/urlSource":     source,
				"/resultats/0/sources/0/url":            source,
			})
		})
	}
	t.Run("taux local sans code", func(t *testing.T) {
		out := answerThroughTransports(t, h, "Quel est le taux SRU de ma commune ?", c.commit)
		expectComparisonFields(t, out.Data, map[string]any{"/etat": "ambigu", "/motif": "commune_a_preciser"})
	})
	t.Run("taux local avec code", func(t *testing.T) {
		out := answerThroughTransports(t, h, "Quel est le taux SRU pour la commune 75056 ?", c.commit)
		expectComparisonFields(t, out.Data, map[string]any{
			"/etat":                           "documente",
			"/resultats/0/id":                 "75056",
			"/resultats/0/chiffres/0/libelle": "Part de logements sociaux",
		})
	})
}

func TestSRURateBasisWithoutDocumentedDefinition(t *testing.T) {
	for _, tc := range []struct{ name, raw string }{
		{"unité générique", `{"unite":"%","inventaire":"2025-01-01","source":"https://www.data.gouv.fr/datasets/communes-et-inventaire-sru"}`},
		{"source absente", `{"unite":"% des résidences principales","inventaire":"2025-01-01"}`},
		{"date absente", `{"unite":"% des résidences principales","source":"https://www.data.gouv.fr/datasets/communes-et-inventaire-sru"}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c := snapshot{territorial: &territories{Definitions: record{"sru": json.RawMessage(tc.raw)}}}
			result := newDocumentaryAnswer("territoire")
			if err := c.answerSRURateBasis(&result); err != nil || result.State != "sans-resultat" || len(result.Results) != 0 {
				t.Fatalf("définition insuffisante : %s, %v, %v", result.State, result.Results, err)
			}
		})
	}
}
