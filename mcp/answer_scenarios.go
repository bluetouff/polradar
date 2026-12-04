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

const (
	electricityScenarioPage = "/economie/simulateurs/electricite/"
	csgScenarioPage         = "/economie/scenarios/csg/"
	retirementScenarioPage  = "/comparer/retraites/"
)

type economicScenarioArgs struct {
	Scenario         string   `json:"scenario" jsonschema:"Scénario : electricite, csg ou retraites."`
	KVA              *int64   `json:"puissanceKva,omitempty" jsonschema:"Électricité : puissance du contrat, 6 ou 9 kVA."`
	KWh              *int64   `json:"consommationKwh,omitempty" jsonschema:"Électricité : consommation annuelle entière, de 0 à 1000000 kWh."`
	Transmission     *int64   `json:"transmissionPourcent,omitempty" jsonschema:"Électricité : part de la baisse de taxe transmise, de 0 à 100 %."`
	GrossCents       *int64   `json:"salaireBrutMensuelCentimes,omitempty" jsonschema:"CSG : un salaire mensuel brut du site, 200000, 300000, 400000 ou 500000 centimes."`
	Cohorts          []string `json:"cohortes,omitempty" jsonschema:"Retraites : un ou deux identifiants de cohorte publiés par le comparateur."`
	Candidate        string   `json:"candidat,omitempty" jsonschema:"Retraites : melenchon, philippe ou retailleau pour lire le programme correspondant."`
	Mode             string   `json:"mode,omitempty" jsonschema:"calcul par défaut. budget-annonce donne le chiffrage 2027 d’Équinoxe, sans profil de consommation."`
	ExpectedRevision string   `json:"expectedRevision,omitempty" jsonschema:"Révision du site attendue, si connue."`
	births           []string
	referenceYear    string
}

type economicScenarioData struct {
	Version      int
	SourceCommit string
	Electricite  electricityScenarioData
	CSG          csgScenarioData
	Retraites    retirementScenarioData
}

type electricityScenarioRate struct {
	Reference   int64
	Full        int64
	Denominator int64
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
	Date         string
	MaxAnnualKwh int64
	Tariff       string
	Budget       struct {
		Author        string
		Year          int
		GrossBillions float64
		NetBillions   float64
		Source        string
	}
	Profiles []struct {
		KVA         int64
		CentsPerMwh int64
		Rates       []electricityScenarioRate
	}
	Policies []struct {
		scenarioProof
		Author  string
		Measure string
		Label   string
		Status  string
	}
}

type csgScenarioAmount struct {
	Gross    int64
	Total    int64
	Deducted int64
}

type csgScenarioData struct {
	Year     int
	Payroll  string
	Policies []struct {
		Key     string
		Author  string
		Title   string
		Status  string
		Measure string
		Source  string
		Passage string
	}
	Profiles []struct {
		Reference csgScenarioAmount
		Attal     csgScenarioAmount
		Appel     csgScenarioAmount
	}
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
}

