package main

import (
	"strings"
	"testing"
	"time"
)

func TestPublishedAuditSearchParaphrases(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition antérieure aux déclarations et relations qualifiées")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	const rte = "https://analysesetdonnees.rte-france.com/bilan-electrique-2025/echanges"
	for _, question := range []string{
		"Qui fournit le chiffre de 92,3 TWh quand Gabriel Attal parle du solde des échanges électriques en 2025 ?",
		"Un exposé cite Gabriel Attal et un solde électrique de 92,30 TWh en 2025. De quelle publication ce nombre est-il tiré ?",
		"Est-il exact que la France a exporté 92,3 TWh d’électricité en 2025 ?",
		"Les 92,3 TWh avancés par Gabriel Attal pour 2025 désignent-ils les exportations brutes ou le solde électrique net ?",
		"Peux-tu vérifier le record d’exportations électriques de 2025 annoncé dans le programme de Gabriel Attal ?",
		"Quelle source confirme les 92.3 TWh d’échanges électriques en 2025 et que mesure ce chiffre ?",
		"Que recouvre le chiffre de 92,30 TWh pour le solde exportateur électrique de 2025 ?",
		"Quel est le sens du total de 92,3 TWh avancé pour les échanges électriques de la France en 2025 ?",
		"Que veut dire le chiffre de 92,3 TWh dans le bilan des échanges d’électricité de 2025 ?",
	} {
		t.Run(question, func(t *testing.T) {
			r := answerThroughTransports(t, h, question, c.commit)
			expectComparisonFields(t, r.Data, map[string]any{
				"/etat": "documente", "/intention": "verification",
				"/resultats/0/id":                  "attal-echanges-electriques-2025",
				"/resultats/0/statut":              "perimetre",
				"/resultats/0/chiffres/1/valeur":   "92.3",
				"/resultats/0/chiffres/1/unite":    "TWh",
				"/resultats/0/chiffres/1/sourceId": "attal-echanges-electriques-2025-reference",
				"/resultats/0/sources/1/url":       rte,
			})
			context, _ := answerAt(r.Data, "/resultats/0/resume")
			if summary, ok := context.(string); !ok || !strings.Contains(summary, "solde exportateur net") {
				t.Fatalf("périmètre du relevé absent : %v", context)
			}
		})
	}
	for _, question := range []string{
		"Est-il exact que Gabriel Attal cite 92,4 TWh d’exportations électriques en 2025 ?",
		"Est-il exact que la France a exporté 92,3 TWh d’électricité en 2024 ?",
		"Est-il exact que David Lisnard cite 92,3 TWh d’exportations électriques en 2025 ?",
		"Est-il exact que les exportations électriques valaient 92,3 Md€ en 2025 ?",
	} {
		t.Run(question, func(t *testing.T) {
			r := answerThroughTransports(t, h, question, c.commit)
			expectComparisonFields(t, r.Data, map[string]any{
				"/etat": "hors-perimetre", "/intention": "verification", "/resultats": []any{},
			})
		})
	}
	for _, question := range []string{
		"Qui fournit le chiffre de 92,4 TWh quand Gabriel Attal parle du solde des échanges électriques en 2025 ?",
		"Qui fournit le chiffre de 92,3 TWh quand Gabriel Attal parle du solde des échanges électriques en 2024 ?",
		"Qui fournit le chiffre de 92,3 TWh quand David Lisnard parle du solde des échanges électriques en 2025 ?",
		"Qui fournit le chiffre de 92,3 GWh quand Gabriel Attal parle du solde des échanges électriques en 2025 ?",
		"Qui fournit le chiffre de 92,3 TWh quand Gabriel Attal parle des logements à rénover en 2025 ?",
	} {
		t.Run(question, func(t *testing.T) {
			r := answerThroughTransports(t, h, question, c.commit)
			id, _ := answerAt(r.Data, "/resultats/0/id")
			if id == "attal-echanges-electriques-2025" {
				t.Fatal("la réponse attribue un chiffre incompatible au bilan de RTE")
			}
		})
	}
	for _, tt := range []struct {
		question, dossier, state, first, second string
	}{
		{"Compare les positions de Jean-Luc Mélenchon et David Lisnard sur le chiffrement des communications.", "numerique-outils-chiffres", "documente", "melenchon", "lisnard"},
		{"Quelles sont les positions de Mélenchon et de Lisnard sur l’accès aux messages chiffrés ?", "numerique-acces-communications", "partiel", "melenchon", "lisnard"},
		{"David Lisnard et Jean-Luc Mélenchon, que proposent-ils sur le droit au chiffrement ?", "numerique-outils-chiffres", "partiel", "lisnard", "melenchon"},
		{"Quelles différences entre Lisnard et Mélenchon sur les réquisitions visant les communications chiffrées ?", "numerique-acces-communications", "partiel", "lisnard", "melenchon"},
	} {
		t.Run(tt.question, func(t *testing.T) {
			r := answerThroughTransports(t, h, tt.question, c.commit)
			expectComparisonFields(t, r.Data, map[string]any{
				"/etat": tt.state, "/intention": "comparaison",
				"/couverture/url":                  site + "/questions/" + tt.dossier + "/",
				"/resultats/0/candidatureAssociee": tt.first,
				"/resultats/1/candidatureAssociee": tt.second,
			})
			lisnard := "/resultats/0"
			if tt.first == "melenchon" {
				lisnard = "/resultats/1"
			}
			if tt.dossier == "numerique-acces-communications" {
				expectComparisonFields(t, r.Data, map[string]any{lisnard + "/comparaison/etat": "non-documente"})
			} else {
				expectComparisonFields(t, r.Data, map[string]any{lisnard + "/versionId": "lisnard-securite-maitrise-cyber-etat-v1"})
			}
		})
	}
	r := answerThroughTransports(t, h, "Compare Mélenchon et Lisnard sur le droit au chiffrement et les réquisitions de communications chiffrées.", c.commit)
	expectComparisonFields(t, r.Data, map[string]any{"/etat": "ambigu", "/motif": "question_comparative_a_preciser"})
}
