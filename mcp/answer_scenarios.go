package main

import (
	"fmt"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

const economicScenarioCollection = "scenarios-economiques"
const economicScenarioExport = "/api/scenarios-economiques.json"
const scenarioParametersMode = "parametres"
const csgMaxGrossCents int64 = 1_602_000
const retirementScenarioResultLimit = 7
const electricityCombinationMode = "combinaison"
const electricityMaxAnnualKwh int64 = 1_000_000

var electricityPowers = [...]int64{3, 6, 9, 12, 15, 18, 24, 30, 36}

const (
	electricityScenarioPage = "/economie/simulateurs/electricite/"
	csgScenarioPage         = "/economie/scenarios/csg/"
	retirementScenarioPage  = "/comparer/retraites/"
	incomeTaxScenarioPage   = "/economie/scenarios/impot-revenu/"
)

type economicScenarioArgs struct {
	Scenario            string   `json:"scenario" jsonschema:"Scénario : electricite, csg, retraites ou impot-revenu."`
	KVA                 *int64   `json:"puissanceKva,omitempty" jsonschema:"Électricité : puissance souscrite, dans les puissances publiées pour l’option tarifaire."`
	KWh                 *int64   `json:"consommationKwh,omitempty" jsonschema:"Électricité : consommation annuelle entière, de 0 à 1000000 kWh."`
	OffPeakKWh          *int64   `json:"consommationHeuresCreusesKwh,omitempty" jsonschema:"Électricité : kWh annuels en heures creuses compris dans consommationKwh. Si renseigné, sélectionne l’option Heures pleines/Heures creuses."`
	IncludeSubscription *bool    `json:"inclureAbonnement,omitempty" jsonschema:"Électricité : ajouter l’abonnement annuel TTC de référence, identique avant et après la baisse simulée."`
	Transmission        *int64   `json:"transmissionPourcent,omitempty" jsonschema:"Électricité : part de la baisse de taxe transmise, de 0 à 100 %."`
	GrossCents          *int64   `json:"salaireBrutMensuelCentimes,omitempty" jsonschema:"CSG : salaire mensuel brut en centimes, sur douze paies identiques."`
	IncomeEuros         *int64   `json:"revenuNetImposableAnnuelEuros,omitempty" jsonschema:"Impôt sur le revenu : revenu net imposable annuel en euros entiers, pour une personne seule avec une part."`
	IncomeYear          *int64   `json:"anneeRevenus,omitempty" jsonschema:"Impôt sur le revenu : année des revenus, 2025 si omise."`
	Cohorts             []string `json:"cohortes,omitempty" jsonschema:"Retraites : un ou deux identifiants de cohorte publiés par le comparateur."`
	Candidate           string   `json:"candidat,omitempty" jsonschema:"Retraites : identifiant d’une candidature parmi les positions publiées par le comparateur. Exclusif avec candidats."`
	Candidates          []string `json:"candidats,omitempty" jsonschema:"Retraites : un ou deux identifiants de candidatures. Exclusif avec candidat."`
	Mode                string   `json:"mode,omitempty" jsonschema:"calcul par défaut. parametres décrit les entrées. Pour l’électricité, combinaison mêle deux mesures à titre illustratif et budget-annonce donne le chiffrage 2027 d’Équinoxe."`
	ExpectedRevision    string   `json:"expectedRevision,omitempty" jsonschema:"Révision du site attendue, si connue."`
	births              []string
	referenceYear       string
	departureYear       string
}

type economicScenarioData struct {
	Version      int
	SourceCommit string
	Electricite  electricityScenarioData
	CSG          csgScenarioData
	Retraites    retirementScenarioData
	IncomeTax    *incomeTaxScenarioData `json:"impotRevenu"`
}

type electricityScenarioRate struct {
	Reference   int64
	Full        int64
	Denominator int64
}

type electricityScenarioPrices struct {
	CentsPerMwh  int64
	Rates        []electricityScenarioRate
	CombinedRate *electricityScenarioRate
}

type electricityScenarioProfile struct {
	electricityScenarioPrices
	KVA                     int64
	AnnualSubscriptionCents *int64
	OffPeak                 *electricityScenarioPrices
}

type scenarioProof struct {
	Source   string
	Document string
	URL      string
	Passage  string
}

func (p scenarioProof) citation() answerSource {
	return answerSource{ID: p.Source, Document: p.Document, URL: answerDocumentURL(p.URL), Passage: p.Passage}
}

type electricityScenarioData struct {
	Date              string
	MaxAnnualKwh      int64
	Tariff            string
	PeakOffPeakTariff string
	LegalSources      struct{ VAT, Excise string }
	Budget            struct {
		Author        string
		Year          int
		GrossBillions float64
		NetBillions   float64
		Source        string
	}
	Profiles            []electricityScenarioProfile
	PeakOffPeakProfiles []electricityScenarioProfile
	Policies            []struct {
		scenarioProof
		Author    string
		Measure   string
		Label     string
		Status    string
		Revision  int
		ScopeNote string
	}
}

type csgScenarioAmount struct {
	Gross    int64
	Total    int64
	Deducted int64
}

type csgScenarioProfile struct {
	Reference csgScenarioAmount
	Attal     csgScenarioAmount
	Appel     csgScenarioAmount
}

type csgScenarioFormula struct {
	MaxGrossCents             int64
	BaseBasisPoints           int64
	DeductiblePermille        int64
	OtherPermille             int64
	AppelFirstLimitCents      int64
	AppelSecondLimitCents     int64
	AppelFirstReliefPermille  int64
	AppelSecondReliefPermille int64
}

type csgScenarioData struct {
	Year     int
	Date     string
	Payroll  string
	Formula  *csgScenarioFormula
	Policies []struct {
		Key     string
		Author  string
		Title   string
		Status  string
		Measure string
		Source  string
		Passage string
	}
	Profiles []csgScenarioProfile
}

type retirementScenarioCohort struct {
	ID        string
	Label     string
	BirthFrom string
	AgeMonths int
	Quarters  int
	URL       string
}

type retirementScenarioData struct {
	ReviewedOn         string
	EffectiveFrom      string
	AutomaticAgeMonths int
	LegalSources       []struct{ Label, URL string }
	Cohorts            []retirementScenarioCohort
	Programmes         []struct {
		Candidate string
		Name      string
		Note      string
		Timing    string
		VersionID string
		URL       string
		Values    []*struct {
			scenarioProof
			Text      string
			Condition string
		}
	}
	Targets []retirementScenarioTarget
}

type retirementScenarioTarget struct {
	Candidate string
	Name      string
	Scope     string
	VersionID string
	Title     string
	URL       string
	Source    string
	Document  string
	SourceURL string
	Passage   string
	Fields    []struct {
		Heading string
		Label   string
		Detail  string
		Textual bool
	}
}

func (a economicScenarioArgs) valid() bool {
	if a.ExpectedRevision != "" && !commitID.MatchString(a.ExpectedRevision) ||
		a.Mode != "" && a.Mode != "calcul" && a.Mode != "budget-annonce" && a.Mode != scenarioParametersMode && a.Mode != electricityCombinationMode {
		return false
	}
	if a.KVA != nil && !slices.Contains(electricityPowers[:], *a.KVA) ||
		a.KWh != nil && (*a.KWh < 0 || *a.KWh > electricityMaxAnnualKwh) ||
		a.OffPeakKWh != nil && (*a.OffPeakKWh < 0 || *a.OffPeakKWh > electricityMaxAnnualKwh || a.KWh != nil && *a.OffPeakKWh > *a.KWh) ||
		a.Transmission != nil && (*a.Transmission < 0 || *a.Transmission > 100) {
		return false
	}
	if a.GrossCents != nil && (*a.GrossCents < 0 || *a.GrossCents > csgMaxGrossCents) ||
		len(a.Cohorts) > 2 || len(a.Cohorts) == 2 && a.Cohorts[0] == a.Cohorts[1] ||
		len(a.Candidates) > 2 || len(a.Candidates) == 2 && a.Candidates[0] == a.Candidates[1] ||
		a.Candidate != "" && (len(a.Candidates) != 0 || !documentaryNodeID.MatchString(a.Candidate)) {
		return false
	}
	for _, cohort := range a.Cohorts {
		if !documentaryNodeID.MatchString(cohort) {
			return false
		}
	}
	for _, candidate := range a.Candidates {
		if !documentaryNodeID.MatchString(candidate) {
			return false
		}
	}
	electricityInputs := a.KVA != nil || a.KWh != nil || a.Transmission != nil || a.OffPeakKWh != nil || a.IncludeSubscription != nil
	incomeTaxInputs := a.IncomeEuros != nil || a.IncomeYear != nil
	retirementInputs := len(a.Cohorts) != 0 || len(a.Candidates) != 0 || a.Candidate != ""
	if a.Mode == scenarioParametersMode && (electricityInputs || a.GrossCents != nil || retirementInputs || incomeTaxInputs) {
		return false
	}
	switch a.Scenario {
	case "electricite":
		return a.GrossCents == nil && !retirementInputs && !incomeTaxInputs &&
			(a.Mode != "budget-annonce" || !electricityInputs)
	case "csg":
		return !electricityInputs && !retirementInputs && !incomeTaxInputs && a.Mode != "budget-annonce" && a.Mode != electricityCombinationMode
	case "retraites":
		return !electricityInputs && a.GrossCents == nil && !incomeTaxInputs && a.Mode != "budget-annonce" && a.Mode != electricityCombinationMode
	case "impot-revenu":
		return !electricityInputs && !retirementInputs && a.GrossCents == nil &&
			a.Mode != "budget-annonce" && a.Mode != electricityCombinationMode &&
			(a.IncomeEuros == nil || *a.IncomeEuros >= 0 && *a.IncomeEuros <= incomeTaxScenarioLimit) &&
			(a.IncomeYear == nil || *a.IncomeYear >= 1900 && *a.IncomeYear <= 2099)
	default:
		return false
	}
}

func economicScenarioAnswer(scenario string) documentaryAnswer {
	result := newDocumentaryAnswer("simulation")
	var page string
	switch scenario {
	case "electricite":
		result.Title = "Scénario sur la facture d’électricité"
		result.Coverage.Scope = "Tarif Bleu Base · France métropolitaine continentale · consommation seule"
		page = electricityScenarioPage
	case "csg":
		result.Title = "Scénario de CSG sur le salaire"
		result.Coverage.Scope = "Salarié du privé · barème 2026 · salaire brut mensuel sur douze paies identiques"
		page = csgScenarioPage
	case "retraites":
		result.Title = "Retraites par génération"
		result.Coverage.Scope = "Cas général du régime général · âge légal, trimestres et annulation de la décote"
		page = retirementScenarioPage
	case "impot-revenu":
		result.Title = "Impôt sur le revenu selon trois barèmes"
		result.Coverage.Scope = "Personne seule avec une part fiscale · revenu net imposable · hors crédits et réductions"
		page = incomeTaxScenarioPage
	}
	result.Coverage.URL = site + page
	result.Links = []answerLink{{"Vérifier sur le comparateur", result.Coverage.URL}}
	return result
}

func (c *snapshot) economicScenario(a economicScenarioArgs) (any, bool, error) {
	result, err := c.calculateEconomicScenario(a)
	if err != nil {
		return nil, false, err
	}
	return finalizeAnswer(result, "")
}

func (c *snapshot) economicScenarioData() (*economicScenarioData, error) {
	if c.contract.major(economicScenarioCollection) == 0 {
		return nil, nil
	}
	if err := c.contract.check(economicScenarioCollection); err != nil {
		return nil, err
	}
	var data economicScenarioData
	if readData(filepath.Join(c.root, "api", "scenarios-economiques.json"), 64<<10, &data) != nil ||
		data.Version != dataMajor || data.SourceCommit != c.commit {
		return nil, invalidCorpus
	}
	return &data, nil
}

func (c *snapshot) calculateEconomicScenario(a economicScenarioArgs) (documentaryAnswer, error) {
	if !a.valid() {
		return documentaryAnswer{}, errFilter
	}
	if err := c.checkRevision(a.ExpectedRevision); err != nil {
		return documentaryAnswer{}, err
	}
	result := economicScenarioAnswer(a.Scenario)
	data, err := c.economicScenarioData()
	if err != nil {
		return result, err
	}
	if data == nil {
		result.describe("partiel", "collection_indisponible", "Cette édition du corpus ne fournit pas le jeu de scénarios économiques au MCP. Le lien du comparateur permet de vérifier les hypothèses publiées.")
		return result, nil
	}
	if a.referenceYear != "" {
		var supported string
		switch a.Scenario {
		case "electricite":
			supported, _, _ = strings.Cut(data.Electricite.Date, "-")
		case "csg":
			supported = strconv.Itoa(data.CSG.Year)
		}
		if supported != a.referenceYear {
			result.describe("partiel", "reference_hors_edition", "Le tarif ou le barème demandé n’est pas celui du scénario publié. Le lien du scénario indique la référence retenue.")
			return result, nil
		}
	}
	result.Links = append(result.Links, answerLink{"Lire le jeu versionné", site + economicScenarioExport})
	if a.Scenario == "impot-revenu" {
		if data.IncomeTax == nil {
			result.describe("partiel", "scenario_absent_edition", "Cette édition ne publie pas les paramètres de l’impôt sur le revenu. Le simulateur Web indique le barème utilisé.")
			return result, nil
		}
		err = data.IncomeTax.answer(&result, a)
		return result, err
	}
	if a.Mode == scenarioParametersMode {
		data.describeParameters(&result, a.Scenario)
		return result, nil
	}
	switch a.Scenario {
	case "electricite":
		err = data.Electricite.answer(&result, a)
	case "csg":
		err = data.CSG.answer(&result, a.GrossCents)
	case "retraites":
		err = data.Retraites.answer(&result, a)
	}
	return result, err
}

func scenarioCents(cents int64) string {
	return fmt.Sprintf("%d.%02d", cents/100, cents%100)
}

func scenarioAmount(label string, cents int64, unit, period, basis, source string) answerFact {
	return answerFact{Label: label, Value: scenarioCents(cents), Unit: unit, Period: period, Basis: basis, SourceID: source}
}

func (d economicScenarioData) describeParameters(result *documentaryAnswer, scenario string) {
	const definition = "scenarios-economiques-definition"
	item := newAnswerItem(scenario+"-parametres", result.Title, result.Coverage.URL)
	item.Status = "Paramètres du scénario"
	item.addSource(answerSource{ID: definition, Document: "Polradar · scénarios versionnés", URL: site + economicScenarioExport, Passage: scenario})
	add := func(label, value, unit, condition string) {
		item.Facts = append(item.Facts, answerFact{Label: label, Value: value, Unit: unit, Condition: condition, SourceID: definition})
	}
	switch scenario {
	case "electricite":
		powers := make([]string, 0, len(d.Electricite.Profiles))
		for _, profile := range d.Electricite.Profiles {
			powers = append(powers, strconv.FormatInt(profile.KVA, 10))
		}
		item.Date = d.Electricite.Date
		item.Summary = "Le calcul applique la part de transmission choisie à consommation constante. Le mode combinaison recalcule la TVA à 5,5 % après l’accise à 12,04 €/MWh. Le mode budget-annonce donne séparément le chiffrage publié par Équinoxe. Chèque énergie et impôts de remplacement hors calcul."
		add("puissanceKva", strings.Join(powers, ", "), "kVA", "Puissance du contrat Base")
		add("consommationKwh", "0 à "+strconv.FormatInt(d.Electricite.MaxAnnualKwh, 10), "kWh/an", "Valeur entière")
		add("transmissionPourcent", "0 à 100", "%", "Valeur entière, part de baisse transmise à la facture")
		if len(d.Electricite.PeakOffPeakProfiles) > 0 {
			powers = powers[:0]
			for _, profile := range d.Electricite.PeakOffPeakProfiles {
				powers = append(powers, strconv.FormatInt(profile.KVA, 10))
			}
			add("consommationHeuresCreusesKwh", "0 à consommationKwh", "kWh/an", "Option Heures pleines/Heures creuses, puissances "+strings.Join(powers, ", ")+" kVA")
		}
		if slices.ContainsFunc(d.Electricite.Profiles, func(p electricityScenarioProfile) bool { return p.AnnualSubscriptionCents != nil }) {
			add("inclureAbonnement", "true ou false", "", "Ajouter l’abonnement annuel TTC inchangé")
		}
	case "csg":
		item.Date = d.CSG.Date
		item.Summary = "CSG du secteur privé sur douze paies identiques, au brut. Les taux s’appliquent à l’assiette du barème. Le calcul distingue le gain mécanique et le revenu imposable supplémentaire. Impôt du foyer, prestations, primes et autres cotisations exclus."
		if d.CSG.Formula == nil {
			profiles := make([]string, 0, len(d.CSG.Profiles))
			for _, profile := range d.CSG.Profiles {
				profiles = append(profiles, strconv.FormatInt(profile.Reference.Gross, 10))
			}
			add("salaireBrutMensuelCentimes", strings.Join(profiles, ", "), "centimes", "Profils publiés dans cette édition")
		} else {
			add("salaireBrutMensuelCentimes", "0 à "+strconv.FormatInt(d.CSG.Formula.MaxGrossCents, 10), "centimes", "Salaire brut mensuel, valeur entière")
		}
		add("Barème de cotisations", strconv.Itoa(d.CSG.Year), "", "Salarié du secteur privé")
	case "retraites":
		cohorts := make([]string, 0, len(d.Retraites.Cohorts))
		for _, cohort := range d.Retraites.Cohorts {
			cohorts = append(cohorts, cohort.ID)
		}
		programmes := make([]string, 0, len(d.Retraites.Programmes))
		for _, programme := range d.Retraites.Programmes {
			programmes = append(programmes, programme.Candidate)
		}
		for _, target := range d.Retraites.Targets {
			if !slices.Contains(programmes, target.Candidate) {
				programmes = append(programmes, target.Candidate)
			}
		}
		item.Date, item.Kind = d.Retraites.EffectiveFrom, "prise_effet_pension"
		item.Summary = "Règles du régime général par naissance et objectifs des programmes sélectionnés. Les propositions et le droit applicable sont donnés séparément. Le comparateur présente aussi les autres positions documentées. Carrière longue, pénibilité et montant de pension hors calcul."
		add("cohortes", strings.Join(cohorts, ", "), "", "Un ou deux identifiants distincts")
		add("candidat", strings.Join(programmes, ", "), "", "Programme comparé, facultatif")
		add("candidats", strings.Join(programmes, ", "), "", "Une ou deux candidatures distinctes, exclusif avec candidat")
	}
	result.Results = append(result.Results, item)
	result.finish(1, "Paramètres publiés pour cette édition. Utilisez le mode calcul pour obtenir les résultats du scénario.")
}

func (d electricityScenarioData) answer(result *documentaryAnswer, a economicScenarioArgs) error {
	const calculation = "polradar-electricite-calcul"
	if a.Mode == "budget-annonce" {
		budget := d.Budget
		url := answerDocumentURL(budget.Source)
		if url == "" || budget.Year <= 0 || budget.Author == "" || budget.GrossBillions <= 0 ||
			budget.NetBillions <= 0 || budget.NetBillions > budget.GrossBillions {
			return invalidCorpus
		}
		period := strconv.Itoa(budget.Year)
		item := newAnswerItem("electricite-budget-accise", "Coût annoncé de la baisse de l’accise", result.Coverage.URL)
		item.Author, item.Status = budget.Author, "Estimation interne du parti"
		item.Summary = "Le brut couvre les ménages et les entreprises. Le net tient compte d’un effet sur l’activité estimé par le parti."
		item.addSource(answerSource{ID: "equinoxe-budget-p47", Document: "Équinoxe · contre-budget 2027", URL: url, Passage: "Page 47 · annexe Pouvoir d’achat, poste Électricité"})
		item.Facts = []answerFact{
			{Label: "Coût brut annoncé", Value: strconv.FormatFloat(budget.GrossBillions, 'f', -1, 64), Unit: "Md€", Period: period, SourceID: "equinoxe-budget-p47"},
			{Label: "Coût net annoncé après effet sur l’activité", Value: strconv.FormatFloat(budget.NetBillions, 'f', -1, 64), Unit: "Md€", Period: period, SourceID: "equinoxe-budget-p47"},
		}
		result.Results = append(result.Results, item)
		result.finish(1, "Chiffrage publié par Équinoxe pour 2027. Le calcul sur une facture de ménage a un autre périmètre.")
		return nil
	}
	if a.KVA == nil || a.KWh == nil || a.Transmission == nil {
		result.describe("partiel", "hypotheses_a_preciser", "Indiquez la puissance, la consommation annuelle en kWh et la part de la baisse de taxe transmise, entre 0 et 100 %. Pour l’option Heures pleines/Heures creuses, indiquez aussi les kWh en heures creuses.")
		return nil
	}
	profiles, tariff, option := d.Profiles, d.Tariff, "Base"
	if a.OffPeakKWh != nil {
		profiles, tariff, option = d.PeakOffPeakProfiles, d.PeakOffPeakTariff, "Heures pleines/Heures creuses"
	}
	index := slices.IndexFunc(profiles, func(p electricityScenarioProfile) bool { return p.KVA == *a.KVA })
	if index < 0 {
		result.describe("hors-perimetre", "profil_absent_edition", "La puissance et l’option demandées ne figurent pas dans le barème de cette édition. Le mode paramètres indique les profils disponibles.")
		return nil
	}
	if !dayOK(d.Date) || answerDocumentURL(tariff) == "" || d.MaxAnnualKwh < *a.KWh || len(d.Policies) == 0 || len(d.Policies) > answerLimit {
		return invalidCorpus
	}
	profile := profiles[index]
	volumes := []electricityScenarioVolume{{kwh: *a.KWh, prices: profile.electricityScenarioPrices}}
	basis := fmt.Sprintf("%d kWh/an · %d kVA · %d %% de transmission · tarif du %s · %s",
		*a.KWh, *a.KVA, *a.Transmission, d.Date, option)
	if a.OffPeakKWh != nil {
		if profile.OffPeak == nil {
			return invalidCorpus
		}
		volumes[0].kwh -= *a.OffPeakKWh
		volumes = append(volumes, electricityScenarioVolume{kwh: *a.OffPeakKWh, prices: *profile.OffPeak})
		basis += fmt.Sprintf(" · %d kWh en heures creuses", *a.OffPeakKWh)
	}
	fixed := int64(0)
	includeSubscription := a.IncludeSubscription != nil && *a.IncludeSubscription
	if includeSubscription {
		if profile.AnnualSubscriptionCents == nil {
			result.describe("partiel", "abonnement_absent_edition", "Cette édition ne publie pas l’abonnement annuel TTC du profil sélectionné.")
			return nil
		}
		fixed = *profile.AnnualSubscriptionCents
		if fixed <= 0 || fixed > 1_000_000 {
			return invalidCorpus
		}
		basis += " · abonnement TTC inchangé"
	}
	result.Coverage.Scope = "Tarif Bleu " + option + " · France métropolitaine continentale · effet sur la consommation seule"
	if a.Mode == electricityCombinationMode && profile.CombinedRate == nil {
		result.describe("partiel", "combinaison_absente_edition", "Cette édition fournit les variantes isolées. Le lien du simulateur présente les hypothèses publiées.")
		return nil
	}
	combined := a.Mode == electricityCombinationMode
	count := len(d.Policies)
	if combined {
		count = 1
		if len(d.Policies) != 3 {
			return invalidCorpus
		}
	}
	for i := 0; i < count; i++ {
		gross, after, err := electricityScenarioBills(volumes, i, combined, *a.Transmission)
		if err != nil {
			return err
		}
		policy := d.Policies[i]
		item := newAnswerItem(policy.Measure, policy.Label, measureURL(policy.Measure, policy.Revision))
		item.Author, item.Status = policy.Author, policy.Status
		item.Summary = "Simulation mécanique à consommation constante, hors abonnement, chèque énergie et impôts de remplacement."
		if policy.ScopeNote != "" {
			item.Summary = policy.ScopeNote + " Consommation constante, hors chèque énergie et effets indirects."
		}
		item.addSource(policy.citation())
		if len(item.Sources) != 1 || policy.Passage == "" || !documentaryNodeID.MatchString(policy.Measure) || policy.Author == "" || policy.Label == "" || policy.Status == "" {
			return invalidCorpus
		}
		if combined {
			item.ID, item.Title, item.URL = "electricite-combinaison", "Accise à 12,04 €/MWh et TVA à 5,5 %", result.Coverage.URL
			item.Author, item.Status = "Polradar", "Illustration de calcul"
			item.Summary = "Association hypothétique de deux mesures distinctes. La TVA réduite s’applique après le changement d’accise. Le calcul conserve le même volume et exclut le chèque énergie, les impôts de remplacement et les effets indirects."
			item.addSource(d.Policies[2].citation())
			if len(item.Sources) != 2 || d.Policies[2].Passage == "" {
				return invalidCorpus
			}
		}
		label := "Consommation TTC"
		if includeSubscription {
			label = "Facture TTC avec abonnement inchangé"
			item.Summary += " Le total ajoute " + strings.ReplaceAll(scenarioCents(fixed), ".", ",") + " € par an d’abonnement TTC, identique dans les deux montants."
		}
		item.addSource(answerSource{ID: "cre-tarif-bleu", Document: "CRE · tarifs réglementés résidentiels", URL: tariff, Passage: "Option " + option + ", tarif du " + d.Date})
		item.addSource(answerSource{ID: calculation, Document: "Polradar · calcul de la facture", URL: result.Coverage.URL, Passage: "Économie annuelle TTC et méthode de calcul"})
		if url := answerDocumentURL(d.LegalSources.VAT); url != "" {
			item.addSource(answerSource{ID: "electricite-tva", Document: "Service Public · TVA sur l’électricité", URL: url, Passage: "Taux de TVA applicable à l’électricité"})
		}
		if url := answerDocumentURL(d.LegalSources.Excise); url != "" {
			item.addSource(answerSource{ID: "electricite-accise", Document: "CRE · évolution des tarifs réglementés", URL: url, Passage: "Accise de référence"})
		}
		item.Facts = []answerFact{
			scenarioAmount(label+" de référence", gross+fixed, "€/an", "un an", basis, calculation),
			scenarioAmount(label+" après la baisse simulée", after+fixed, "€/an", "un an", basis, calculation),
			scenarioAmount("Gain mécanique avant effets de bord", gross-after, "€/an", "un an", basis, calculation),
		}
		result.Results = append(result.Results, item)
	}
	result.finish(len(result.Results), "Calcul au centime sur la consommation TTC et, si demandé, abonnement de référence inchangé. Le calcul porte sur la facture du ménage. Le chiffrage des finances publiques relève du mode budget-annonce.")
	return nil
}

type electricityScenarioVolume struct {
	kwh    int64
	prices electricityScenarioPrices
}

func electricityScenarioBills(volumes []electricityScenarioVolume, policy int, combined bool, transmission int64) (gross, after int64, err error) {
	var denominator int64
	for _, volume := range volumes {
		var rate electricityScenarioRate
		if combined {
			if volume.prices.CombinedRate == nil {
				return 0, 0, invalidCorpus
			}
			rate = *volume.prices.CombinedRate
		} else {
			if len(volume.prices.Rates) <= policy {
				return 0, 0, invalidCorpus
			}
			rate = volume.prices.Rates[policy]
		}
		// With at most one million kWh in total, the weighted numerator stays below 3e18.
		if rate.Denominator <= 0 || rate.Denominator > 1_200_000_000 ||
			rate.Reference <= 0 || rate.Reference > 30_000_000_000 ||
			volume.prices.CentsPerMwh <= 0 || volume.prices.CentsPerMwh > 1_000_000 ||
			rate.Reference*1000 != volume.prices.CentsPerMwh*rate.Denominator ||
			rate.Full < 0 || rate.Full > rate.Reference ||
			denominator != 0 && denominator != rate.Denominator*100 {
			return 0, 0, invalidCorpus
		}
		denominator = rate.Denominator * 100
		gross += volume.kwh * rate.Reference * 100
		after += volume.kwh * (rate.Reference*(100-transmission) + rate.Full*transmission)
	}
	return (gross + denominator/2) / denominator, (after + denominator/2) / denominator, nil
}

func (f csgScenarioFormula) valid() bool {
	return f.MaxGrossCents == csgMaxGrossCents && f.BaseBasisPoints > 0 && f.BaseBasisPoints <= 10000 &&
		f.DeductiblePermille > 0 && f.OtherPermille > 0 && f.DeductiblePermille <= 1000 &&
		f.OtherPermille <= 1000-f.DeductiblePermille &&
		f.AppelFirstLimitCents > 0 && f.AppelSecondLimitCents > f.AppelFirstLimitCents &&
		f.AppelSecondLimitCents <= f.MaxGrossCents &&
		f.AppelFirstReliefPermille > 0 && f.AppelFirstReliefPermille <= 1000 &&
		f.AppelSecondReliefPermille > 0 && f.AppelSecondReliefPermille <= 1000
}

func (f csgScenarioFormula) profile(gross int64) csgScenarioProfile {
	amount := func(gross int64) csgScenarioAmount {
		base := (gross*f.BaseBasisPoints + 5000) / 10000
		deducted := (base*f.DeductiblePermille + 500) / 1000
		other := (base*f.OtherPermille + 500) / 1000
		return csgScenarioAmount{Gross: gross, Total: deducted + other, Deducted: deducted}
	}
	reference := amount(gross)
	first := min(gross, f.AppelFirstLimitCents)
	second := max(0, min(gross, f.AppelSecondLimitCents)-f.AppelFirstLimitCents)
	weightedGross := (first*f.AppelFirstReliefPermille + second*f.AppelSecondReliefPermille + 500) / 1000
	return csgScenarioProfile{Reference: reference, Attal: reference, Appel: amount(weightedGross)}
}

func (d csgScenarioData) answer(result *documentaryAnswer, gross *int64) error {
	const calculation = "polradar-csg-calcul"
	if d.Year <= 0 || answerDocumentURL(d.Payroll) == "" || len(d.Policies) != 2 || d.Formula != nil && !d.Formula.valid() {
		return invalidCorpus
	}
	if gross == nil {
		message := "Indiquez un salaire brut mensuel du comparateur : 2 000 €, 3 000 €, 4 000 € ou 5 000 €. Un salaire net ne suffit pas pour choisir ce profil."
		if d.Formula != nil {
			message = "Indiquez le salaire brut mensuel en euros ou en centimes selon l’interface, pour douze paies identiques. Un salaire net ne suffit pas. Le mode paramètres fournit les bornes."
		}
		result.describe("partiel", "hypotheses_a_preciser", message)
		return nil
	}
	var profile csgScenarioProfile
	if d.Formula == nil {
		index := slices.IndexFunc(d.Profiles, func(p csgScenarioProfile) bool { return p.Reference.Gross == *gross })
		if index < 0 {
			result.describe("hors-perimetre", "profil_absent_edition", "Cette édition fournit seulement les profils publiés du comparateur. Utilisez le mode paramètres pour les lister.")
			return nil
		}
		profile = d.Profiles[index]
	} else {
		profile = d.Formula.profile(*gross)
	}
	period := strconv.Itoa(d.Year)
	basis := scenarioCents(*gross) + " € bruts mensuels · douze paies identiques · hors primes et compléments"
	baseline := strings.ReplaceAll(scenarioCents(profile.Reference.Total), ".", ",")
	for _, policy := range d.Policies {
		var relief csgScenarioAmount
		switch policy.Key {
		case "attal":
			relief = profile.Attal
		case "appel":
			relief = profile.Appel
		default:
			return invalidCorpus
		}
		measureURL := answerPageURL(policy.Measure)
		if measureURL == "" || policy.Author == "" || policy.Title == "" || policy.Passage == "" ||
			policy.Status == "" || relief.Total < 0 || relief.Total > profile.Reference.Total ||
			relief.Deducted < 0 || relief.Deducted > relief.Total {
			return invalidCorpus
		}
		item := newAnswerItem("csg-"+policy.Key, policy.Title, measureURL)
		item.Author, item.Status = policy.Author, policy.Status
		item.Summary = "CSG actuelle dans ce profil : " + baseline + " € par mois. Scénario mécanique à brut inchangé. L’impôt supplémentaire éventuel et les effets sur les prestations dépendent du foyer. CRDS et autres cotisations inchangées."
		item.addSource(answerSource{ID: "csg-" + policy.Key + "-original", Document: policy.Author + " · " + policy.Title, URL: answerDocumentURL(policy.Source), Passage: policy.Passage})
		if len(item.Sources) != 1 {
			return invalidCorpus
		}
		item.addSource(answerSource{ID: "csg-regles-2026", Document: "Service Public · cotisations salariales", URL: d.Payroll, Passage: "Assiette et taux de CSG"})
		item.addSource(answerSource{ID: calculation, Document: "Polradar · scénarios de CSG", URL: result.Coverage.URL, Passage: "Gain mensuel avant impôt et sources du calcul"})
		item.Facts = []answerFact{
			scenarioAmount("Gain mécanique avant impôt sur le revenu", relief.Total, "€/mois", period, basis, calculation),
			scenarioAmount("Hausse du revenu imposable à déductibilité inchangée", relief.Deducted, "€/mois", period, basis, calculation),
		}
		result.Results = append(result.Results, item)
	}
	result.finish(len(result.Results), "Variantes distinctes à partir du même salaire brut. Les chiffres de campagne pour un salaire net ou d’autres prélèvements ont un autre périmètre.")
	return nil
}

func scenarioAge(months int) string {
	age := fmt.Sprintf("%d ans", months/12)
	if months%12 != 0 {
		age += fmt.Sprintf(" et %d mois", months%12)
	}
	return age
}

func (d retirementScenarioData) answer(result *documentaryAnswer, a economicScenarioArgs) error {
	if !dayOK(d.EffectiveFrom) {
		return invalidCorpus
	}
	if a.departureYear != "" && a.departureYear+"-01-01" < d.EffectiveFrom {
		if a.departureYear+"-12-31" < d.EffectiveFrom {
			result.describe("hors-perimetre", "depart_anterieur_a_la_grille", "La date demandée précède la prise d’effet de la grille publiée.")
		} else {
			result.describe("ambigu", "date_effet_a_preciser", "L’année demandée recouvre plusieurs régimes. Précisez la date de prise d’effet de la pension.")
		}
		return nil
	}
	if len(a.births) != 0 {
		if len(a.births) == 1 && len(a.births[0]) == 4 && len(a.Candidates) == 0 && a.Candidate == "" {
			result.Title = "Retraite des personnes nées en " + a.births[0]
		}
		for _, birth := range a.births {
			cohort := d.cohortForBirth(birth)
			if cohort == "" {
				result.describe("ambigu", "cohorte_a_preciser", "Précisez le mois et l’année de naissance ou choisissez une cohorte publiée dans le comparateur.")
				return nil
			}
			if !slices.Contains(a.Cohorts, cohort) {
				a.Cohorts = append(a.Cohorts, cohort)
			}
		}
	}
	if len(a.Cohorts) == 0 && a.Candidate == "" && len(a.Candidates) == 0 {
		result.describe("partiel", "hypotheses_a_preciser", "Sélectionnez une génération du comparateur. Pour 1965, indiquez si la naissance se situe de janvier à mars ou d’avril à décembre.")
		return nil
	}
	if !dayOK(d.ReviewedOn) || len(d.LegalSources) < 2 ||
		d.AutomaticAgeMonths < 60*12 || d.AutomaticAgeMonths > 70*12 {
		return invalidCorpus
	}
	for _, id := range a.Cohorts {
		index := slices.IndexFunc(d.Cohorts, func(cohort retirementScenarioCohort) bool { return cohort.ID == id })
		if index < 0 {
			return errFilter
		}
		cohort := d.Cohorts[index]
		if cohort.AgeMonths < 60*12 || cohort.AgeMonths > d.AutomaticAgeMonths ||
			cohort.Quarters <= 0 || cohort.Label == "" || answerPageURL(cohort.URL) == "" {
			return invalidCorpus
		}
		item := newAnswerItem("retraite-"+cohort.ID, cohort.Label, answerPageURL(cohort.URL))
		item.Author, item.Status = "Droit en vigueur", "Règle générale"
		item.Date, item.Kind = d.EffectiveFrom, "prise_effet_pension"
		item.Summary = "Règles pour les pensions prenant effet à compter de cette date, hors départ anticipé et régimes particuliers. L’annulation de la décote laisse subsister une proratisation du montant de pension en cas de durée incomplète."
		for i, source := range d.LegalSources[:2] {
			item.addSource(answerSource{ID: fmt.Sprintf("retraite-code-%d", i+1), Document: source.Label, URL: answerDocumentURL(source.URL), Passage: source.Label, Consultation: d.ReviewedOn})
		}
		if len(item.Sources) != 2 {
			return invalidCorpus
		}
		item.Facts = []answerFact{
			{Label: "Âge légal", Value: scenarioAge(cohort.AgeMonths), Basis: cohort.Label, SourceID: "retraite-code-1"},
			{Label: "Durée requise pour le taux plein", Value: strconv.Itoa(cohort.Quarters), Unit: "trimestres", Basis: cohort.Label, SourceID: "retraite-code-1"},
			{Label: "Âge d’annulation de la décote", Value: scenarioAge(d.AutomaticAgeMonths), Basis: cohort.Label, SourceID: "retraite-code-2"},
		}
		result.Results = append(result.Results, item)
	}
	selected := a.Candidates
	if a.Candidate != "" {
		selected = []string{a.Candidate}
	}
	for _, candidate := range selected {
		before := len(result.Results)
		for _, programme := range d.Programmes {
			if programme.Candidate != candidate {
				continue
			}
			if len(programme.Values) != 3 || !documentaryNodeID.MatchString(programme.VersionID) || programme.Name == "" || answerPageURL(programme.URL) == "" {
				return invalidCorpus
			}
			item := newAnswerItem("retraite-programme-"+programme.Candidate, "Programme · "+programme.Name, answerPageURL(programme.URL))
			item.Author, item.Status, item.Version = programme.Name, "Objectif de campagne", programme.VersionID
			item.Summary = strings.TrimSpace(programme.Note + " " + programme.Timing)
			for i, fact := range programme.Values {
				if fact == nil {
					continue
				}
				source := fact.citation()
				if source.ID == "" || source.URL == "" || source.Document == "" || source.Passage == "" || fact.Text == "" {
					return invalidCorpus
				}
				item.addSource(source)
				item.Facts = append(item.Facts, answerFact{Label: []string{"Âge de départ proposé", "Durée de cotisation proposée", "Âge d’annulation de la décote proposé"}[i],
					Value: fact.Text, Condition: fact.Condition, SourceID: source.ID, URLSource: source.URL})
			}
			if len(item.Facts) == 0 {
				return invalidCorpus
			}
			result.Results = append(result.Results, item)
			break
		}
		if len(result.Results) == before {
			for _, target := range d.Targets {
				if target.Candidate != candidate {
					continue
				}
				item, err := target.answerItem()
				if err != nil {
					return err
				}
				result.Results = append(result.Results, item)
			}
		}
		if len(result.Results) == before {
			return errFilter
		}
	}
	total := len(result.Results)
	if total > retirementScenarioResultLimit {
		result.Results = result.Results[:retirementScenarioResultLimit]
	}
	result.Coverage.Limit = max(result.Coverage.Limit, len(result.Results))
	result.finish(total, "Comparer un âge légal et un âge de taux plein demande de tenir compte de la génération, de la durée d’assurance et des conditions. Le montant individuel de pension dépend de la carrière.")
	return nil
}

func (t retirementScenarioTarget) answerItem() (answerItem, error) {
	url := answerPageURL(t.URL)
	source := answerDocumentURL(t.SourceURL)
	if url == "" || source == "" || !documentaryNodeID.MatchString(t.VersionID) || t.Title == "" ||
		t.Name == "" || t.Scope == "" || t.Passage == "" || !documentaryNodeID.MatchString(t.Source) || t.Document == "" || len(t.Fields) == 0 {
		return answerItem{}, invalidCorpus
	}
	item := newAnswerItem(t.VersionID, t.Title, url)
	item.Person, item.Author, item.Status, item.Version = t.Candidate, t.Name, "Objectif de campagne · "+t.Scope, t.VersionID
	item.addSource(answerSource{ID: t.Source, Document: t.Document, URL: source, Passage: t.Passage})
	var details []string
	for _, field := range t.Fields {
		if field.Textual {
			details = append(details, strings.TrimSpace(field.Label+" "+field.Detail))
			continue
		}
		item.Facts = append(item.Facts, answerFact{Label: field.Heading, Value: field.Label, Condition: field.Detail, SourceID: t.Source, URLSource: source})
	}
	item.Summary = strings.Join(details, " ")
	return item, nil
}

func (d retirementScenarioData) cohortForBirth(birth string) string {
	find := func(month string) string {
		for i := len(d.Cohorts) - 1; i >= 0; i-- {
			if month >= d.Cohorts[i].BirthFrom && strings.Contains(d.Cohorts[i].BirthFrom, "-") {
				return d.Cohorts[i].ID
			}
		}
		return ""
	}
	if len(birth) == 4 {
		first, last := find(birth+"-01"), find(birth+"-12")
		if first == last {
			return first
		}
		return ""
	}
	return find(birth)
}

var (
	scenarioYear              = regexp.MustCompile(`\b(?:19[6-9][0-9]|20[0-9]{2})\b`)
	scenarioBorn              = regexp.MustCompile(`\b(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)(?: (19[6-9][0-9]|20[0-9]{2}))?\b`)
	scenarioEnergyOtherPeriod = regexp.MustCompile(`\bkwh (?:(?:(?:par|chaque|sur) )?(?:(?:[0-9]+ )?(?:jours?|semaines?|mois|trimestres?|semestres?)|journaliers?|hebdomadaires?|mensuels?|trimestriels?|semestriels?)|sur (?:[2-9]|[1-9][0-9]+|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|plusieurs) ans)\b`)
	scenarioSalaryOtherPeriod = regexp.MustCompile(`\b(?:bruts?|euros?|centimes?|salaire) (?:(?:par|chaque|sur) )?(?:(?:[0-9]+ )?(?:ans?|annees?|jours?|semaines?|trimestres?|semestres?)|annuels?|journaliers?|hebdomadaires?|trimestriels?|semestriels?)\b`)
	scenarioReferenceYear     = regexp.MustCompile(`\b(?:tarif|bareme|reference)(?: (?:bleu|de reference|de csg))?(?: de| du)? (20[0-9]{2})\b`)
	scenarioOffPeakUnit       = regexp.MustCompile(`(?i)kwh[\p{Zs}]+(?:en[\p{Zs}]+)?(?:heures[\p{Zs}]+creuses|hc)\b`)
	scenarioPeakUnit          = regexp.MustCompile(`(?i)kwh[\p{Zs}]+(?:en[\p{Zs}]+)?(?:heures[\p{Zs}]+pleines|hp)\b`)
	scenarioElectricityMonth  = regexp.MustCompile(`\b(?:tarif|bareme)(?: bleu)?(?: de| du)? (?:[0-9]{1,2}(?:er)? )?(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre) (20[0-9]{2})\b`)
)

func scenarioBirths(text string) []string {
	years := slices.Compact(scenarioYear.FindAllString(text, -1))
	if len(years) == 0 || len(years) > 2 {
		return nil
	}
	births := []string{}
	for _, match := range scenarioBorn.FindAllStringSubmatch(text, -1) {
		year := match[2]
		if year == "" {
			if len(years) != 1 {
				return nil
			}
			year = years[0]
		}
		month := slices.Index(answerMonths, match[1]) + 1
		if month == 0 {
			return nil
		}
		birth := year + fmt.Sprintf("-%02d", month)
		if !slices.Contains(births, birth) {
			births = append(births, birth)
		}
	}
	if len(births) > 2 {
		return nil
	}
	if len(births) > 0 {
		return births
	}
	return years
}

// Run only for explicit scenario questions. A proposal lookup or a question
// about a different person's policy still uses the documentary router.
func (c *snapshot) answerEconomicScenario(a answerArgs, text string) (documentaryAnswer, bool, error) {
	var args economicScenarioArgs
	args.ExpectedRevision = a.ExpectedRevision
	var authors []string
	var quantities []scenarioQuantityResult
	var incompatibleUnit bool
	simulation := answerHas(text, "simule", "simuler", "simulation", "calculer", "scenarios economiques")
	switch {
	case answerHas(text, "equinoxe") && answerHas(text, "accise") && answerHas(text, "electricite") &&
		answerHas(text, "cout brut", "cout net", "cout public", "cout budgetaire", "cout pour l etat", "finances publiques"):
		years := scenarioYear.FindAllString(text, -1)
		if slices.ContainsFunc(years, func(year string) bool { return year != "2027" }) {
			return documentaryAnswer{}, false, nil
		}
		args.Scenario, args.Mode = "electricite", "budget-annonce"
	case answerHas(text, "electricite", "facture") && (simulation ||
		answerHas(text, "kwh") && answerHas(text, "gain", "economie", "economies", "baisse", "repercussion", "transmission", "tva", "accise")):
		args.Scenario = "electricite"
		power := scenarioQuantity(a.Question, scenarioKVA, false)
		consumption := scenarioQuantity(scenarioOffPeakUnit.ReplaceAllString(a.Question, "heures creuses"), scenarioKWh, false)
		if answerHas(text, "heures creuses", "kwh hc", "kwh hp") {
			offPeak := scenarioQuantity(a.Question, scenarioOffPeakUnit, false)
			if offPeak.state == scenarioQuantityAbsent || scenarioPeakUnit.MatchString(a.Question) {
				result := economicScenarioAnswer(args.Scenario)
				result.describe("partiel", "repartition_a_preciser", "Indiquez le total annuel en kWh et, séparément, les kWh en heures creuses inclus dans ce total.")
				return result, true, nil
			}
			args.OffPeakKWh = offPeak.valuePtr()
			quantities = append(quantities, offPeak)
		}
		args.KVA, args.KWh = power.valuePtr(), consumption.valuePtr()
		quantities = append(quantities, power, consumption)
		incompatibleUnit = scenarioQuantity(a.Question, scenarioOtherEnergyUnit, false).state != scenarioQuantityAbsent
		if answerHas(text, "transmission", "transmise", "transmis", "repercussion", "repercutee", "repercute") {
			transmission := scenarioQuantity(a.Question, scenarioPercent, false)
			args.Transmission = transmission.valuePtr()
			quantities = append(quantities, transmission)
		}
		for _, person := range selectScenarioPeople(c, text) {
			switch person {
			case "lepen":
				authors = append(authors, "Marine Le Pen")
			case "labib":
				authors = append(authors, "Selma Labib")
			case "mikolajczak":
				authors = append(authors, "Équinoxe")
			default:
				return documentaryAnswer{}, false, nil
			}
		}
		if answerHas(text, "equinoxe") && !slices.Contains(authors, "Équinoxe") {
			authors = append(authors, "Équinoxe")
		}
		if answerHas(text, "avec abonnement", "abonnement compris", "abonnement inclus", "en incluant l abonnement") {
			include := true
			args.IncludeSubscription = &include
		}
		if answerHas(text, "accise") && answerHas(text, "tva") && answerHas(text, "combinaison", "combiner", "combine", "cumul", "cumuler", "cumule") {
			if slices.Contains(authors, "Selma Labib") || answerHas(text, "suppression de la tva", "sans tva") {
				result := economicScenarioAnswer(args.Scenario)
				result.describe("hors-perimetre", "combinaison_non_publiee", "L’illustration publiée associe l’accise proposée par Équinoxe et la TVA à 5,5 % de l’amendement de Marine Le Pen.")
				return result, true, nil
			}
			args.Mode = electricityCombinationMode
			authors = nil
		}
	case answerHas(text, "csg") && (simulation ||
		answerHas(text, "gain", "mensuel", "mensuelle", "impot", "paie") && answerHas(text, "brut", "bruts")):
		args.Scenario = "csg"
		if answerHas(text, "salaire variable", "salaires variables", "paie variable", "treizieme mois", "13e mois", "13eme mois", "avec prime", "plus une prime") {
			result := economicScenarioAnswer(args.Scenario)
			result.describe("hors-perimetre", "paie_variable_hors_perimetre", "Le calcul couvre douze paies identiques sans prime ni complément. Il ne lisse pas des paies variables sur l’année.")
			return result, true, nil
		}
		gross := scenarioQuantity(a.Question, scenarioGross, true)
		if gross.state == scenarioQuantityAbsent && answerHas(text, "brut", "bruts") && !answerHas(text, "net", "nets") {
			gross = scenarioQuantity(a.Question, scenarioEuro, true)
		}
		args.GrossCents = gross.valuePtr()
		quantities = append(quantities, gross)
		incompatibleUnit = scenarioQuantity(a.Question, scenarioOtherMoneyUnit, true).state != scenarioQuantityAbsent ||
			scenarioOtherMoneyPrefix.MatchString(a.Question)
		for _, person := range selectScenarioPeople(c, text) {
			switch person {
			case "attal":
				authors = append(authors, "Gabriel Attal")
			case "saforcada":
				authors = append(authors, "L’Appel au Peuple")
			default:
				return documentaryAnswer{}, false, nil
			}
		}
		if answerHas(text, "appel au peuple") && !slices.Contains(authors, "L’Appel au Peuple") {
			authors = append(authors, "L’Appel au Peuple")
		}
	case shortRetirementQuery(a.Question, text) ||
		(simulation || answerHas(text, "quel age", "age legal", "combien de trimestres", "taux plein", "duree d assurance")) &&
			(answerHas(text, "retraite", "retraites") || answerHas(text, "age legal") && answerHas(text, "trimestres", "duree d assurance")) &&
			answerHas(text, "ne", "nee", "nes", "nees", "naissance", "cohorte", "generation"):
		if answerHas(text, "fonction publique", "fonctionnaire", "militaire", "regime special", "carriere longue", "handicap", "inaptitude") {
			return documentaryAnswer{}, false, nil
		}
		args.Scenario = "retraites"
		departures := legacyRetirementDeparture.FindAllStringSubmatch(text, -1)
		if len(departures) != 0 {
			if len(departures) > 1 {
				result := economicScenarioAnswer(args.Scenario)
				result.describe("ambigu", "date_effet_a_preciser", "Indiquez une seule année de prise d’effet de la pension pour ce calcul.")
				return result, true, nil
			}
			args.departureYear = departures[0][1]
		} else if answerHas(text, "depart le", "partir le", "pension prenant effet", "avant la reforme") {
			result := economicScenarioAnswer(args.Scenario)
			result.describe("ambigu", "date_effet_a_preciser", "Le calcul par génération accepte une année de prise d’effet. Ouvrez la grille publiée pour vérifier sa date de début d’application.")
			return result, true, nil
		}
		args.births = scenarioBirths(legacyRetirementDeparture.ReplaceAllString(text, " "))
		if len(args.births) == 0 {
			return documentaryAnswer{}, false, nil
		}
		people := selectScenarioPeople(c, text)
		if len(people) > 2 || outsideFrenchScope(text) {
			return documentaryAnswer{}, false, nil
		}
		args.Candidates = people
		if !simulation && len(people) == 0 && c.contract.major(economicScenarioCollection) == 0 && c.contract.major("droit") == dataMajor {
			return c.answerLegacyRetirementLaw(a.Question, text)
		}
	default:
		return documentaryAnswer{}, false, nil
	}
	if args.Mode != "budget-annonce" {
		for _, quantity := range quantities {
			var state, reason, message string
			switch quantity.state {
			case scenarioQuantityAmbiguous:
				state, reason = "ambigu", "quantite_a_preciser"
				message = "Indiquez une seule valeur par paramètre. Séparez les milliers par des espaces et les centimes par une virgule."
			case scenarioQuantityInvalid:
				state, reason = "partiel", "quantite_invalide"
				message = "Vérifiez la notation du nombre. Indiquez une valeur entière pour les kVA, les kWh et le pourcentage, ou un salaire brut mensuel en euros et centimes."
			case scenarioQuantityOutside:
				state, reason = "hors-perimetre", "hypotheses_hors_plage"
				message = "Les paramètres indiqués sortent du périmètre calculé. Le comparateur donne les profils et les limites disponibles."
			default:
				continue
			}
			result := economicScenarioAnswer(args.Scenario)
			result.describe(state, reason, message)
			return result, true, nil
		}
		if incompatibleUnit {
			result := economicScenarioAnswer(args.Scenario)
			result.describe("hors-perimetre", "unite_incompatible", "Indiquez le profil dans les unités du scénario : kVA, kWh et pourcentage pour l’électricité, ou euros bruts mensuels pour la CSG.")
			return result, true, nil
		}
		electricityPeriodText := normalize(scenarioOffPeakUnit.ReplaceAllString(a.Question, "kWh"))
		otherPeriod := args.Scenario == "electricite" && scenarioEnergyOtherPeriod.MatchString(electricityPeriodText) ||
			args.Scenario == "csg" && scenarioSalaryOtherPeriod.MatchString(normalize(strings.ReplaceAll(a.Question, "€", " euros ")))
		if otherPeriod {
			result := economicScenarioAnswer(args.Scenario)
			result.describe("partiel", "periode_incompatible", "Le scénario prend une consommation annuelle en kWh ou un salaire brut mensuel, selon le dispositif. Indiquez la valeur dans la période demandée.")
			return result, true, nil
		}
		if args.Scenario == "electricite" || args.Scenario == "csg" {
			if args.Scenario == "electricite" {
				for _, match := range scenarioElectricityMonth.FindAllStringSubmatch(text, -1) {
					if match[1] != "aout" {
						result := economicScenarioAnswer(args.Scenario)
						result.describe("partiel", "reference_hors_edition", "La simulation s’appuie sur le barème CRE du 1er août 2026. Le lien du scénario donne la période et les sources de référence.")
						return result, true, nil
					}
					args.referenceYear = match[2]
				}
			}
			for _, match := range scenarioReferenceYear.FindAllStringSubmatch(text, -1) {
				if args.referenceYear == "" || args.referenceYear == match[1] {
					args.referenceYear = match[1]
					continue
				}
				result := economicScenarioAnswer(args.Scenario)
				result.describe("ambigu", "reference_a_preciser", "Indiquez une seule année de tarif ou de barème de référence.")
				return result, true, nil
			}
		}
	}
	if !args.valid() {
		result := economicScenarioAnswer(args.Scenario)
		result.describe("hors-perimetre", "hypotheses_hors_plage", "Les paramètres indiqués sortent du périmètre calculé. Le comparateur donne les profils et les limites disponibles.")
		return result, true, nil
	}
	result, err := c.calculateEconomicScenario(args)
	if err == errFilter && args.Scenario == "retraites" && len(args.Candidates) != 0 {
		return documentaryAnswer{}, false, nil
	}
	if err != nil {
		return result, true, err
	}
	if len(authors) != 0 && len(result.Results) != 0 {
		result.Results = slices.DeleteFunc(result.Results, func(item answerItem) bool {
			return !slices.Contains(authors, item.Author)
		})
		count := len(result.Results)
		result.Coverage.Total = &count
	}
	result.bindFactCitations()
	return result, true, nil
}

func selectScenarioPeople(c *snapshot, text string) []string {
	people, _ := c.answerCandidates(text)
	ids := make([]string, len(people))
	for i, person := range people {
		ids[i] = person.ID
	}
	return ids
}