func (a economicScenarioArgs) valid() bool {
	if a.ExpectedRevision != "" && !commitID.MatchString(a.ExpectedRevision) ||
		a.Mode != "" && a.Mode != "calcul" && a.Mode != "budget-annonce" {
		return false
	}
	if a.KVA != nil && *a.KVA != 6 && *a.KVA != 9 ||
		a.KWh != nil && (*a.KWh < 0 || *a.KWh > 1_000_000) ||
		a.Transmission != nil && (*a.Transmission < 0 || *a.Transmission > 100) {
		return false
	}
	if a.GrossCents != nil && !slices.Contains([]int64{200000, 300000, 400000, 500000}, *a.GrossCents) ||
		len(a.Cohorts) > 2 || len(a.Cohorts) == 2 && a.Cohorts[0] == a.Cohorts[1] {
		return false
	}
	for _, cohort := range a.Cohorts {
		if !documentaryNodeID.MatchString(cohort) {
			return false
		}
	}
	electricityInputs := a.KVA != nil || a.KWh != nil || a.Transmission != nil
	switch a.Scenario {
	case "electricite":
		return a.GrossCents == nil && len(a.Cohorts) == 0 && a.Candidate == "" &&
			(a.Mode != "budget-annonce" || !electricityInputs)
	case "csg":
		return !electricityInputs && len(a.Cohorts) == 0 && a.Candidate == "" && a.Mode != "budget-annonce"
	case "retraites":
		return !electricityInputs && a.GrossCents == nil && a.Mode != "budget-annonce" &&
			slices.Contains([]string{"", "melenchon", "philippe", "retailleau"}, a.Candidate)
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
		result.describe("partiel", "hypotheses_a_preciser", "Indiquez la puissance (6 ou 9 kVA), la consommation annuelle en kWh et la part de la baisse transmise à la facture, entre 0 et 100 %.")
		return nil
	}
	if !dayOK(d.Date) || answerDocumentURL(d.Tariff) == "" || d.MaxAnnualKwh < *a.KWh ||
		len(d.Policies) == 0 || len(d.Policies) > answerLimit {
		return invalidCorpus
	}
	index := slices.IndexFunc(d.Profiles, func(p struct {
		KVA         int64
		CentsPerMwh int64
		Rates       []electricityScenarioRate
	}) bool {
		return p.KVA == *a.KVA
	})
	if index < 0 {
		return invalidCorpus
	}
	profile := d.Profiles[index]
	if profile.CentsPerMwh <= 0 || profile.CentsPerMwh > 1_000_000 || len(profile.Rates) != len(d.Policies) {
		return invalidCorpus
	}
	gross := (*a.KWh*profile.CentsPerMwh + 500) / 1000
	basis := fmt.Sprintf("%d kWh/an · %d kVA · %d %% de transmission · tarif du %s",
		*a.KWh, *a.KVA, *a.Transmission, d.Date)
	for i, policy := range d.Policies {
		rate := profile.Rates[i]
		if rate.Denominator <= 0 || rate.Denominator > 2_000_000 ||
			rate.Reference <= 0 || rate.Reference > 2_000_000_000 ||
			rate.Reference*1000 != profile.CentsPerMwh*rate.Denominator ||
			rate.Full < 0 || rate.Full > rate.Reference ||
			!documentaryNodeID.MatchString(policy.Measure) || policy.Author == "" || policy.Label == "" || policy.Status == "" {
			return invalidCorpus
		}
		denominator := rate.Denominator * 100
		transmission := *a.Transmission
		after := (*a.KWh*(rate.Reference*(100-transmission)+rate.Full*transmission) + denominator/2) / denominator
		item := newAnswerItem(policy.Measure, policy.Label, measureURL(policy.Measure, 0))
		item.Author, item.Status = policy.Author, policy.Status
		item.Summary = "Simulation mécanique à consommation constante, hors abonnement, chèque énergie et impôts de remplacement."
		item.addSource(policy.citation())
		if len(item.Sources) != 1 || policy.Passage == "" {
			return invalidCorpus
		}
		item.addSource(answerSource{ID: "cre-tarif-bleu", Document: "CRE · tarifs réglementés résidentiels", URL: d.Tariff, Passage: "Option Base, tarif du " + d.Date})
		item.addSource(answerSource{ID: calculation, Document: "Polradar · calcul de la facture", URL: result.Coverage.URL, Passage: "Économie annuelle TTC et méthode de calcul"})
		item.Facts = []answerFact{
			scenarioAmount("Consommation TTC de référence", gross, "€/an", "un an", basis, calculation),
			scenarioAmount("Consommation TTC après la baisse simulée", after, "€/an", "un an", basis, calculation),
			scenarioAmount("Gain mécanique avant effets de bord", gross-after, "€/an", "un an", basis, calculation),
		}
		result.Results = append(result.Results, item)
	}
	result.finish(len(result.Results), "Calcul au centime sur la part consommation TTC. Les montants sur une facture ne chiffrent pas le coût pour les finances publiques. À tarif identique, la variation en euros dépend de la consommation.")
	return nil
}

