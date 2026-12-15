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

func (d *territories) resolvePlace(words []string) []string {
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
	if end == start+1 {
		code := strings.ToUpper(words[start])
		if communeCode.MatchString(code) && d.Names[code] != "" {
			return []string{code}
		}
	}
	for size := len(words); size >= end-start; size-- {
		for i := max(0, end-size); i <= min(start, len(words)-size); i++ {
			name := strings.Join(words[i:i+size], " ")
			if hits := d.byPlace[name]; len(hits) > 0 {
				return hits
			}
			switch words[i] {
			case "au", "du":
				name = "le " + strings.Join(words[i+1:i+size], " ")
			case "aux", "des":
				name = "les " + strings.Join(words[i+1:i+size], " ")
			default:
				continue
			}
			if hits := d.byPlace[name]; len(hits) > 0 {
				return hits
			}
		}
	}
	return nil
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

func (c *snapshot) municipalAnswer(question string) (documentaryAnswer, bool, error) {
	fields, words := municipalQuery(question)
	var result documentaryAnswer
	if len(words) == 0 {
		return result, false, nil
	}
	d, err := c.loadTerritories()
	if err != nil {
		return result, false, err
	}
	codes := d.resolvePlace(words)
	if len(codes) == 0 || d.Economy == nil {
		return result, false, nil
	}
	result = newDocumentaryAnswer("territoire")
	if len(codes) > 1 {
		choices := slices.Clone(codes)
		slices.Sort(choices)
		result.describe("ambigu", "commune_a_preciser", "Plusieurs communes portent ce nom. Précisez le code Insee parmi "+strings.Join(choices, ", ")+".")
		return result, true, nil
	}
	code := codes[0]
	data, err := c.municipalData(d, code)
	if err != nil {
		return result, false, err
	}
	page := site + "/territoires/#commune=" + code
	result.Coverage.URL = page
	result.Links = []answerLink{{"Voir les données de la commune et du département", page}}
	name := d.Names[code]
	item := newAnswerItem(code, name, page)
	var missing []string
	for _, metric := range municipalMetrics {
		if !slices.Contains(fields, metric.key) {
			continue
		}
		if data == nil {
			missing = append(missing, metric.label+" indisponible")
			continue
		}
		source := answerSource{ID: metric.source, Document: metric.document, URL: data.Sources[metric.source], Passage: name + " · code Insee " + code}
		item.addSource(source)
		fact, note := metric.read(data.Values)
		if note != "" {
			missing = append(missing, metric.label+" · "+note)
			continue
		}
		fact.SourcePassage = source.Passage
		item.Facts = append(item.Facts, fact)
	}
	item.Summary = strings.Join(missing, ". ")
	result.Results = append(result.Results, item)
	result.finish(1, "Les périodes et les périmètres sont indiqués pour chaque chiffre.")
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

func (m municipalMetric) read(row record) (answerFact, string) {
	f := answerFact{Label: m.label, Value: string(row[m.key]), Unit: m.unit, Period: m.period, Basis: m.basis, SourceID: m.source}
	if f.Value == `"C"` {
		return f, "non diffusé (secret statistique ou fiscal)"
	}
	if m.key == "price" {
		switch sales := string(row["sales"]); sales {
		case `"boundary"`:
			return f, "code ou périmètre modifié sur la période"
		case "", "0":
			return f, "aucune série de ventes disponible"
		default:
			f.Condition = sales + " ventes de juillet 2021 à juin 2026"
			if sales == "1" {
				f.Condition = "1 vente de juillet 2021 à juin 2026"
			}
			if f.Value == "" {
				return f, f.Condition + " (minimum de cinq ventes pour publier un prix)"
			}
		}
	}
	if f.Value == "" {
		return f, "donnée indisponible"
	}
	if m.key == "poverty" {
		switch f.Value {
		case "3", "3.0":
			f.Value = "≤ 3"
		case "97", "97.0":
			f.Value = "≥ 97"
		}
	}
	return f, ""
}
