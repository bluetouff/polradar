package main

import (
	"testing"
	"time"
)

func TestPublishedAbsenceProofs(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition antérieure aux documents relus")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, tc := range []struct {
		name, question, state, reason, scope, value, source string
	}{
		{
			"seuil de la pétition RIC", "Quel nombre de signatures la pétition du Rassemblement national pour le référendum d’initiative citoyenne indique-t-elle comme seuil de déclenchement ?",
			"sans-resultat", "precision_absente_du_document", "document", "Nombre de signatures non précisé", "https://rassemblementnational.fr/",
		},
		{
			"nombre de parcs éoliens", "Combien de nouveaux parcs éoliens le volet énergie d’Édouard Philippe prévoit-il exactement ?",
			"sans-resultat", "precision_absente_du_document", "document", "Nombre de parcs éoliens non précisé", "https://www.edouardphilippe.fr/programme/energie",
		},
		{
			"article sur l’aide à mourir", "Quel article de la loi sur l’aide à mourir Édouard Philippe s’engage-t-il à réécrire dans son volet santé publié le 26 novembre 2026 ?",
			"sans-resultat", "precision_absente_du_document", "document", "Aucun article précisé", "https://www.edouardphilippe.fr/programme/sante",
		},
		{
			"date du Sénat hors couverture", "Dans les archives de Polradar, quelle position le relevé du Sénat donne-t-il pour le 4 octobre 2021 ?",
			"hors-perimetre", "periode_hors_registre", "registre", "Date hors couverture", parliamentaryArchiveIndex,
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			out := answerThroughTransports(t, h, tc.question, c.commit)
			if !out.Empty {
				t.Fatal("preuve d’absence renvoyée comme résultat positif")
			}
			expectComparisonFields(t, out.Data, map[string]any{
				"/etat":              tc.state,
				"/motif":             tc.reason,
				"/absence/portee":    tc.scope,
				"/absence/valeur":    tc.value,
				"/absence/urlSource": tc.source,
				"/liens/0/url":       tc.source,
				"/resultats":         []any{},
			})
		})
	}
	for _, question := range []string{
		"Combien de parcs éoliens Édouard Philippe prévoyait-il dans son volet énergie en 2025 ?",
		"Quel nombre de signatures le projet de loi sur le RIC du Rassemblement national fixe-t-il ?",
		"Dans la fiche de Jean-Luc Mélenchon sur la scolarité sur Cérès, quels sont les bénéficiaires ?",
		"Dans les archives du Sénat, quelle position le relevé indique-t-il pour le 20 juin 2023 ?",
		"Qui va gagner la présidentielle ?",
	} {
		t.Run(question, func(t *testing.T) {
			out := answerThroughTransports(t, h, question, c.commit)
			if _, present := answerAt(out.Data, "absence"); present {
				t.Fatal("absence attribuée à une édition, un document ou une demande sans preuve")
			}
		})
	}
}