func (d csgScenarioData) answer(result *documentaryAnswer, gross *int64) error {
	const calculation = "polradar-csg-calcul"
	if gross == nil {
		result.describe("partiel", "hypotheses_a_preciser", "Indiquez un salaire brut mensuel du comparateur : 2 000 €, 3 000 €, 4 000 € ou 5 000 €. Un salaire net ne suffit pas pour choisir ce profil.")
		return nil
	}
	if d.Year <= 0 || answerDocumentURL(d.Payroll) == "" || len(d.Policies) != 2 {
		return invalidCorpus
	}
	for _, profile := range d.Profiles {
		if profile.Reference.Gross != *gross {
			continue
		}
		period := strconv.Itoa(d.Year)
		basis := scenarioCents(*gross) + " € bruts mensuels · douze paies identiques · hors primes et compléments"
		for _, policy := range d.Policies {
			relief := profile.Attal
			switch policy.Key {
			case "attal":
			case "appel":
				relief = profile.Appel
			default:
				return invalidCorpus
			}
			measureURL := answerPageURL(policy.Measure)
			if measureURL == "" || policy.Author == "" || policy.Title == "" || policy.Passage == "" ||
				policy.Status == "" || relief.Total <= 0 || relief.Total > profile.Reference.Total ||
				relief.Deducted <= 0 || relief.Deducted > relief.Total {
				return invalidCorpus
			}
			item := newAnswerItem("csg-"+policy.Key, policy.Title, measureURL)
			item.Author, item.Status = policy.Author, policy.Status
			item.Summary = "Scénario mécanique à brut inchangé. Le revenu imposable peut augmenter si la déductibilité reste inchangée. L’impôt supplémentaire éventuel dépend du foyer. CRDS et autres cotisations inchangées."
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
	return invalidCorpus
}

func scenarioAge(months int) string {
	age := fmt.Sprintf("%d ans", months/12)
	if months%12 != 0 {
		age += fmt.Sprintf(" et %d mois", months%12)
	}
	return age
}

func (d retirementScenarioData) answer(result *documentaryAnswer, a economicScenarioArgs) error {
	if len(a.births) != 0 {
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
	if len(a.Cohorts) == 0 && a.Candidate == "" {
		result.describe("partiel", "hypotheses_a_preciser", "Sélectionnez une génération du comparateur. Pour 1965, indiquez si la naissance se situe de janvier à mars ou d’avril à décembre.")
		return nil
	}
	if !dayOK(d.ReviewedOn) || !dayOK(d.EffectiveFrom) || len(d.LegalSources) < 2 ||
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
	if a.Candidate != "" {
		for _, programme := range d.Programmes {
			if programme.Candidate != a.Candidate {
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
		if !slices.ContainsFunc(result.Results, func(item answerItem) bool { return item.Status == "Objectif de campagne" }) {
			return invalidCorpus
		}
	}
	result.finish(len(result.Results), "Comparer un âge légal et un âge de taux plein demande de tenir compte de la génération, de la durée d’assurance et des conditions. Le montant individuel de pension dépend de la carrière.")
	return nil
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
		consumption := scenarioQuantity(a.Question, scenarioKWh, false)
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
	case answerHas(text, "csg") && (simulation ||
		answerHas(text, "gain", "mensuel", "mensuelle", "impot", "paie") && answerHas(text, "brut", "bruts")):
		args.Scenario = "csg"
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
	case (simulation || answerHas(text, "quel age", "age legal", "combien de trimestres", "taux plein", "duree d assurance")) &&
		(answerHas(text, "retraite", "retraites") || answerHas(text, "age legal") && answerHas(text, "trimestres", "duree d assurance")) &&
		answerHas(text, "ne", "nee", "nes", "nees", "naissance", "cohorte", "generation"):
		if answerHas(text, "fonction publique", "fonctionnaire", "militaire", "regime special", "carriere longue", "handicap", "inaptitude") {
			return documentaryAnswer{}, false, nil
		}
		args.Scenario = "retraites"
		args.births = scenarioBirths(text)
		if len(args.births) == 0 {
			return documentaryAnswer{}, false, nil
		}
		people := selectScenarioPeople(c, text)
		if len(people) > 1 || len(people) == 1 && !slices.Contains([]string{"melenchon", "philippe", "retailleau"}, people[0]) {
			return documentaryAnswer{}, false, nil
		}
		if len(people) == 1 {
			args.Candidate = people[0]
		}
		if !simulation && args.Candidate == "" && c.contract.major(economicScenarioCollection) == 0 && c.contract.major("droit") == dataMajor {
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
		otherPeriod := args.Scenario == "electricite" && scenarioEnergyOtherPeriod.MatchString(text) ||
			args.Scenario == "csg" && scenarioSalaryOtherPeriod.MatchString(normalize(strings.ReplaceAll(a.Question, "€", " euros ")))
		if otherPeriod {
			result := economicScenarioAnswer(args.Scenario)
			result.describe("partiel", "periode_incompatible", "Le scénario prend une consommation annuelle en kWh ou un salaire brut mensuel, selon le dispositif. Indiquez la valeur dans la période demandée.")
			return result, true, nil
		}
		if args.Scenario == "electricite" || args.Scenario == "csg" {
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
