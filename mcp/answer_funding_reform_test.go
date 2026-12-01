package main

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestPublishedFundingAfterReform(t *testing.T) {
	data := &store{root: publishedSite(t)}
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition antérieure à ces fiches")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, row := range []struct {
		name, question, id, author, source, excerpt string
	}{
		{"ecoles", "Comment serait organisé le financement des écoles après la suppression de la carte scolaire par David Lisnard ?", "lisnard-carte-scolaire-financement", "David Lisnard", "ed-src-cf651445ed12afd7e2e2", "Le financement public suivrait le choix des familles."},
		{"etablissements", "Comment serait assuré le financement des établissements scolaires après la suppression de la carte scolaire par David Lisnard ?", "lisnard-carte-scolaire-financement", "David Lisnard", "ed-src-cf651445ed12afd7e2e2", "Le financement public suivrait le choix des familles."},
		{"sans-beneficiaire-explicite", "Quel mode de financement est prévu après la suppression de la carte scolaire par David Lisnard ?", "lisnard-carte-scolaire-financement", "David Lisnard", "ed-src-cf651445ed12afd7e2e2", "Le financement public suivrait le choix des familles."},
		{"autre-reforme", "Quel mode de financement est prévu pour la sécurité des cyclistes après le rétablissement du plan Vélo par Jean-Luc Mélenchon ?", "melenchon-retablir-plan-velo", "Jean-Luc Mélenchon", "lfi-2027-conditions-elevage", "en fonction des besoins de sécurité"},
	} {
		t.Run(row.name, func(t *testing.T) {
			response := answerThroughTransports(t, h, row.question, c.commit)
			body, err := json.Marshal(response.Data)
			if err != nil {
				t.Fatal(err)
			}
			var answer documentaryAnswer
			if err := json.Unmarshal(body, &answer); err != nil {
				t.Fatal(err)
			}
			if answer.State != "documente" || len(answer.Results) != 1 || !strings.Contains(answer.Explanation, "Le barème et le montant restent à documenter") {
				t.Fatalf("mécanisme exact et absence de chiffrage attendus : %s, %d fiches", answer.State, len(answer.Results))
			}
			item := answer.Results[0]
			if item.ID != row.id || item.Author != row.author || item.Status != "campagne" || item.Version == "" ||
				len(item.Facts) != 0 || !strings.Contains(item.Summary, row.excerpt) ||
				!slices.ContainsFunc(item.Sources, func(source answerSource) bool {
					return source.ID == row.source && source.Passage != "" && strings.HasPrefix(source.URL, "https://")
				}) {
				t.Errorf("attribution, réponse ou passage incorrects dans %s", item.ID)
			}
		})
	}
	for _, row := range []struct{ name, question string }{
		{"recipiendaire-restreint", "Comment serait organisé le financement des écoles privées après la suppression de la carte scolaire par David Lisnard ?"},
		{"autre-condition", "Quel mode de financement est prévu pour les écoles après le maintien de la carte scolaire par David Lisnard ?"},
		{"objet-distinct", "Comment serait organisé le financement des écoles après la suppression du droit à la carte scolaire par David Lisnard ?"},
		{"lieu", "Quel mode de financement est prévu pour les écoles après la suppression de la carte scolaire en zone rurale par David Lisnard ?"},
		{"annee", "Quel mode de financement est prévu pour les écoles après la suppression de la carte scolaire en 2028 par David Lisnard ?"},
		{"devise", "Comment serait organisé le financement des écoles après la suppression de la carte scolaire par David Lisnard et combien coûterait-il en euros ?"},
		{"bareme", "Comment serait organisé le financement des écoles après la suppression de la carte scolaire par David Lisnard et selon quel barème ?"},
	} {
		t.Run(row.name, func(t *testing.T) {
			response := answerThroughTransports(t, h, row.question, c.commit)
			expectComparisonFields(t, response.Data, map[string]any{
				"/etat":      "ambigu",
				"/intention": "financement",
				"/resultats": []any{},
			})
		})
	}
}
