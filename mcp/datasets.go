package main

import (
	"encoding/json"
	"errors"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"
)

type record map[string]json.RawMessage

func (r record) str(key string) string { var s string; json.Unmarshal(r[key], &s); return s }

type dataArgs struct {
	RelationType     string     `json:"relationType,omitempty" jsonschema:"Pour relations : type exact du lien documentaire à lister."`
	Recherche        bool       `json:"recherche,omitempty" jsonschema:"Recherche transversale du Parlement dans les trois institutions, avec textes et interventions."`
	Candidat         string     `json:"candidat,omitempty" jsonschema:"Identifiant du candidat ou ancien candidat dans le registre parlementaire."`
	Institution      string     `json:"institution,omitempty" jsonschema:"assemblee, senat ou parlement-europeen pour la recherche parlementaire."`
	Debut            string     `json:"debut,omitempty" jsonschema:"Première date incluse, AAAA-MM-JJ."`
	Fin              string     `json:"fin,omitempty" jsonschema:"Dernière date incluse, AAAA-MM-JJ."`
	Position         string     `json:"position,omitempty" jsonschema:"Vote enregistré : pour, contre, abstention, non-votant ou non-votant-volontaire."`
	Nature           string     `json:"nature,omitempty" jsonschema:"vote, depot, cosignature, rapport, intervention ou mise-au-point."`
	Theme            string     `json:"theme,omitempty" jsonschema:"Thème du registre parlementaire. Numérique inclut le classement par objet de l’acte."`
	Periode          string     `json:"periode,omitempty" jsonschema:"Sénat : année de début de session ; Parlement européen : date de la séance. Une liste sans période donne toutes les périodes couvertes."`
	Query            string     `json:"query,omitempty" jsonschema:"Consultations : organisation, candidat, sujet ou changement. Sondages : institut, commanditaire, scénario, identifiant ou date AAAA-MM-JJ. Comparaisons de sondages et Radar : identifiant ou intitulé. Économie : titre, description ou code de série. Sources : titre ou URL. Parlement : texte ou identifiant. Relations : identifiant exact de question, mesure ou version."`
	Collection       string     `json:"collection,omitempty" jsonschema:"Collection publique à consulter. Omettre pour une liste reads."`
	Reads            []dataRead `json:"reads,omitempty" jsonschema:"Lectures de deux à huit entrées exactes dans la même édition, dans l’ordre demandé."`
	ID               string     `json:"id,omitempty" jsonschema:"Identifiant exact retourné par la liste. Sans identifiant, retourne jusqu’à 15 entrées."`
	Offset           int        `json:"offset,omitempty" jsonschema:"Position de départ pour la liste, à partir de zéro."`
	ExpectedRevision string     `json:"expectedRevision,omitempty" jsonschema:"Révision du site renvoyée par la première page."`
}
type collection struct{ file, key, title, date, reference, page string }

const publicationPageSize = 15

var collections = map[string]collection{
	"sondages":                  {"", "polls", "scenario", "published", "noticeSource", "/sondages/"},
	"radar":                     {"radar/index.json", "items", "title", "asOf", "", "/radar/"},
	"comparaisons-sondages":     {"scenarios-sondages.json", "comparisons", "label", "through", "", "/sondages/comparer/"},
	"economie":                  {"economie.json", "series", "title", "updatedAt", "", "/economie/"},
	"agenda":                    {"agenda.json", "events", "title", "date", "source", "/agenda/"},
	"budgets":                   {"budgets-programmes.json", "entries", "label", "reviewedOn", "source", "/budget-programmes/"},
	"marches":                   {"marches-predictifs.json", "providers", "title", "observedAt", "", "/marches-predictifs/"},
	"senat":                     {"parlement/archives/index.json", "scrutins", "objet", "date", "", "/votes/archives/"},
	"parlement-europeen":        {"parlement/archives/index.json", "scrutins", "objet", "date", "", "/votes/archives/"},
	"parlement":                 {"parlement/index.json", "scrutins", "objet", "date", "", "/votes/registre/"},
	"sources":                   {"documentation/sources.json", "items", "title", "checked", "", "/sources/"},
	"droit":                     {"documentation/droit.json", "items", "title", "checked", "", "/numerique/ce-qui-changerait/"},
	"verifications":             {"documentation/verifications.json", "items", "title", "date", "", "/economie/declarations/"},
	"breves":                    {"documentation/breves.json", "items", "title", "date", "", "/breves/"},
	"financements":              {"documentation/financements.json", "items", "title", "", "", "/financements/"},
	"arcom":                     {"documentation/arcom.json", "items", "title", "date", "", "/temps-de-parole/"},
	"graphiques":                {"documentation/graphiques.json", "items", "title", "", "", "/mcp/documentation/"},
	"relations":                 {"relations-documentaires.json", "relations", "", "", "", "/questions/"},
	"consultations":             {"consultations.json", "items", "title", "", "", "/consultations/"},
	"debats":                    {"debats.json", "items", "title", "date", "", "/debats/"},
	"simulation-budgetaire":     {"simulation-budgetaire.json", "items", "title", "date", "", "/economie/simulateur-budgetaire/"},
	"indicateurs-documentaires": {"indicateurs-documentaires.json", "items", "title", "", "", "/methode/#reperes-documentaires"},
}

