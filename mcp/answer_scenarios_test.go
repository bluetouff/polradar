package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"regexp"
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
		{Scenario: "electricite", KVA: scenarioTestInt(7)},
		{Scenario: "electricite", KWh: scenarioTestInt(-1)},
		{Scenario: "electricite", KWh: scenarioTestInt(1_000_001)},
		{Scenario: "electricite", Transmission: scenarioTestInt(101)},
		{Scenario: "electricite", Mode: "budget-annonce", KWh: scenarioTestInt(2200)},
		{Scenario: "electricite", KWh: scenarioTestInt(1000), OffPeakKWh: scenarioTestInt(1001)},
		{Scenario: "electricite", OffPeakKWh: scenarioTestInt(-1)},
		{Scenario: "csg", GrossCents: scenarioTestInt(-1)},
		{Scenario: "csg", GrossCents: scenarioTestInt(csgMaxGrossCents + 1)},
		{Scenario: "csg", Transmission: scenarioTestInt(50)},
		{Scenario: "csg", Mode: electricityCombinationMode},
		{Scenario: "csg", IncomeEuros: scenarioTestInt(30_000)},
		{Scenario: "impot-revenu", IncomeEuros: scenarioTestInt(250_001)},
		{Scenario: "impot-revenu", IncomeEuros: scenarioTestInt(-1)},
		{Scenario: "impot-revenu", IncomeYear: scenarioTestInt(2999)},
		{Scenario: "csg", Mode: scenarioParametersMode, GrossCents: scenarioTestInt(220000)},
		{Scenario: "retraites", Cohorts: []string{"1962", "1966", "1967"}},
		{Scenario: "retraites", Cohorts: []string{"1962", "1962"}},
		{Scenario: "retraites", Candidate: "/autre"},
		{Scenario: "retraites", Candidates: []string{"philippe", "philippe"}},
		{Scenario: "retraites", Candidate: "philippe", Candidates: []string{"retailleau"}},
		{Scenario: "retraites", Candidates: []string{"philippe", "retailleau", "melenchon"}},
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

