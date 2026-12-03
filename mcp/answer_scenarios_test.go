package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func scenarioTestInt(value int64) *int64 { return &value }

func TestEconomicScenarioValidationAndOlderEdition(t *testing.T) {
	c := &snapshot{commit: strings.Repeat("a", 40), root: t.TempDir()}
	a := economicScenarioArgs{Scenario: "csg", GrossCents: scenarioTestInt(200000)}
	got, err := c.calculateEconomicScenario(a)
	if err != nil || got.State != "partiel" || got.Reason != "collection_indisponible" || len(got.Results) != 0 {
		t.Fatalf("édition ancienne : %#v, %v", got, err)
	}
	a.ExpectedRevision = strings.Repeat("b", 40)
	if _, err := c.calculateEconomicScenario(a); !errors.Is(err, errRevision) {
		t.Fatalf("révision discordante : %v", err)
	}
	for _, invalid := range []economicScenarioArgs{
		{Scenario: "electricite", KVA: scenarioTestInt(12)},
		{Scenario: "electricite", KWh: scenarioTestInt(-1)},
		{Scenario: "electricite", KWh: scenarioTestInt(1_000_001)},
		{Scenario: "electricite", Transmission: scenarioTestInt(101)},
		{Scenario: "electricite", Mode: "budget-annonce", KWh: scenarioTestInt(2200)},
		{Scenario: "csg", GrossCents: scenarioTestInt(220000)},
		{Scenario: "csg", Transmission: scenarioTestInt(50)},
		{Scenario: "retraites", Cohorts: []string{"1962", "1966", "1967"}},
		{Scenario: "retraites", Cohorts: []string{"1962", "1962"}},
		{Scenario: "retraites", Candidate: "autre"},
	} {
		if _, err := c.calculateEconomicScenario(invalid); !errors.Is(err, errFilter) {
			t.Errorf("paramètres acceptés : %#v, %v", invalid, err)
		}
	}
	c.contract = &dataContract{Version: dataMajor, Collections: map[string]int{economicScenarioCollection: dataMajor}}
	if err := os.Mkdir(filepath.Join(c.root, "api"), 0700); err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(c.root, "api", "scenarios-economiques.json")
	if err := os.WriteFile(file, []byte(`{"version":1,"sourceCommit":"`+strings.Repeat("b", 40)+`"}`), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := c.calculateEconomicScenario(economicScenarioArgs{Scenario: "csg"}); !errors.Is(err, invalidCorpus) {
		t.Fatalf("fichier d’une autre révision accepté : %v", err)
	}
}

func TestScenarioQuantityAndBirths(t *testing.T) {
	for _, test := range []struct {
		question string
		got      *int64
		want     int64
	}{
		{"CSG à 2 000 euros bruts", scenarioQuantity("CSG à 2 000 euros bruts", scenarioGross, true), 200000},
		{"CSG à 2 000,00 € brut", scenarioQuantity("CSG à 2 000,00 € brut", scenarioGross, true), 200000},
		{"2 200 kWh", scenarioQuantity("2 200 kWh", scenarioKWh, false), 2200},
		{"0 %", scenarioQuantity("0 %", scenarioPercent, false), 0},
	} {
		if test.got == nil || *test.got != test.want {
			t.Errorf("lecture de %q : got %v, want %d", test.question, test.got, test.want)
		}
	}
	for _, invalid := range []string{"-2 200 kWh", "−2 200 kWh", "2 200,50 kWh", "100 kWh et 200 kWh"} {
		if got := scenarioQuantity(invalid, scenarioKWh, false); got != nil {
			t.Errorf("quantité ambiguë acceptée : %s = %d", invalid, *got)
		}
	}
	if got := strings.Join(scenarioBirths("age legal deux salaries nes en mars et avril 1965"), ","); got != "1965-03,1965-04" {
		t.Fatal(got)
	}
}

func TestPublishedLegacyRetirementCohort(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.contract.major(economicScenarioCollection) != 0 || c.contract.major("droit") != dataMajor || c.commit == answerLegacyCommit {
		t.Skip("édition hors de la période de compatibilité de la grille juridique")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, question := range []string{
		"Quel âge légal et combien de trimestres pour une personne née en 1964 ?",
		"Quel âge légal et combien de trimestres pour une personne née en 1964 et un départ en 2027 ?",
	} {
		out := answerThroughTransports(t, h, question, c.commit)
		expectComparisonFields(t, out.Data, map[string]any{
			"/etat":                                 "documente",
			"/intention":                            "juridique",
			"/resultats/0/id":                       "retraite-1963-mars-1965",
			"/resultats/0/date":                     "2026-09-01",
			"/resultats/0/chiffres/0/valeurCitable": "62 ans et 9 mois",
			"/resultats/0/chiffres/1/valeurCitable": "170 trimestres",
			"/resultats/0/chiffres/0/urlSource":     "https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006073189/LEGISCTA000006194414/2026-06-15",
		})
	}
	for _, tc := range []struct{ question, state, reason string }{
		{"Quel âge légal de départ à la retraite pour une personne née en 1965 ?", "ambigu", "cohorte_a_preciser"},
		{"Quel âge légal de départ à la retraite pour une personne née en 1964 et un départ en 2026 ?", "ambigu", "date_effet_a_preciser"},
		{"Quel âge légal de départ à la retraite pour une personne née en 1964 et un départ en 2025 ?", "hors-perimetre", "depart_anterieur_a_la_grille"},
		{"Quel âge légal de retraite pour une personne née en 1964 avant le 1er septembre 2026 ?", "ambigu", "cohorte_a_preciser"},
	} {
		out := answerThroughTransports(t, h, tc.question, c.commit)
		if !out.Empty {
			t.Errorf("Une cohorte ou une date non résolue ne doit pas produire de seuil : %s", tc.question)
		}
		expectComparisonFields(t, out.Data, map[string]any{"/etat": tc.state, "/motif": tc.reason})
	}
}

func TestPublishedEconomicScenarios(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.contract.major(economicScenarioCollection) == 0 {
		t.Skip("édition de compatibilité antérieure aux scénarios économiques")
	}
	for _, test := range []struct {
		question string
		want     [][]string
	}{
		{"Que proposent Gabriel Attal et David Saforcada sur la CSG salariale et quel serait le gain avant impôt à 2 000 euros bruts ?", [][]string{{"180,78 € par mois", "133,62 € par mois"}, {"90,39 € par mois", "66,81 € par mois"}}},
		{"Quel coût brut et net Équinoxe annonce-t-il pour la baisse de l’accise sur l’électricité en 2027 ?", [][]string{{"4,6 Md€", "3,8 Md€"}}},
		{"Quel âge légal et combien de trimestres pour deux personnes nées en mars et avril 1965 ?", [][]string{{"62 ans et 9 mois", "170 trimestres", "67 ans"}, {"63 ans", "171 trimestres", "67 ans"}}},
		{"Pour 2 200 kWh d’électricité et 6 kVA, quelle économie avec Marine Le Pen si la baisse de TVA est transmise à 50 % ?", [][]string{{"440,22 € par an", "413,62 € par an", "26,60 € par an"}}},
	} {
		t.Run(test.question, func(t *testing.T) {
			value, empty, err := c.answer(answerArgs{Question: test.question, ExpectedRevision: c.commit})
			result, ok := value.(documentaryAnswer)
			if err != nil || empty || !ok || result.State != "documente" || len(result.Results) != len(test.want) {
				t.Fatalf("réponse : %#v, %v, %v", result, empty, err)
			}
			for i, facts := range test.want {
				item := result.Results[i]
				if len(item.Facts) != len(facts) {
					t.Fatalf("faits de %s : %+v", item.ID, item.Facts)
				}
				for j, want := range facts {
					fact := item.Facts[j]
					if fact.ValeurCitable != want || fact.URLSource == "" || answerFactURL(fact, item.Sources) != fact.URLSource {
						t.Errorf("%s : %+v, attendu %q avec citation", item.ID, fact, want)
					}
				}
			}
		})
	}
	part, handled, err := c.answerEconomicScenario(answerArgs{Question: "À quel âge partir à la retraite si on est né en 1965 ?"}, "a quel age partir a la retraite si on est ne en 1965")
	if !handled || err != nil || part.State != "ambigu" || part.Reason != "cohorte_a_preciser" || len(part.Results) != 0 {
		t.Fatalf("année 1965 sans mois : %+v, %v", part, err)
	}
	for _, trial := range []struct{ query, reason string }{
		{"Simule la CSG pour 2 000 euros bruts par an.", "periode_incompatible"},
		{"Simule l’électricité pour 2 200 kWh par mois en 6 kVA à 50 % de transmission.", "periode_incompatible"},
		{"Simule la CSG avec le barème de 2027 pour 2 000 euros bruts par mois.", "reference_hors_edition"},
		{"Simule l’électricité avec le tarif de 2027 pour 2 200 kWh en 6 kVA à 50 % de transmission.", "reference_hors_edition"},
	} {
		value, empty, err := c.answer(answerArgs{Question: trial.query})
		result, ok := value.(documentaryAnswer)
		if err != nil || !empty || !ok || result.State != "partiel" || result.Reason != trial.reason {
			t.Errorf("%s : %#v, %v", trial.query, result, err)
		}
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	response := runTool(h, scenarioTool, map[string]any{
		"scenario": "electricite", "puissanceKva": 6, "consommationKwh": 2200,
		"transmissionPourcent": 50, "expectedRevision": c.commit,
	})
	var wire struct {
		Result struct {
			StructuredContent output
			IsError           bool
		}
	}
	if response.Code != 200 || json.Unmarshal(response.Body.Bytes(), &wire) != nil ||
		wire.Result.IsError || wire.Result.StructuredContent.Empty {
		t.Fatalf("appel typé MCP : %d %s", response.Code, response.Body.String())
	}
	if value, _ := answerAt(wire.Result.StructuredContent.Data, "/resultats/2/chiffres/2/valeurCitable"); value != "26,60 € par an" {
		t.Fatalf("résultat calculé sur le fil : %v", value)
	}
}
