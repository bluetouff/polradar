package main

import (
	"fmt"
	"strconv"
)

const incomeTaxScenarioLimit int64 = 250_000

type incomeTaxScenarioData struct {
	Date                    string
	IncomeYear              int64
	TaxYear                 int64
	Label                   string
	MaxIncomeEuros          int64
	DiscountEuros           int64
	DiscountRateBasisPoints int64
	CollectionFloorEuros    int64
	Sources                 []string
	Scenarios               []incomeTaxVariant
}

type incomeTaxVariant struct {
	Key      string
	Title    string
	Detail   string
	Brackets []struct {
		UpperEuros  *int64
		RatePercent int64
	}
}

func (d incomeTaxScenarioData) answer(result *documentaryAnswer, args economicScenarioArgs) error {
	if !dayOK(d.Date) || d.Label == "" || d.IncomeYear < 1900 || d.IncomeYear > 2099 || d.TaxYear != d.IncomeYear+1 ||
		d.MaxIncomeEuros != incomeTaxScenarioLimit || d.DiscountEuros <= 0 || d.DiscountEuros > 10_000 ||
		d.DiscountRateBasisPoints <= 0 || d.DiscountRateBasisPoints > 10_000 ||
		d.CollectionFloorEuros <= 0 || d.CollectionFloorEuros > 10_000 || len(d.Sources) != 3 || len(d.Scenarios) != 3 {
		return invalidCorpus
	}
	sources := []answerSource{
		{ID: "impot-revenu-bareme", Document: "BOFiP · détermination de l’impôt brut", URL: answerDocumentURL(d.Sources[0]), Passage: "Barème en vigueur pour les revenus de l’année 2025"},
		{ID: "impot-revenu-decote", Document: "BOFiP · décote", URL: answerDocumentURL(d.Sources[1]), Passage: "Montant et taux de la décote pour une personne seule"},
		{ID: "impot-revenu-recouvrement", Document: "Code général des impôts · article 1657", URL: answerDocumentURL(d.Sources[2]), Passage: "Arrondi et seuil de mise en recouvrement, 1 et 1 bis"},
	}
	for _, source := range sources {
		if source.URL == "" {
			return invalidCorpus
		}
	}
	if args.IncomeYear != nil && *args.IncomeYear != d.IncomeYear {
		result.describe("hors-perimetre", "reference_hors_edition", "Cette édition utilise le barème de l’impôt 2026 sur les revenus 2025. Elle ne liquide pas l’impôt d’un autre millésime.")
		return nil
	}
	if args.Mode == scenarioParametersMode {
		item := newAnswerItem("impot-revenu-parametres", d.Label, result.Coverage.URL)
		item.Date, item.Kind = d.Date, "publication"
		item.Status = "Paramètres du scénario"
		item.Summary = "Une personne seule et une part fiscale. Comparaison du barème voté et de deux hypothèses sur les seuils. Hors réductions et crédits d’impôt, autres contributions, prestations et prélèvement à la source."
		item.Sources = sources
		item.Facts = []answerFact{
			{Label: "revenuNetImposableAnnuelEuros", Value: "0 à " + strconv.FormatInt(d.MaxIncomeEuros, 10), Unit: "€/an", Condition: "Euros entiers, après abattements éventuels", SourceID: sources[0].ID},
			{Label: "anneeRevenus", Value: strconv.FormatInt(d.IncomeYear, 10), Unit: "année", Condition: "Année des revenus utilisée par défaut", SourceID: sources[0].ID},
		}
		result.Results = append(result.Results, item)
		result.finish(1, "Paramètres publiés pour le simulateur de l’impôt sur le revenu de cette édition.")
		return nil
	}
	if args.IncomeEuros == nil {
		result.describe("partiel", "hypotheses_a_preciser", "Indiquez le revenu net imposable annuel d’une personne seule avec une part. Le mode paramètres précise la plage et l’année des revenus.")
		return nil
	}
	period := fmt.Sprintf("Impôt %d sur les revenus %d", d.TaxYear, d.IncomeYear)
	basis := fmt.Sprintf("%d € de revenu net imposable annuel · une personne seule, une part", *args.IncomeEuros)
	for i, variant := range d.Scenarios {
		if variant.Key != [...]string{"voted", "frozen", "indexed"}[i] || variant.Title == "" || variant.Detail == "" {
			return invalidCorpus
		}
		gross, discount, net, collectible, err := d.amounts(variant, *args.IncomeEuros)
		if err != nil {
			return err
		}
		item := newAnswerItem("impot-revenu-"+variant.Key, variant.Title, result.Coverage.URL)
		item.Date, item.Kind = d.Date, "publication"
		item.Status, item.Summary = "Hypothèse d’illustration", variant.Detail
		if variant.Key == "voted" {
			item.Status = "Barème en vigueur pour les revenus 2025"
		}
		item.Sources = sources
		calculation := answerSource{ID: "impot-revenu-calcul", Document: "Polradar · calcul de l’impôt", URL: result.Coverage.URL, Passage: variant.Title + " · " + variant.Detail}
		item.addSource(calculation)
		row := func(label string, value int64) answerFact {
			return answerFact{Label: label, Value: strconv.FormatInt(value, 10), Unit: "€/an", Period: period, Basis: basis, SourceID: calculation.ID}
		}
		item.Facts = []answerFact{row("Impôt brut", gross), row("Décote", discount), row("Impôt après décote", net), row("Impôt mis en recouvrement dans le modèle", collectible)}
		result.Results = append(result.Results, item)
	}
	result.finish(len(result.Results), "Résultats au même revenu pour une personne seule. La décote et le seuil de recouvrement du barème 2026 sont communs aux variantes. Crédits, réductions et retenues à la source hors calcul.")
	return nil
}

func (d incomeTaxScenarioData) amounts(variant incomeTaxVariant, income int64) (gross, discount, net, collectible int64, err error) {
	if len(variant.Brackets) != 5 {
		return 0, 0, 0, 0, invalidCorpus
	}
	var previous, cents int64
	for i, bracket := range variant.Brackets {
		ceiling := d.MaxIncomeEuros
		if bracket.UpperEuros != nil {
			ceiling = *bracket.UpperEuros
		}
		last := i == len(variant.Brackets)-1
		if last != (bracket.UpperEuros == nil) || ceiling <= previous || ceiling > d.MaxIncomeEuros || bracket.RatePercent < 0 || bracket.RatePercent > 100 {
			return 0, 0, 0, 0, invalidCorpus
		}
		cents += max(0, min(income, ceiling)-previous) * bracket.RatePercent
		previous = ceiling
	}
	gross = (cents + 50) / 100
	discount = min(gross, max(0, (d.DiscountEuros*10_000-gross*d.DiscountRateBasisPoints+5000)/10_000))
	net = gross - discount
	if net >= d.CollectionFloorEuros {
		collectible = net
	}
	return gross, discount, net, collectible, nil
}
