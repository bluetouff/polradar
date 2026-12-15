package main

import (
	_ "embed"
	"encoding/json"
	"math"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
)

//go:embed municipal-terms.json
var municipalTerms []byte

type municipalVocabulary struct {
	Topics     map[string][]string
	Qualifiers map[string][]string
	Connectors string
}

var municipalLexicon = func() municipalVocabulary {
	var terms municipalVocabulary
	if err := json.Unmarshal(municipalTerms, &terms); err != nil {
		panic(err)
	}
	return terms
}()

func (d *territories) indexPlaces() {
	d.byPlace = make(map[string][]string, len(d.Names))
	for code, name := range d.Names {
		if communeCode.MatchString(code) {
			key := normalize(name)
			d.byPlace[key] = append(d.byPlace[key], code)
		}
	}
}

// Only accept complete place names. Remaining words must belong to the
// requested indicators or the grammar, so policy searches keep their scope.
func municipalQuery(query string) ([]string, []string) {
	text := " " + normalize(strings.ReplaceAll(query, "²", "2")) + " "
	var fields []string
	for _, key := range []string{"median", "poverty", "unemployment", "price", "debt", "revenue", "expenses", "accounts"} {
		found := false
		for _, phrase := range municipalLexicon.Topics[key] {
			token := " " + phrase + " "
			if strings.Contains(text, token) {
				text = strings.ReplaceAll(text, token, " ")
				found = true
			}
		}
		if found {
			// A qualifier only applies to its own indicator. In particular,
			// do not discard arbitrary age bands, years or population groups.
			for _, phrase := range municipalLexicon.Qualifiers[key] {
				text = strings.ReplaceAll(text, " "+phrase+" ", " ")
			}
			if key == "accounts" {
				fields = append(fields, "revenue", "expenses", "debt")
			} else {
				fields = append(fields, key)
			}
		}
	}
	if len(fields) == 0 {
		return nil, nil
	}
	words := strings.Fields(text)
	return fields, words
}

// A numeric suffix qualifies a name. Never infer a municipality from a
// department alone or let a conflicting identifier override an exact name.
func (d *territories) placeMatch(words []string, fuzzy bool) []string {
	start, end := 0, len(words)
	for start < end && answerHas(municipalLexicon.Connectors, words[start]) {
		start++
	}
	if start == end {
		return nil
	}
	for end > start && answerHas(municipalLexicon.Connectors, words[end-1]) {
		end--
	}
	code := strings.ToUpper(words[end-1])
	if end == start+1 && communeCode.MatchString(code) && d.Names[code] != "" {
		return []string{code}
	}
	filter := ""
	if end > start+1 && municipalQualifier.MatchString(code) {
		filter = code
		end--
		words = words[:end]
		for end > start && answerHas("departement department code insee", words[end-1]) {
			end--
			words = words[:end]
		}
		if end == start {
			return nil
		}
	}
	for size := len(words); size >= end-start; size-- {
		for i := max(0, end-size); i <= min(start, len(words)-size); i++ {
			parts := words[i : i+size]
			key := strings.Join(parts, " ")
			hits := d.byPlace[key]
			if len(hits) == 0 {
				switch parts[0] {
				case "au", "du":
					key = "le " + strings.Join(parts[1:], " ")
				case "aux", "des":
					key = "les " + strings.Join(parts[1:], " ")
				}
				hits = d.byPlace[key]
			}
			if len(hits) == 0 && fuzzy {
				hits = d.nearbyPlaces(key)
			}
			if len(hits) > 0 {
				if filter == "" {
					return hits
				}
				var qualified []string
				for _, hit := range hits {
					if strings.HasPrefix(hit, filter) {
						qualified = append(qualified, hit)
					}
				}
				return qualified
			}
		}
	}
	return nil
}

func (d *territories) resolvePlace(words []string) []string {
	return d.placeMatch(words, false)
}

type municipalReading struct {
	Values      record            `json:"commune"`
	Reference   record            `json:"departement"`
	Sources     map[string]string `json:"sources"`
	Definitions map[string]string `json:"definitions"`
	URL         string            `json:"url"`
}