func TestScenarioQuantity(t *testing.T) {
	for _, test := range []struct {
		question string
		unit     *regexp.Regexp
		cents    bool
		state    scenarioQuantityState
		want     int64
	}{
		{"Consommation annuelle en kWh", scenarioKWh, false, scenarioQuantityAbsent, 0},
		{"2200 kWh", scenarioKWh, false, scenarioQuantityValid, 2200},
		{"2 200 kWh", scenarioKWh, false, scenarioQuantityValid, 2200},
		{"2\u00a0200 kWh", scenarioKWh, false, scenarioQuantityValid, 2200},
		{"2\u202f200 kWh", scenarioKWh, false, scenarioQuantityValid, 2200},
		{"6 kVA, 2200 kWh", scenarioKWh, false, scenarioQuantityValid, 2200},
		{"1 000 000 kWh", scenarioKWh, false, scenarioQuantityValid, 1000000},
		{"2 20 kWh", scenarioKWh, false, scenarioQuantityInvalid, 0},
		{"1 00 kWh", scenarioKWh, false, scenarioQuantityInvalid, 0},
		{"2  200 kWh", scenarioKWh, false, scenarioQuantityInvalid, 0},
		{"2'200 kWh", scenarioKWh, false, scenarioQuantityInvalid, 0},
		{"2’200 kWh", scenarioKWh, false, scenarioQuantityInvalid, 0},
		{"2\u200b200 kWh", scenarioKWh, false, scenarioQuantityInvalid, 0},
		{"2:200 kWh", scenarioKWh, false, scenarioQuantityInvalid, 0},
		{"2e3 kWh", scenarioKWh, false, scenarioQuantityInvalid, 0},
		{"2e 3 kWh", scenarioKWh, false, scenarioQuantityInvalid, 0},
		{"2.200 kWh", scenarioKWh, false, scenarioQuantityAmbiguous, 0},
		{"2,200 kWh", scenarioKWh, false, scenarioQuantityAmbiguous, 0},
		{"-2200 kWh", scenarioKWh, false, scenarioQuantityOutside, 0},
		{"−2 200 kWh", scenarioKWh, false, scenarioQuantityOutside, 0},
		{"2 200,50 kWh", scenarioKWh, false, scenarioQuantityInvalid, 0},
		{"2200.0 kWh", scenarioKWh, false, scenarioQuantityInvalid, 0},
		{"100 kWh et 200 kWh", scenarioKWh, false, scenarioQuantityAmbiguous, 0},
		{"100 ou 200 kWh", scenarioKWh, false, scenarioQuantityAmbiguous, 0},
		{"100 à 200 kWh", scenarioKWh, false, scenarioQuantityAmbiguous, 0},
		{"2200 kWh et 2\u202f200 kWh", scenarioKWh, false, scenarioQuantityValid, 2200},
		{"2200 kWh et 2 20 kWh", scenarioKWh, false, scenarioQuantityInvalid, 0},
		{"1000001 kWh", scenarioKWh, false, scenarioQuantityOutside, 0},
		{"999999999999999999999999999 kWh", scenarioKWh, false, scenarioQuantityOutside, 0},
		{"0 kWh", scenarioKWh, false, scenarioQuantityValid, 0},
		{"2 MWh", scenarioKWh, false, scenarioQuantityAbsent, 0},
		{"0 %", scenarioPercent, false, scenarioQuantityValid, 0},
		{"50 pour cent", scenarioPercent, false, scenarioQuantityValid, 50},
		{"6.5 kVA", scenarioKVA, false, scenarioQuantityInvalid, 0},
		{"2\u202f000 euros bruts", scenarioGross, true, scenarioQuantityValid, 200000},
		{"2 000,00 € brut", scenarioGross, true, scenarioQuantityValid, 200000},
		{"3 500,50 € bruts", scenarioGross, true, scenarioQuantityValid, 350050},
		{"3 500.5 € bruts", scenarioGross, true, scenarioQuantityValid, 350050},
		{"3 500 € bruts et 50 centimes", scenarioGross, true, scenarioQuantityValid, 350050},
		{"3 500 euros et 05 centimes bruts", scenarioEuro, true, scenarioQuantityValid, 350005},
		{"3 500 euros et 100 centimes bruts", scenarioEuro, true, scenarioQuantityInvalid, 0},
		{"3 500 euros et 1 00 centimes bruts", scenarioEuro, true, scenarioQuantityInvalid, 0},
		{"3 500 euros et 5°0 centimes bruts", scenarioEuro, true, scenarioQuantityInvalid, 0},
		{"3 500,50 € bruts et 50 centimes", scenarioGross, true, scenarioQuantityInvalid, 0},
		{"3 50 € bruts", scenarioGross, true, scenarioQuantityInvalid, 0},
		{"2,000.00 € bruts", scenarioGross, true, scenarioQuantityInvalid, 0},
		{"92233720368547759 € bruts", scenarioGross, true, scenarioQuantityOutside, 0},
	} {
		t.Run(test.question, func(t *testing.T) {
			got := scenarioQuantity(test.question, test.unit, test.cents)
			if got.state != test.state || got.value != test.want ||
				(got.valuePtr() != nil) != (test.state == scenarioQuantityValid) {
				t.Fatalf("lecture : %+v, état %v / valeur %d attendus", got, test.state, test.want)
			}
		})
	}
}

func TestScenarioBirths(t *testing.T) {
	if got := strings.Join(scenarioBirths("age legal deux salaries nes en mars et avril 1965"), ","); got != "1965-03,1965-04" {
		t.Fatal(got)
	}
}