var collectionSearchFields = map[string][]string{
	"sondages":                  {"id", "scenario", "institute", "commissioner"},
	"radar":                     {"id", "title", "asOf", "status", "scenario", "institute", "candidateId"},
	"comparaisons-sondages":     {"id", "label"},
	"economie":                  {"id", "title", "description", "dataset", "group"},
	"sources":                   {"title", "url"},
	"breves":                    {"id", "title", "description", "date", "evenement", "dateDocumentaire"},
	"financements":              {"id", "title", "candidate"},
	"consultations":             {"id", "title", "theme", "change", "stance", "subject", "question", "short", "position", "impact"},
	"debats":                    {"id", "title", "description", "author", "theme", "date"},
	"indicateurs-documentaires": {"id", "title", "definition", "family"},
}

type pollComparisonMethod struct {
	WindowDays int    `json:"fenetreJours"`
	Weighting  string `json:"ponderation"`
	Export     string `json:"export"`
}

func pollDate(r record, date string) bool {
	return (pollDateConstraint{date, pollDateUnqualified}).matches(r)
}

func (c *snapshot) publicData(a dataArgs) (any, bool, error) {
	if err := c.checkRevision(a.ExpectedRevision); err != nil {
		return nil, false, err
	}
	def, ok := collections[a.Collection]
	if !ok || len(a.ID) > collectionIDLimit(a.Collection) || a.Offset < 0 || a.Offset > maxPageOffset || (a.ID != "" && a.Offset != 0) {
		return nil, false, errors.New("Collection, identifiant ou pagination invalide.")
	}
	if err := c.contract.check(a.Collection); err != nil {
		return nil, false, err
	}
	if a.hasActFilters() || (a.Collection == "parlement" && a.Query != "") {
		if a.Collection != "parlement" {
			return nil, false, errFilter
		}
		return c.searchActs(a)
	}
	if a.Collection == "relations" {
		return c.proofRelations(a, def)
	}
	if a.RelationType != "" {
		return nil, false, errFilter
	}
	searchFields := collectionSearchFields[a.Collection]
	if len([]rune(a.Query)) > maxSearchQueryLength || (a.Query != "" && (len(searchFields) == 0 || a.ID != "" || normalize(a.Query) == "")) {
		return nil, false, errFilter
	}
	if a.Periode != "" && (a.ID != "" || (a.Collection != "senat" && a.Collection != "parlement-europeen")) {
		return nil, false, errFilter
	}
	if a.Collection == "senat" || a.Collection == "parlement-europeen" {
		return c.archivesData(a)
	}
	if a.Collection == "parlement" {
		return c.parliamentaryData(a)
	}
	data, err := c.publishedCollection(a.Collection, def, publicCollectionLimit)
	if err != nil {
		return nil, false, err
	}
	collected, checked := nullable(data.collected), nullable(data.checked)
	comparison, refs := data.comparison, data.refs
	if a.ID != "" {
		r := data.publication(a.ID)
		if r == nil && a.Collection == "radar" {
			r = radarPublication(data, a.ID)
		}
		if r != nil {
			result := map[string]any{"collection": a.Collection, "publication": r, "rubrique": site + def.page, "collecteLe": collected, "jeuVerifieLe": checked}
			if def.reference != "" {
				s, ok := refs[r.str(def.reference)]
				if !ok {
					return nil, false, invalidCorpus
				}
				result["source"] = s
				sources := []source{s}
				var extra []string
				if raw := r["additionalSources"]; raw != nil && json.Unmarshal(raw, &extra) != nil {
					return nil, false, invalidCorpus
				}
				for _, id := range extra {
					s, ok := refs[id]
					if !ok {
						return nil, false, invalidCorpus
					}
					sources = append(sources, s)
				}
				result["sources"] = sources
			}
			if a.Collection == "economie" {
				result["lectureObservations"] = "Chaque observation conserve la période, la valeur publiée et le code de statut fourni par la source. Les unités et la fréquence figurent dans la série."
				frequencies := map[string]string{"M": "Mensuelle", "Q": "Trimestrielle", "A": "Annuelle"}
				if label := frequencies[r.str("frequency")]; label != "" {
					result["frequence"] = label
				}
			}
			if a.Collection == "breves" {
				result["lectureDates"] = "date désigne la publication de la brève sur Polradar (preuve : page). evenement désigne la date de l’événement lorsqu’elle est établie (preuves : sources). dateDocumentaire se lit avec typeDateDocumentaire."
				if r.str("typeDateDocumentaire") == "" {
					result["lectureDates"] = "date désigne la publication de la brève sur Polradar. Dans cette édition, evenement peut reprendre la date du document d’origine. Vérifiez la source pour dater l’événement."
				}
			}
			if a.Collection == "sondages" {
				result["lectureDates"] = "fieldworkStart et fieldworkEnd bornent le terrain. published indique la date de diffusion renseignée, si elle est connue."
			}
			if a.Collection == "financements" {
				result["lectureHorizon"] = "entry.period et entry.horizon indiquent la période du montant présenté. Consultez les sources pour les hypothèses et le périmètre."
			}
			if a.Collection == "marches" {
				result["collecteLe"] = nullable(r.str("observedAt"))
				result["lecture"] = "Cours observés sur la plateforme à la date indiquée. Les disponibilités et les prix manquants sont fournis par le relevé."
			}
			if a.Collection == "radar" || a.Collection == "consultations" || a.Collection == "indicateurs-documentaires" {
				result["rubrique"] = site + r.str("url")
			}
			if comparison != nil {
				result["methodeComparative"] = comparison
				result["rubrique"] = site + def.page + "#" + url.PathEscape(r.str("id"))
			}
			return result, false, nil
		}
		return map[string]any{"collection": a.Collection, "publication": nil}, true, nil
	}
	type entry struct {
		ID             string          `json:"id"`
		Title          string          `json:"titre"`
		Date           string          `json:"date,omitempty"`
		Status         string          `json:"disponibilite,omitempty"`
		Institute      string          `json:"institut,omitempty"`
		Commissioner   string          `json:"commanditaire,omitempty"`
		FieldworkFrom  string          `json:"terrainDu,omitempty"`
		FieldworkTo    string          `json:"terrainAu,omitempty"`
		Notice         string          `json:"notice,omitempty"`
		Short          json.RawMessage `json:"short,omitempty"`
		Change         string          `json:"change,omitempty"`
		Stance         string          `json:"stance,omitempty"`
		EvidenceSHA256 string          `json:"evidenceSha256,omitempty"`
		row            record
	}
	var words, dates []string
	for _, word := range strings.Fields(a.Query) {
		if a.Collection == "sondages" {
			value := strings.Trim(word, ".,;:!?()")
			if _, err := time.Parse(time.DateOnly, value); err == nil {
				dates = append(dates, value)
				continue
			}
		}
		words = append(words, strings.Fields(normalize(word))...)
	}
	capacity := len(data.rows)
	if len(words) != 0 || len(dates) != 0 {
		capacity = min(capacity, publicationPageSize)
	}
	list := make([]entry, 0, capacity)
rowLoop:
	for i, r := range data.rows {
		for _, date := range dates {
			if !pollDate(r, date) {
				continue rowLoop
			}
		}
		if len(words) != 0 {
			searchable := data.searchText(i, searchFields)
			for _, word := range words {
				if !strings.Contains(searchable, word) {
					continue rowLoop
				}
			}
		}
		list = append(list, entry{ID: r.str("id"), Title: r.str(def.title), Date: r.str(def.date), Status: r.str("status"), row: r})
	}
	sort.Slice(list, func(i, j int) bool {
		if list[i].Date != list[j].Date {
			return list[i].Date > list[j].Date
		}
		return list[i].ID < list[j].ID
	})
	start := min(a.Offset, len(list))
	end := min(start+publicationPageSize, len(list))
	publications := list[start:end]
	if a.Collection == "consultations" {
		for i := range publications {
			item := &publications[i]
			item.Short = item.row["short"]
			item.Change = item.row.str("change")
			item.Stance = item.row.str("stance")
			item.EvidenceSHA256 = item.row.str("evidenceSha256")
		}
	}
	if a.Collection == "sondages" {
		for i := range publications {
			item := &publications[i]
			r := item.row
			item.Institute, item.Commissioner = r.str("institute"), r.str("commissioner")
			item.FieldworkFrom, item.FieldworkTo = r.str("fieldworkStart"), r.str("fieldworkEnd")
			item.Notice = refs[r.str(def.reference)].URL
			var page int
			if item.Notice != "" && json.Unmarshal(r["noticePage"], &page) == nil && page > 0 {
				item.Notice = strings.SplitN(item.Notice, "#", 2)[0] + "#page=" + strconv.Itoa(page)
			}
		}
	}
	result := map[string]any{"collection": a.Collection, "total": len(list), "offset": start, "suivant": nextPageOffset(start, len(publications), len(list)), "publications": publications, "rubrique": site + def.page, "collecteLe": collected, "jeuVerifieLe": checked}
	if comparison != nil {
		result["methodeComparative"] = comparison
	}
	return result, start == end, nil
}
