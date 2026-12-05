package main

import (
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

func radarNumber(r record, key string) string {
	var value *float64
	if json.Unmarshal(r[key], &value) != nil || value == nil {
		return ""
	}
	return strings.ReplaceAll(strconv.FormatFloat(*value, 'f', -1, 64), ".", ",")
}

func radarObject(r record, key string) record {
	var value record
	_ = json.Unmarshal(r[key], &value)
	return value
}

func radarRows(r record, key string) []record {
	var value []record
	_ = json.Unmarshal(r[key], &value)
	return value
}

func radarRoute(text string) string {
	if !answerHas(text, "radar") && !(answerHas(text, "sondage", "sondages") &&
		answerHas(text, "variation mediane des mesures comparables", "dispersion entre instituts a perimetre constant",
			"deux configurations dans la meme enquete", "deux hypotheses dans la meme enquete")) {
		return ""
	}
	switch {
	case answerHas(text, "probabilite de victoire", "predire", "prediction", "quel candidat va gagner"):
		return "prediction"
	case answerHas(text, "archives", "archive", "edition historique", "publication attestee", "rejouer"):
		return "archives"
	case answerHas(text, "preoccupation", "preoccupations", "priorite", "priorites"):
		return "preoccupations-programmes"
	case answerHas(text, "parole", "antenne", "medias", "arcom"):
		return "medias-et-sondages"
	case answerHas(text, "chronologie", "meeting", "chronos", "frise"):
		return "chronologie"
	case answerHas(text, "modifications", "version precedente", "diff"):
		return "modifications"
	case answerHas(text, "hypothese", "hypotheses", "configurations", "scenarios", "sous echantillon", "sensibilite"):
		return "paire"
	case answerHas(text, "dispersion", "amplitude", "ecart interquartile"):
		return "dispersion"
	case answerHas(text, "variation", "variations", "mediane", "momentum"):
		return "variation"
	default:
		return "edition"
	}
}

var radarPairNumbers = regexp.MustCompile(`\b(configurations|scenarios|hypotheses|pages) ([0-9]{1,2}) (?:et|a) ([0-9]{1,2})\b`)

func radarPairMatches(row record, text string, dates []string) bool {
	if !strings.HasPrefix(row.str("id"), "paire-") {
		return false
	}
	institute := normalize(row.str("institute"))
	if !answerHas(text, institute) && !(strings.HasPrefix(institute, "ifop") && answerHas(text, "ifop")) {
		return false
	}
	if len(dates) > 0 && !slices.Contains(dates, row.str("published")) {
		return false
	}
	if numbers := radarPairNumbers.FindStringSubmatch(text); len(numbers) == 4 {
		fields := [2]string{"aNumber", "bNumber"}
		if numbers[1] == "pages" {
			fields = [2]string{"aPage", "bPage"}
		}
		return radarNumber(row, fields[0]) == numbers[2] && radarNumber(row, fields[1]) == numbers[3]
	}
	return true
}

func radarSources(item *answerItem, row record) {
	for _, evidence := range radarRows(row, "evidence") {
		result := radarObject(evidence, "result")
		if result.str("url") == "" {
			continue
		}
		item.addSource(answerSource{
			ID: "radar-" + evidence.str("id"), Document: result.str("title"), URL: result.str("url"),
			Passage:     "Résultats, page " + radarNumber(result, "page"),
			Publication: evidence.str("published"),
		})
	}
}

func radarAddFact(item *answerItem, row record, field, label, unit, sourceID string) {
	if value := radarNumber(row, field); value != "" {
		if unit == "points de pourcentage" && (value == "0" || value == "1" || value == "-1") {
			unit = "point de pourcentage"
		}
		item.Facts = append(item.Facts, answerFact{
			Label: label, Value: value, Unit: unit, SourceID: sourceID,
		})
	}
}

func radarArchived(rows []record, day string) record {
	zone, err := time.LoadLocation("Europe/Paris")
	if err != nil {
		return nil
	}
	var selected record
	latest := time.Time{}
	for _, row := range rows {
		if status := row.str("status"); status != "edition-verifiee" && status != "edition-retiree" {
			continue
		}
		when := row.str("publishedAt")
		if when == "" {
			when = row.str("observedAt")
		}
		t, err := time.Parse(time.RFC3339Nano, when)
		if err == nil && t.In(zone).Format(time.DateOnly) <= day && t.After(latest) {
			selected, latest = row, t
		}
	}
	return selected
}

func (c *snapshot) answerRadar(args answerArgs, text string, people []candidate) (documentaryAnswer, bool, error) {
	route := radarRoute(text)
	if route == "" || c.contract.major("radar") != dataMajor || args.Constraints != nil {
		return documentaryAnswer{}, false, nil
	}
	answer := newDocumentaryAnswer("radar")
	answer.specificScope = true
	if route == "prediction" {
		answer.describe("hors-perimetre", "prediction_hors_perimetre",
			"Le Radar décrit les mesures publiées et leurs écarts, sans estimation du résultat de l’élection.")
		answer.citeAbsence("Prévisions électorales", "Aucune probabilité de victoire calculée par le Radar", site+"/radar/#methode")
		return answer, true, nil
	}
	data, err := c.publishedCollection("radar", collections["radar"], answerCollectionLimit)
	if err != nil {
		return answer, true, err
	}
	var row record
	if route == "archives" {
		if dates := answerDates(args.Question); len(dates) == 1 {
			row = radarArchived(data.rows, dates[0])
			if row == nil {
				answer.describe("sans-resultat", "archive_indisponible", "Aucune édition du Radar dont la publication est attestée à cette date.")
				answer.Coverage.URL = site + "/radar/editions/"
				answer.Links = []answerLink{{"Registre des archives vérifiées", answer.Coverage.URL}}
				answer.citeAbsence("Éditions au "+dates[0], "Aucune édition vérifiée à cette date", answer.Coverage.URL)
				return answer, true, nil
			}
		}
	}
	if row == nil {
		for _, id := range answerID.FindAllString(strings.ToLower(args.Question), -1) {
			if found := data.publication(id); found != nil {
				row = found
				break
			}
		}
	}
	if row == nil {
		if route == "variation" || route == "dispersion" || route == "paire" {
			var match []record
			for _, entry := range data.rows {
				if route == "paire" {
					if radarPairMatches(entry, text, answerDates(args.Question)) {
						match = append(match, entry)
					}
				} else if len(people) == 1 && entry.str("candidateId") == people[0].ID {
					scenario := normalize(entry.str("scenario"))
					if answerHas(text, scenario) {
						match = []record{entry}
						break
					}
					match = append(match, entry)
				}
			}
			if len(match) != 1 {
				answer.describe("ambigu", "configuration_a_preciser", "Indiquez la personne et la configuration pour les variations ou la dispersion. Pour deux hypothèses, choisissez une paire dans la liste du Radar.")
				for _, item := range match[:min(len(match), 4)] {
					answer.Links = append(answer.Links, answerLink{item.str("title"), site + item.str("url")})
				}
				return answer, true, nil
			}
			row = match[0]
		} else {
			row = data.publication(route)
		}
	}
	if row == nil {
		answer.describe("sans-resultat", "donnees_absentes", "Cette entrée du Radar est indisponible dans cette édition.")
		return answer, true, nil
	}
	id, href := row.str("id"), row.str("url")
	if !strings.HasPrefix(href, "/radar/") {
		return answer, true, invalidCorpus
	}
	if row.str("status") == "edition-retiree" {
		withdrawal := radarObject(row, "withdrawal")
		answer.describe("sans-resultat", "archive_retiree", "L’édition a été retirée. Le registre conserve la date et la raison du retrait.")
		answer.Coverage.URL = site + href
		answer.Links = []answerLink{{"Avis de retrait de l’édition", answer.Coverage.URL}}
		answer.citeAbsence("Édition retirée le "+withdrawal.str("on"), withdrawal.str("reason"), answer.Coverage.URL)
		return answer, true, nil
	}
	item := newAnswerItem(id, row.str("title"), site+href)
	item.Status, item.Date, item.Kind = row.str("status"), row.str("asOf"), "arret-des-donnees"
	item.addSource(answerSource{ID: id, Document: item.Title, URL: item.URL, Passage: "Résultat, périmètre et méthode du Radar"})
	answer.Coverage.URL = item.URL
	answer.Links = []answerLink{{"Consulter la série et ses preuves", item.URL}, {"Méthode du Radar", site + "/radar/#methode"}}
	radarSources(&item, row)

	switch {
	case strings.HasPrefix(id, "serie-"):
		section := radarObject(row, route)
		if section == nil {
			section = radarObject(row, "dispersion")
		}
		item.Summary = row.str("population") + " " + row.str("base")
		unit := "%"
		if route == "variation" {
			unit = "points de pourcentage"
		}
		radarAddFact(&item, section, "count", "Instituts retenus", "", id)
		radarAddFact(&item, section, "median", "Médiane", unit, id)
		radarAddFact(&item, section, "amplitude", "Amplitude", "points de pourcentage", id)
		radarAddFact(&item, section, "iqr", "Écart interquartile", "points de pourcentage", id)
		if radarNumber(section, "median") == "" {
			item.Status = "donnees-insuffisantes"
			answer.citeAbsence("Médiane de la "+route+" pour cette configuration", "Données insuffisantes", item.URL)
		}
	case strings.HasPrefix(id, "paire-"):
		item.Summary = row.str("protocol")
		if ref := row.str("protocolUrl"); ref != "" {
			item.addSource(answerSource{ID: id + "-protocole", Document: row.str("institute"), URL: ref, Passage: "Tableau des configurations et méthodologie"})
		}
		results := radarRows(row, "results")
		if len(people) == 1 {
			results = slices.DeleteFunc(results, func(result record) bool { return result.str("id") != people[0].ID })
		}
		if len(results) == 0 && len(people) == 1 {
			item.Summary += " Cette personne n’a été testée dans aucune des deux configurations."
		}
		for _, result := range results[:min(3, len(results))] {
			name := result.str("name")
			radarAddFact(&item, result, "a", name+" en A", "%", "radar-"+row.str("aId"))
			radarAddFact(&item, result, "b", name+" en B", "%", "radar-"+row.str("bId"))
			radarAddFact(&item, result, "delta", name+" · écart B moins A", "points de pourcentage", id)
			if result.str("aStatus") == "non-teste" || result.str("bStatus") == "non-teste" {
				a, b := result.str("aStatus"), result.str("bStatus")
				if a == "non-teste" {
					item.Summary += fmt.Sprintf(" %s n’a pas été testé en A.", name)
				}
				if b == "non-teste" {
					item.Summary += fmt.Sprintf(" %s n’a pas été testé en B.", name)
				}
			}
		}
	case id == "preoccupations-programmes":
		survey := radarObject(row, "survey")
		item.Summary = survey.str("question") + " " + survey.str("base")
		item.addSource(answerSource{ID: id + "-enquete", Document: "Élabe pour BFMTV", URL: survey.str("source"), Passage: "Question et résultats, page 7"})
		for _, option := range radarRows(survey, "options") {
			name := normalize(option.str("label"))
			if answerHas(text, name) {
				radarAddFact(&item, option, "percentage", option.str("label"), "%", id+"-enquete")
			}
		}
	case id == "medias-et-sondages":
		item.Summary = "Les relevés mensuels hors période électorale et les relevés de campagne ont des périmètres distincts."
		item.addSource(answerSource{ID: id + "-arcom", Document: "Arcom", URL: row.str("recommendation"), Passage: "Périodes et catégories de relevés"})
		if item.Status == "non-publie-dans-le-registre" {
			answer.citeAbsence("Temps de parole et d’antenne de la présidentielle 2027",
				"Aucun relevé électoral intégré à la date d’arrêt", row.str("recommendation"))
			answer.Links = append(answer.Links, answerLink{"Registre électoral officiel de l’Arcom", row.str("source")})
		}
	case id == "chronologie":
		item.Summary = "Les intervalles de terrain et les dates de publication sont conservés sans inférence causale."
		terrains := radarRows(row, "terrains")
		for _, terrain := range terrains[:min(3, len(terrains))] {
			item.addSource(answerSource{ID: terrain.str("id"), Document: terrain.str("title"), URL: terrain.str("source"), Passage: "Dates de terrain", Publication: terrain.str("published")})
		}
	case id == "modifications":
		radarAddFact(&item, row, "changes", "Comparaisons documentaires", "", id)
		item.Summary = "Le registre rapproche des versions datées et donne les pièces originales."
		answer.Links = append(answer.Links, answerLink{"Voir les versions côte à côte", site + "/evolution/"})
	default:
		counts := radarObject(row, "counts")
		radarAddFact(&item, counts, "surveys", "Enquêtes distinctes", "", id)
		radarAddFact(&item, counts, "observations", "Scénarios relus admissibles", "", id)
		radarAddFact(&item, counts, "institutes", "Instituts", "", id)
		item.Summary = "Données arrêtées au " + row.str("asOf") + ". Méthode " + row.str("methodVersion") + "."
		if export := row.str("export"); strings.HasPrefix(export, "https://github.com/bluetouff/polradar/releases/download/site-") {
			answer.Links = append(answer.Links, answerLink{"Données de l’édition retenue", export})
		}
	}
	answer.Results = append(answer.Results, item)
	answer.finish(1, "Le résultat, la méthode et les liens gardent la révision de référence.")
	if item.Status == "donnees-insuffisantes" || item.Status == "non-publie-dans-le-registre" || item.Status == "archive-indisponible" {
		answer.describe("partiel", item.Status, "Le périmètre demandé manque de données admissibles. Les éléments disponibles et les limites sont indiqués dans la rubrique.")
	}
	return answer, true, nil
}