func TestInvalidScenarioQuantitiesDoNotReachCalculation(t *testing.T) {
	c := &snapshot{}
	const electricity = "Simule l’électricité avec un contrat de 6 kVA et 50 % de transmission pour "
	for _, trial := range []struct{ query, state, reason string }{
		{electricity + "2 20 kWh.", "partiel", "quantite_invalide"},
		{electricity + "2'200 kWh.", "partiel", "quantite_invalide"},
		{electricity + "2.200 kWh.", "ambigu", "quantite_a_preciser"},
		{electricity + "2200 ou 4200 kWh.", "ambigu", "quantite_a_preciser"},
		{electricity + "−2200 kWh.", "hors-perimetre", "hypotheses_hors_plage"},
		{electricity + "1 000 001 kWh.", "hors-perimetre", "hypotheses_hors_plage"},
		{electricity + "2 MWh.", "hors-perimetre", "unite_incompatible"},
		{"Simule l’électricité avec 7 kVA, 2 200 kWh et 50 % de transmission.", "hors-perimetre", "hypotheses_hors_plage"},
		{"Simule l’électricité avec 6 kVA, 2 200 kWh et 101 % de transmission.", "hors-perimetre", "hypotheses_hors_plage"},
		{electricity + "2 200 kWh par an et 2 200 kWh par mois.", "partiel", "periode_incompatible"},
		{electricity + "2 200 kWh sur trois ans.", "partiel", "periode_incompatible"},
		{"Simule l’électricité en heures creuses pour 2 000 kWh, 6 kVA et 50 % de transmission.", "partiel", "repartition_a_preciser"},
		{"Simule l’électricité avec 6 kVA, 4 000 kWh dont 1 500 kWh en heures creuses par mois, à 50 % de transmission.", "partiel", "periode_incompatible"},
		{"Simule l’électricité avec le tarif du 1er février 2026 pour 2 200 kWh en 6 kVA à 50 % de transmission.", "partiel", "reference_hors_edition"},
		{"Simule la CSG pour 2 00 € bruts ou 2 000 euros mensuels.", "partiel", "quantite_invalide"},
		{"Simule la CSG pour un salaire brut mensuel de 2 00 euros.", "partiel", "quantite_invalide"},
		{"Simule la CSG pour un salaire brut de 2 000 € par an.", "partiel", "periode_incompatible"},
		{"Simule la CSG pour 2 000 dollars bruts.", "hors-perimetre", "unite_incompatible"},
		{"Simule la CSG pour un salaire mensuel brut de $2 000.", "hors-perimetre", "unite_incompatible"},
		{"Simule la CSG pour 16 020,01 € bruts mensuels.", "hors-perimetre", "hypotheses_hors_plage"},
		{"Simule la CSG pour un salaire variable de 2 000 euros bruts.", "hors-perimetre", "paie_variable_hors_perimetre"},
	} {
		t.Run(trial.query, func(t *testing.T) {
			result, handled, err := c.answerEconomicScenario(answerArgs{Question: trial.query}, normalize(trial.query))
			if err != nil || !handled || result.State != trial.state || result.Reason != trial.reason || len(result.Results) != 0 {
				t.Fatalf("réponse : %q / %q, %d résultats, traitée=%t, erreur=%v", result.State, result.Reason, len(result.Results), handled, err)
			}
		})
	}
}