func (c *snapshot) municipalData(d *territories, code string) (*municipalReading, error) {
	if d.Economy == nil {
		return nil, nil
	}
	if d.Economy.Version != 1 || !communeCode.MatchString(code) {
		return nil, invalidCorpus
	}
	area := code[:2]
	if strings.HasPrefix(code, "97") || strings.HasPrefix(code, "98") {
		area = code[:3]
	}
	path := "data/territoires/" + area + ".json"
	if _, covered := d.Economy.Departments[area]; !covered && len(area) == 3 && !slices.Contains([]string{"971", "972", "973", "974", "976"}, area) {
		// The voting directory also covers overseas collectivities outside this dataset.
		return nil, nil
	}
	if d.Economy.Departments[area] != "/"+path {
		return nil, invalidCorpus
	}
	var data struct {
		Department           string
		Geography            int
		Sources, Definitions map[string]string
		Communes             map[string]json.RawMessage
		Reference            record
	}
	if readData(filepath.Join(c.root, path), 256<<10, &data) != nil || data.Department != area || data.Geography != 2026 || data.Communes == nil || data.Reference == nil {
		return nil, invalidCorpus
	}
	raw, ok := data.Communes[code]
	if !ok {
		return nil, nil
	}
	var row record
	if json.Unmarshal(raw, &row) != nil || row == nil {
		return nil, invalidCorpus
	}
	for _, metric := range municipalMetrics {
		if data.Definitions[metric.key] == "" || answerDocumentURL(data.Sources[metric.source]) == "" {
			return nil, invalidCorpus
		}
	}
	if !validMunicipalValues(row) || !validMunicipalValues(data.Reference) {
		return nil, invalidCorpus
	}
	return &municipalReading{row, data.Reference, data.Sources, data.Definitions, site + "/" + path}, nil
}

type municipalMetric struct{ key, label, unit, period, basis, source, document string }

var municipalMetrics = []municipalMetric{
	{"median", "Niveau de vie médian", "€ par an et par unité de consommation", "2023", "Revenu disponible du ménage par unité de consommation", "income", "Insee · Filosofi"},
	{"poverty", "Taux de pauvreté", "%", "2023", "Seuil à 60 % du niveau de vie médian national", "income", "Insee · Filosofi"},
	{"unemployment", "Taux de chômage", "%", "2023", "Actifs de 15 à 64 ans au recensement", "work", "Insee · Recensement de la population"},
	{"price", "Prix de vente médian", "€/m²", "juillet 2021 à juin 2026", "Maisons et appartements", "price", "Statistiques DVF"},
	{"revenue", "Produits de fonctionnement", "€ par habitant", "2025", "Population de référence des comptes communaux", "accounts", "DGFiP · Comptes individuels des communes"},
	{"expenses", "Charges de fonctionnement", "€ par habitant", "2025", "Population de référence des comptes communaux", "accounts", "DGFiP · Comptes individuels des communes"},
	{"debt", "Dette au 31 décembre", "€ par habitant", "2025", "Population de référence des comptes communaux", "accounts", "DGFiP · Comptes individuels des communes"},
}

// Short searches such as "Ajaccio unemployment rate" lack a question word.
// Only use these hints after the municipal vocabulary has matched a field.
func englishMunicipalQuery(question string) bool {
	return answerHas(normalize(question), "income", "living standard", "standard of living", "poverty",
		"unemployment", "unemployed", "jobless", "joblessness", "price", "prices", "home value", "real estate",
		"square metre", "square meter", "square metres", "square meters", "debt", "indebtedness", "owe", "operating", "municipal accounts",
		"municipal finances", "city finances", "local finances")
}

// Localise only the generated metadata. The document name, passage and
// source identifier are shared with the French record.
func (m municipalMetric) english() municipalMetric {
	switch m.key {
	case "median":
		m.label = "Median living standard"
		m.unit = "€ per year per consumption unit"
		m.basis = "Disposable household income per consumption unit"
	case "poverty":
		m.label = "Poverty rate"
		m.basis = "Threshold set at 60% of the national median living standard"
	case "unemployment":
		m.label = "Unemployment rate"
		m.basis = "Economically active residents aged 15–64 at the census"
	case "price":
		m.label = "Median sale price"
		m.period = "July 2021 to June 2026"
		m.basis = "Houses and flats"
	case "revenue", "expenses", "debt":
		m.unit = "€ per resident"
		m.basis = "Reference population used in the municipal accounts"
		switch m.key {
		case "revenue":
			m.label = "Operating revenue"
		case "expenses":
			m.label = "Operating expenses"
		case "debt":
			m.label = "Outstanding debt at 31 December"
		}
	}
	return m
}

