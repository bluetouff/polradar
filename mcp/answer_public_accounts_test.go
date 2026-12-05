package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestAnswerPublicAccountsUsesDatedOriginalThroughRESTAndMCP(t *testing.T) {
	root := fixture(t)
	revision := strings.Repeat("a", 40)
	for name, contents := range map[string]string{
		"contrat-donnees.json": `{"version":1,"collections":{"corpus":1,"simulation-budgetaire":1}}`,
		"simulation-budgetaire.json": `{"version":1,"sourceCommit":"` + revision + `","items":[
			{"id":"comptes-publics-reference","title":"Comptes publics de 2025","year":2025,"date":"2026-08-28",
			"status":"provisional","unit":"% du PIB","scope":"Ensemble des administrations publiques",
			"values":{"balance":-5.20,"debt":116.52},"source":{"title":"Tableau de test","url":"https://example.org/comptes/aout"}}]}`,
	} {
		if err := os.WriteFile(filepath.Join(root, "api", name), []byte(contents), 0600); err != nil {
			t.Fatal(err)
		}
	}
	h := handler(&store{root: root}, openUsage(t.TempDir(), time.Now()))
	for _, tc := range []struct{ question, value, period string }{
		{"En points de PIB, quel est le solde signé des administrations publiques en 2025, tel qu’il figure dans les comptes parus en août 2026 ?", "-5,20 points de PIB", "2025"},
		{"Selon les comptes de référence d’août 2026, quel est le solde public 2025 ?", "-5,20 % du PIB", "2025"},
		{"Quel est le solde public de l’exercice 2025 en points de PIB selon les comptes publiés le 2026-08-28 ?", "-5,20 points de PIB", "2025"},
		{"Quel ratio d’endettement public brut pour la fin de 2025 l’Insee publie-t-il dans les comptes annuels du 28 août 2026 ?", "116,52 % du PIB", "Fin 2025"},
	} {
		got := answerThroughTransports(t, h, tc.question, revision)
		expectComparisonFields(t, got.Data, map[string]any{
			"/etat": "documente", "/resultats/0/typeDate": "publication",
			"/resultats/0/date": "2026-08-28", "/resultats/0/statut": "provisional",
			"/resultats/0/chiffres/0/periode": tc.period, "/resultats/0/chiffres/0/valeurCitable": tc.value,
			"/resultats/0/chiffres/0/urlSource": "https://example.org/comptes/aout",
			"/resultats/0/chiffres/0/condition": "Données provisoires.",
		})
	}
	for _, question := range []string{
		"Quel est le solde public 2025 selon les comptes du 27 août 2026 ?",
		"Quel est le solde public 2025 selon les comptes parus en mai 2026 ?",
		"Quel est le solde public 2024 selon les comptes d’août 2026 ?",
		"Quel ratio d’endettement public brut pour la fin de 2025 l’Insee publie-t-il dans les comptes annuels du 27 août 2026 ?",
	} {
		got := answerThroughTransports(t, h, question, revision)
		if !got.Empty {
			t.Fatalf("Des comptes d’un autre exercice ou d’une autre édition ont été cités pour %q : %+v", question, got)
		}
		expectComparisonFields(t, got.Data, map[string]any{
			"/etat": "sans-resultat", "/motif": "comptes_publics_non_disponibles",
		})
	}
}

func TestPublicBalanceRequestLeavesOtherQuestionsToNormalRouting(t *testing.T) {
	for _, question := range []string{
		"Solde public 2025 d’après les comptes d’août 2026 et montant de la dette ?",
		"Quel est le solde public 2025 selon les comptes d’août 2026 en milliards d’euros ?",
		"Quel est le solde public belge 2025 selon les comptes d’août 2026 ?",
		"Simuler le solde public 2025 selon les comptes d’août 2026.",
		"Quel est le solde public 2025 selon les comptes du 31 février 2026 ?",
	} {
		if _, _, _, _, ok := publicAccountsRequest(question); ok {
			t.Errorf("La question hors périmètre a été reconnue : %q", question)
		}
	}
}