func TestCsgScenarioCentimeBoundaries(t *testing.T) {
	formula := csgScenarioFormula{
		MaxGrossCents: 1602000, BaseBasisPoints: 9825, DeductiblePermille: 68, OtherPermille: 24,
		AppelFirstLimitCents: 250000, AppelSecondLimitCents: 400000,
		AppelFirstReliefPermille: 500, AppelSecondReliefPermille: 250,
	}
	if !formula.valid() {
		t.Fatal("formule CSG publiée invalide")
	}
	for _, test := range []struct {
		gross int64
		want  [4]int64
	}{
		{0, [4]int64{0, 0, 0, 0}},
		{10, [4]int64{1, 1, 0, 0}},
		{200000, [4]int64{18078, 13362, 9039, 6681}},
		{249999, [4]int64{22597, 16702, 11299, 8351}},
		{250000, [4]int64{22598, 16703, 11299, 8351}},
		{250001, [4]int64{22598, 16703, 11299, 8351}},
		{350050, [4]int64{31641, 23387, 13559, 10022}},
		{399999, [4]int64{36156, 26724, 14689, 10857}},
		{400000, [4]int64{36156, 26724, 14689, 10857}},
		{400001, [4]int64{36156, 26724, 14689, 10857}},
		{1602000, [4]int64{144805, 107030, 14689, 10857}},
	} {
		profile := formula.profile(test.gross)
		got := [4]int64{profile.Attal.Total, profile.Attal.Deducted, profile.Appel.Total, profile.Appel.Deducted}
		if got != test.want {
			t.Errorf("montant brut %d : %v, attendu %v", test.gross, got, test.want)
		}
	}
	formula.AppelSecondLimitCents++
	formula.AppelSecondReliefPermille = 1001
	if formula.valid() {
		t.Fatal("taux de réduction hors domaine accepté")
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
	for _, trial := range []struct{ query, state, reason string }{
		{"Simule l’électricité avec 2 20 kWh, 6 kVA et 50 % de transmission.", "partiel", "quantite_invalide"},
		{"Simule la CSG pour 2.000 euros bruts.", "ambigu", "quantite_a_preciser"},
		{"Simule l’électricité avec 2200 kWh, 6 kVA et sans précision de transmission.", "partiel", "hypotheses_a_preciser"},
	} {
		out := answerThroughTransports(t, h, trial.query, c.commit)
		if !out.Empty {
			t.Errorf("Un paramètre non résolu ne doit pas produire de calcul : %s", trial.query)
		}
		expectComparisonFields(t, out.Data, map[string]any{"/etat": trial.state, "/motif": trial.reason})
	}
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
	scenarioData, err := c.economicScenarioData()
	if err != nil {
		t.Fatal(err)
	}
	if scenarioData.CSG.Formula == nil {
		legacy, err := c.calculateEconomicScenario(economicScenarioArgs{Scenario: "csg", GrossCents: scenarioTestInt(350050)})
		if err != nil || legacy.State != "hors-perimetre" || legacy.Reason != "profil_absent_edition" {
			t.Fatalf("repli pour ancien corpus : %+v, %v", legacy, err)
		}
		return
	}
	for _, trial := range []struct {
		args map[string]any
		want map[string]any
	}{
		{map[string]any{"scenario": "csg", "mode": "parametres"}, map[string]any{
			"/resultats/0/chiffres/0/valeur": "0 à 1602000",
		}},
		{map[string]any{"scenario": "csg", "salaireBrutMensuelCentimes": 350050}, map[string]any{
			"/resultats/0/chiffres/0/valeurCitable": "316,41 € par mois",
			"/resultats/1/chiffres/0/valeurCitable": "135,59 € par mois",
		}},
		{map[string]any{"scenario": "csg", "salaireBrutMensuelCentimes": 0}, map[string]any{
			"/resultats/0/chiffres/0/valeurCitable": "0,00 € par mois",
			"/resultats/1/chiffres/0/valeurCitable": "0,00 € par mois",
		}},
		{map[string]any{"scenario": "retraites", "cohortes": []string{"1963-mars-1965", "1965-avril"}, "candidats": []string{"arthaud", "lisnard"}}, map[string]any{
			"/resultats/0/chiffres/0/valeurCitable": "62 ans et 9 mois",
			"/resultats/1/chiffres/1/valeurCitable": "171 trimestres",
			"/resultats/2/candidatureAssociee":      "arthaud",
			"/resultats/3/candidatureAssociee":      "lisnard",
		}},
	} {
		response := runTool(h, scenarioTool, trial.args)
		if response.Code != 200 || json.Unmarshal(response.Body.Bytes(), &wire) != nil ||
			wire.Result.IsError || wire.Result.StructuredContent.Empty {
			t.Fatalf("scénario MCP %v : %d %s", trial.args, response.Code, response.Body.String())
		}
		expectComparisonFields(t, wire.Result.StructuredContent.Data, trial.want)
	}
	for _, trial := range []struct{ query, path, value string }{
		{"Simule la CSG pour 3 500,50 € bruts mensuels.", "/resultats/0/chiffres/0/valeurCitable", "316,41 € par mois"},
		{"Quel âge légal de départ à la retraite pour une personne née en 1964 et un départ en 2027 ?", "/resultats/0/chiffres/0/valeurCitable", "62 ans et 9 mois"},
		{"Quel âge légal de départ à la retraite pour une personne née en 1964 et un départ en 2026 ?", "/motif", "date_effet_a_preciser"},
		{"Simule la CSG pour 2 000 euros nets par mois.", "/motif", "hypotheses_a_preciser"},
	} {
		out := answerThroughTransports(t, h, trial.query, c.commit)
		expectComparisonFields(t, out.Data, map[string]any{trial.path: trial.value})
	}
}

func TestPublishedElectricityProfilesAndCombination(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	scenarioData, err := c.economicScenarioData()
	if err != nil {
		t.Fatal(err)
	}
	if scenarioData == nil {
		t.Skip("édition antérieure aux scénarios économiques")
	}
	if len(scenarioData.Electricite.PeakOffPeakProfiles) == 0 {
		legacy, err := c.calculateEconomicScenario(economicScenarioArgs{
			Scenario: "electricite", Mode: electricityCombinationMode,
			KVA: scenarioTestInt(6), KWh: scenarioTestInt(2200), Transmission: scenarioTestInt(100),
		})
		if err != nil || legacy.State != "partiel" || legacy.Reason != "combinaison_absente_edition" {
			t.Fatalf("repli ancien corpus : %+v, %v", legacy, err)
		}
		return
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, trial := range []struct {
		args map[string]any
		want map[string]any
	}{
		{map[string]any{"scenario": "electricite", "mode": "combinaison", "puissanceKva": 6, "consommationKwh": 2200, "transmissionPourcent": 100}, map[string]any{
			"/resultats/0/chiffres/2/valeurCitable": "96,32 € par an",
			"/resultats/0/statut":                   "Illustration de calcul",
		}},
		{map[string]any{"scenario": "electricite", "mode": "combinaison", "puissanceKva": 36, "consommationKwh": 4000, "consommationHeuresCreusesKwh": 1500, "inclureAbonnement": true, "transmissionPourcent": 50}, map[string]any{
			"/resultats/0/chiffres/0/valeurCitable": "1 424,54 € par an",
			"/resultats/0/chiffres/1/valeurCitable": "1 338,58 € par an",
			"/resultats/0/chiffres/2/valeurCitable": "85,96 € par an",
		}},
		{map[string]any{"scenario": "electricite", "puissanceKva": 6, "consommationKwh": 1000, "consommationHeuresCreusesKwh": 0, "transmissionPourcent": 0}, map[string]any{
			"/resultats/0/chiffres/0/valeurCitable": "214,20 € par an",
			"/resultats/0/chiffres/2/valeurCitable": "0,00 € par an",
		}},
	} {
		response := runTool(h, scenarioTool, trial.args)
		var wire struct {
			Result struct {
				StructuredContent output
				IsError           bool
			}
		}
		if response.Code != 200 || json.Unmarshal(response.Body.Bytes(), &wire) != nil || wire.Result.IsError || wire.Result.StructuredContent.Empty {
			t.Fatalf("scénario MCP %v : %d %s", trial.args, response.Code, response.Body.String())
		}
		expectComparisonFields(t, wire.Result.StructuredContent.Data, trial.want)
	}
	out := answerThroughTransports(t, h, "Simule la combinaison accise et TVA sur l’électricité : 36 kVA, 4 000 kWh dont 1 500 kWh en heures creuses, 50 % de transmission et abonnement inclus.", c.commit)
	expectComparisonFields(t, out.Data, map[string]any{
		"/resultats/0/chiffres/0/valeurCitable": "1 424,54 € par an",
		"/resultats/0/chiffres/2/valeurCitable": "85,96 € par an",
	})
}

func TestPublishedIncomeTaxScenario(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	scenarioData, err := c.economicScenarioData()
	if err != nil {
		t.Fatal(err)
	}
	if scenarioData == nil {
		t.Skip("édition antérieure aux scénarios économiques")
	}
	if scenarioData.IncomeTax == nil {
		legacy, err := c.calculateEconomicScenario(economicScenarioArgs{Scenario: "impot-revenu", IncomeEuros: scenarioTestInt(30_000)})
		if err != nil || legacy.State != "partiel" || legacy.Reason != "scenario_absent_edition" {
			t.Fatalf("repli ancien corpus : %+v, %v", legacy, err)
		}
		return
	}
	for _, trial := range []struct {
		income int64
		want   [4]int64
	}{
		{0, [4]int64{0, 0, 0, 0}},
		{11600, [4]int64{0, 0, 0, 0}},
		{17370, [4]int64{635, 610, 25, 0}},
		{17595, [4]int64{659, 599, 60, 0}},
		{17596, [4]int64{660, 598, 62, 62}},
		{20691, [4]int64{1000, 445, 555, 555}},
		{250000, [4]int64{89024, 0, 89024, 89024}},
	} {
		gross, discount, net, collectible, err := scenarioData.IncomeTax.amounts(scenarioData.IncomeTax.Scenarios[0], trial.income)
		if got := [4]int64{gross, discount, net, collectible}; err != nil || got != trial.want {
			t.Errorf("revenu %d : %v, attendu %v, erreur %v", trial.income, got, trial.want, err)
		}
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, trial := range []struct {
		args map[string]any
		want map[string]any
	}{
		{map[string]any{"scenario": "impot-revenu", "mode": "parametres"}, map[string]any{
			"/resultats/0/date":              "2026-04-07",
			"/resultats/0/chiffres/1/valeur": "2025",
		}},
		{map[string]any{"scenario": "impot-revenu", "revenuNetImposableAnnuelEuros": 30000, "anneeRevenus": 2025}, map[string]any{
			"/resultats/0/chiffres/3/valeurCitable": "2 104 € par an",
			"/resultats/1/chiffres/3/valeurCitable": "2 165 € par an",
			"/resultats/2/chiffres/3/valeurCitable": "2 029 € par an",
			"/resultats/0/chiffres/3/periode":       "Impôt 2026 sur les revenus 2025",
		}},
		{map[string]any{"scenario": "impot-revenu", "revenuNetImposableAnnuelEuros": 30000, "anneeRevenus": 2026}, map[string]any{
			"/etat": "hors-perimetre", "/motif": "reference_hors_edition",
		}},
	} {
		response := runTool(h, scenarioTool, trial.args)
		var wire struct {
			Result struct {
				StructuredContent output
				IsError           bool
			}
		}
		if response.Code != 200 || json.Unmarshal(response.Body.Bytes(), &wire) != nil || wire.Result.IsError {
			t.Fatalf("scénario MCP %v : %d %s", trial.args, response.Code, response.Body.String())
		}
		expectComparisonFields(t, wire.Result.StructuredContent.Data, trial.want)
	}
	question := "Calcule l’impôt sur le revenu pour 30 000 euros de revenu net imposable."
	if _, handled, err := c.answerEconomicScenario(answerArgs{Question: question}, normalize(question)); handled || err != nil {
		t.Fatalf("la question libre est redirigée vers le simulateur : traité=%v, erreur=%v", handled, err)
	}
}