func (c *snapshot) municipalAnswer(fields, codes []string, d *territories, en bool) (documentaryAnswer, bool, error) {
	var result documentaryAnswer
	if len(codes) == 0 || d.Economy == nil {
		return result, false, nil
	}
	result = newDocumentaryAnswer("territoire")
	if en {
		result.fieldLanguage = "en"
		result.Title = englishAnswerTitles[result.Intent]
		result.Coverage.Scope = "Municipal data, subject to the coverage of each source"
		result.Links[0].Label = "Open local indicators"
	}
	if len(codes) > 1 {
		choices := slices.Clone(codes)
		slices.Sort(choices)
		prompt := "Plusieurs communes correspondent. Précisez le code Insee de la commune recherchée. "
		if en {
			prompt = "Several municipalities match. Specify the INSEE code of the municipality you mean. "
		}
		for i, id := range choices {
			choices[i] = d.Names[id] + " (" + id + ")"
		}
		result.describe("ambigu", "commune_a_preciser", prompt+strings.Join(choices, ", ")+".")
		return result, true, nil
	}
	code := codes[0]
	data, err := c.municipalData(d, code)
	if err != nil {
		return result, false, err
	}
	page := site + "/territoires/#commune=" + code
	result.Coverage.URL = page
	label := "Voir les données de la commune et du département"
	explanation := "Les périodes et les périmètres sont indiqués pour chaque chiffre."
	if en {
		label = "See the municipality and department figures"
		explanation = "Each figure includes its reference period and coverage."
	}
	result.Links = []answerLink{{label, page}}
	name := d.Names[code]
	item := newAnswerItem(code, name, page)
	var missing []string
	for _, metric := range municipalMetrics {
		if !slices.Contains(fields, metric.key) {
			continue
		}
		if data == nil {
			if en {
				missing = append(missing, metric.english().label+" unavailable")
			} else {
				missing = append(missing, metric.label+" indisponible")
			}
			continue
		}
		source := answerSource{ID: metric.source, Document: metric.document, URL: data.Sources[metric.source], Passage: name + " · code Insee " + code}
		item.addSource(source)
		fact, note := metric.read(data.Values, en)
		if note != "" {
			missing = append(missing, fact.Label+" · "+note)
			continue
		}
		fact.SourcePassage = source.Passage
		item.Facts = append(item.Facts, fact)
	}
	item.Summary = strings.Join(missing, ". ")
	result.Results = append(result.Results, item)
	result.finish(1, explanation)
	if len(missing) > 0 {
		result.describe("partiel", "releve_communal_incomplet", item.Summary)
	}
	return result, true, nil
}

func validMunicipalValues(row record) bool {
	var sales int
	for key, raw := range row {
		if (key == "poverty" || key == "median") && string(raw) == `"C"` || key == "sales" && string(raw) == `"boundary"` {
			continue
		}
		n, err := strconv.ParseFloat(string(raw), 64)
		if err != nil || math.IsNaN(n) || math.Abs(n) > 1e9 {
			return false
		}
		switch key {
		case "sales", "median", "price":
			if n < 0 || math.Trunc(n) != n {
				return false
			}
			if key == "sales" {
				sales = int(n)
			}
		case "poverty", "unemployment":
			if n < 0 || n > 100 {
				return false
			}
		case "debt", "revenue", "expenses":
		default:
			return false
		}
	}
	return row["price"] == nil || sales >= 5
}

func (m municipalMetric) read(row record, en bool) (answerFact, string) {
	if en {
		m = m.english()
	}
	text := func(fr, english string) string {
		if en {
			return english
		}
		return fr
	}
	f := answerFact{Label: m.label, Value: string(row[m.key]), Unit: m.unit, Period: m.period, Basis: m.basis, SourceID: m.source}
	if f.Value == `"C"` {
		return f, text("non diffusé (secret statistique ou fiscal)", "withheld for statistical or tax confidentiality")
	}
	if m.key == "price" {
		switch sales := string(row["sales"]); sales {
		case `"boundary"`:
			return f, text("code ou périmètre modifié sur la période", "municipal code or boundaries changed during this period")
		case "", "0":
			return f, text("aucune série de ventes disponible", "no sales data available")
		default:
			unit := text(" ventes de ", " sales from ")
			if sales == "1" {
				unit = text(" vente de ", " sale from ")
			}
			f.Condition = sales + unit + m.period
			if f.Value == "" {
				return f, f.Condition + text(" (minimum de cinq ventes pour publier un prix)", " (at least five sales required to publish a price)")
			}
		}
	}
	if f.Value == "" {
		return f, text("donnée indisponible", "data unavailable")
	}
	if m.key == "poverty" {
		switch f.Value {
		case "3", "3.0":
			f.Value = "≤ 3"
		case "97", "97.0":
			f.Value = "≥ 97"
		}
	}
	if en {
		value := f.Value
		if parts := answerNumberParts.FindStringSubmatch(value); parts != nil {
			value = groupedAnswerNumber(parts, ',', '.')
		}
		if f.Unit == "%" {
			f.ValeurCitable = value + "%"
		} else {
			f.ValeurCitable = "€" + value + strings.TrimPrefix(f.Unit, "€")
		}
	}
	return f, ""
}
