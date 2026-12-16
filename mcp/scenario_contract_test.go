package main

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/google/jsonschema-go/jsonschema"
)

// Keep the simulator's tool schema closed and check actual responses, including
// parameter discovery, missing data and both electricity-specific modes.
func TestPublishedScenarioContract(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	h := protocol(data, openUsage(t.TempDir(), time.Now()))
	raw, err := json.Marshal(toolOutput(scenarioTool))
	if err != nil {
		t.Fatal(err)
	}
	var schema jsonschema.Schema
	if err = json.Unmarshal(raw, &schema); err != nil {
		t.Fatal(err)
	}
	resolved, err := schema.Resolve(nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, args := range []map[string]any{
		{"scenario": "electricite", "mode": "parametres"},
		{"scenario": "electricite", "puissanceKva": 6, "consommationKwh": 2200, "transmissionPourcent": 50},
		{"scenario": "electricite", "mode": "budget-annonce"},
		{"scenario": "electricite", "mode": "combinaison", "puissanceKva": 6, "consommationKwh": 2200},
		{"scenario": "electricite", "mode": "combinaison", "puissanceKva": 6, "consommationKwh": 2200, "transmissionPourcent": 100},
		{"scenario": "impot-revenu", "mode": "parametres"},
		{"scenario": "impot-revenu", "revenuNetImposableAnnuelEuros": 30000, "anneeRevenus": 2025},
		{"scenario": "csg", "mode": "parametres"},
		{"scenario": "csg", "salaireBrutMensuelCentimes": 350050},
		{"scenario": "retraites", "mode": "parametres"},
		{"scenario": "retraites", "cohortes": []string{"1963-mars-1965", "1965-avril"}, "candidats": []string{"arthaud", "lisnard"}},
	} {
		body := runTool(h, scenarioTool, args)
		var msg struct {
			Result struct {
				StructuredContent map[string]any
				IsError           bool
			}
		}
		if body.Code != 200 || json.Unmarshal(body.Body.Bytes(), &msg) != nil || msg.Result.IsError {
			t.Fatalf("Réponse de simulation invalide %v", args)
		}
		out := msg.Result.StructuredContent
		if err := resolved.Validate(out); err != nil {
			t.Fatalf("Contrat de simulation %v : %v", args, err)
		}
		if out["revisionDuSite"] != c.commit {
			t.Fatal("Révision de simulation incorrecte")
		}
		if c.contract.major(economicScenarioCollection) == 0 {
			if out["sansResultat"] != true {
				t.Fatal("Calcul inventé en l’absence du jeu de données")
			}
			continue
		}
		if args["mode"] == "combinaison" && args["transmissionPourcent"] == nil {
			if out["sansResultat"] != true || out["donnees"].(map[string]any)["motif"] != "hypotheses_a_preciser" {
				t.Fatal("Simulation sans hypothèse de transmission")
			}
			continue
		}
		if out["sansResultat"] != false {
			t.Fatalf("Calcul sans résultat %v", args)
		}
		result := out["donnees"].(map[string]any)
		first := result["resultats"].([]any)[0].(map[string]any)
		delete(first, "sources")
		if resolved.Validate(out) == nil {
			t.Fatal("Simulation sans sources acceptée")
		}
	}
}
