package main

import (
	"net/url"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"
)

// A synthesis never truncates the calculation. The examples below are witnesses,
// not a first page. Reject rather than silently drop filters from another view.
func (d *explorerData) summaryFilters(a *radarArgs) bool {
	if a.Offset != 0 || a.Limit != 0 || a.Format != "" || a.Tour != "" ||
		a.Type != "" || a.Retrait != "" || a.Paire != "" || a.Avec != nil || a.Sans != nil || a.Empreinte != "" ||
		a.Scores != nil || a.Enquete != "" || a.Repetee || a.Regle != "" || a.Seuil != 0 || a.Mesure != "" ||
		a.Base != "" || a.Repere != "" || len(a.Ref) > 160 {
		return false
	}
	if a.Institut != "" {
		if a.Vue != "tendance" && a.Vue != "genealogie" && a.Vue != "questionnaires" {
			return false
		}
		name := normalize(a.Institut)
		i := slices.IndexFunc(d.Rows, func(r explorerRow) bool { return r.Round == "premier" && normalize(r.Institute) == name })
		if name == "" || i < 0 {
			return false
		}
		a.Institut = d.Rows[i].Institute
	}
	for _, id := range []*string{&a.Candidat, &a.Adversaire, &a.Pivot} {
		if *id != "" {
			*id = d.person(*id)
			if *id == "" || *id == collective {
				return false
			}
		}
	}
	if a.Question != "" {
		return normalize(a.Question) != "" && utf8.RuneCountInString(a.Question) <= 400 && a.Vue == "" && a.Ref == "" &&
			a.Candidat == "" && a.Adversaire == "" && a.Pivot == "" && a.Famille == "" && a.Minimum == 0 && a.Jours == nil && a.Date == "" && a.Depuis == "" && a.Frequence == ""
	}
	for _, day := range []string{a.Depuis, a.Date} {
		if day != "" && (!validExplorerDay(day) || day > d.AsOf || !slices.ContainsFunc(d.Rows, func(r explorerRow) bool {
			return r.Round == "premier" && r.Published <= day
		})) {
			return false
		}
	}
	if a.Depuis != "" && a.Vue == "affirmation" {
		end := a.Date
		if end == "" {
			end = d.AsOf
		}
		if a.Ref != "" || a.Depuis >= end || a.Depuis < windowStart(end, 91) {
			return false
		}
	} else if a.Depuis != "" && (a.Vue != "variations" && evolutionSection(a.Vue) == "" || a.Date != "" && a.Depuis > a.Date) {
		return false
	}
	if a.Vue == "variations" || evolutionSection(a.Vue) != "" || strings.HasPrefix(a.Ref, "evo-") {
		if a.Adversaire != "" || a.Pivot != "" || a.Minimum != 0 {
			return false
		}
		if a.Jours != nil && (*a.Jours != 30 || a.Vue != "variations" && a.Vue != "historique") {
			return false
		}
		if a.Famille != "" && (a.Vue != "genealogie" && a.Vue != "questionnaires" || !evolutionFamily(a.Famille)) {
			return false
		}
		if a.Ref != "" {
			return a.Vue == "" && strings.HasPrefix(a.Ref, "evo-") && a.Candidat == "" && a.Frequence == "" && a.Date == ""
		}
		if a.Vue == "variations" {
			return a.Frequence == "" && a.Candidat != "" && slices.ContainsFunc(d.Rows, func(r explorerRow) bool {
				return r.Round == "premier" && r.score(a.Candidat) != nil
			})
		}
		if a.Vue == "historique" {
			return slices.Contains([]string{"", "toujours", "jamais", "parfois"}, a.Frequence)
		}
		return a.Frequence == "" && (a.Vue != "duree" || a.Date == "" && a.Depuis == "")
	}
	if a.Vue == "" {
		switch {
		case strings.HasPrefix(a.Ref, "cite-"):
			a.Vue = "citations"
		case strings.HasPrefix(a.Ref, "mem-"):
			a.Vue = "memoire"
		case strings.HasPrefix(a.Ref, "progression-"), strings.HasPrefix(a.Ref, "deuxieme-"):
			a.Vue = "affirmation"
		case a.Ref != "":
			a.Vue = "registre"
		case a.Minimum != 0:
			a.Vue = "convergence"
		case a.Candidat != "":
			a.Vue = "affirmation"
		}
	}
	if a.Vue != "convergence" && a.Minimum != 0 || a.Vue != "affirmation" && (a.Frequence != "" || a.Pivot != "" || a.Famille != "") {
		return false
	}
	switch a.Vue {
	case "citations":
		return a.Candidat == "" && a.Adversaire == "" && a.Date == "" && a.Jours == nil && (a.Ref == "" || citationKey.MatchString(a.Ref))
	case "registre":
		return a.Adversaire == "" && a.Date == "" && a.Jours == nil && (a.Ref == "" || summaryView(a.Ref) != "")
	case "indicateurs":
		return a.Candidat != "" && a.Adversaire == "" && a.Ref == "" && a.Date == "" && a.Jours == nil
	case "memoire":
		return (a.Candidat != "" || a.Ref != "") && a.Adversaire == "" && a.Jours == nil && (a.Ref == "" || strings.HasPrefix(a.Ref, "mem-"))
	case "affirmation":
		if a.Ref != "" {
			return (strings.HasPrefix(a.Ref, "progression-") || strings.HasPrefix(a.Ref, "deuxieme-")) && a.Date == "" && a.Jours == nil && a.Candidat == "" && a.Adversaire == "" && a.Frequence == "" && a.Pivot == "" && a.Famille == ""
		}
		if a.Frequence == "" {
			a.Frequence = "constat"
		}
		if !slices.Contains([]string{"toujours", "jamais", "parfois", "constat"}, a.Frequence) ||
			(a.Pivot == "" && a.Famille != "") || a.Pivot != "" && (a.Pivot == a.Candidat || a.Adversaire != "" || a.Famille != "avec" && a.Famille != "sans") {
			return false
		}
	case "convergence":
		if a.Minimum == 0 {
			a.Minimum = 2
		}
		if a.Adversaire == "" || a.Ref != "" || a.Minimum < 2 || a.Minimum > 4 {
			return false
		}
	default:
		return false
	}
	if a.Jours == nil {
		days := 30
		a.Jours = &days
	}
	return a.Candidat != "" && a.Candidat != a.Adversaire && slices.Contains([]int{7, 30, 90}, *a.Jours)
}

func summaryView(ref string) string {
	switch {
	case strings.HasPrefix(ref, "reg-"), ref == "":
		return "comparaisons"
	case strings.HasPrefix(ref, "mvt-"):
		return "mouvements"
	case strings.HasPrefix(ref, "cfg-"):
		return "configurations"
	}
	return ""
}

func (c *snapshot) radarSummary(d *explorerData, a radarArgs) (any, bool, error) {
	if a.Question != "" {
		page := d.summaryRoute(a.Question)
		return page, page["total"] == 0, nil
	}
	if evolutionSection(a.Vue) != "" || strings.HasPrefix(a.Ref, "evo-") {
		return c.evolutionSummary(d, a)
	}
	switch a.Vue {
	case "citations":
		return c.citationSummary(d, a.Ref)
	case "variations":
		return c.variationSummary(d, a)
	case "registre":
		return c.registrySummary(d, a)
	case "indicateurs":
		return c.indicatorSummary(d, a)
	case "memoire":
		return c.memorySummary(d, a)
	case "affirmation":
		if a.Ref != "" {
			return c.verificationSummary(d, a.Ref)
		}
	}
	// Load the immutable edition before applying the cut-off date to the calculation.
	doc, err := c.analysisData(d)
	if err != nil {
		return nil, false, err
	}
	scope := *d
	if a.Date != "" {
		scope.AsOf = a.Date
	}
	var value any
	var empty bool
	if a.Vue == "convergence" {
		value, empty, err = scope.convergenceSummary(a, doc)
	} else {
		value, empty, err = scope.affirmation(a, doc)
	}
	if err != nil {
		return nil, false, err
	}
	page := value.(explorerFields)
	summary := page["resume"].(explorerFields)
	summary["complet"], summary["vue"] = true, a.Vue
	// The ordinary assertion page has a row cursor. Here the examples, including
	// counterexamples and extrema, are returned just once under aCiter.
	page["suivant"] = nil
	if bounds, ok := summary["ecarts"].(explorerFields); ok {
		for _, side := range []string{"minimum", "maximum"} {
			if witness, ok := bounds[side].(explorerFields); ok && witness != nil {
				bounds[side] = explorerFields{"id": witness["id"], "points": witness["points"]}
			}
		}
	}
	if a.Depuis != "" && a.Vue == "affirmation" {
		comparison, err := scope.compareAssertions(a, doc)
		if err != nil {
			return nil, false, err
		}
		summary["comparaison"] = comparison
		page["limites"] = page["limites"].(string) + " La comparaison est reconstituée à méthode constante. Distinguer une publication d’une sortie de période."
	}
	if scope.AsOf != d.AsOf {
		summary["reconstitution"] = true
		summary["editionCourante"] = d.AsOf
		page["limites"] = page["limites"].(string) + " Publications connues aujourd’hui et parues au plus tard à cette date. Les corrections ultérieures peuvent différer de l’archive."
		if a.Vue == "affirmation" {
			// The public verifier shows today's window, never link it as historical evidence.
			page["url"] = site + "/api/radar/explorer.json"
		}
	}
	return page, empty, nil
}

func (c *snapshot) registrySummary(d *explorerData, a radarArgs) (any, bool, error) {
	a.Mode = "comprendre"
	a.Vue = summaryView(a.Ref)
	a.Limit = 1
	value, empty, err := c.understand(d, a)
	if err != nil {
		return nil, false, err
	}
	page := value.(explorerFields)
	summary := page["resume"].(explorerFields)
	delete(summary, "preuves")
	// Coverage counts only cross-institute comparisons. Its denominator
	// cannot answer a question about the complete reviewed register.
	delete(summary, "couverture")
	delete(summary, "basculeMinimale")
	summary["vue"], summary["categorie"] = "registre", a.Vue
	summary["complet"] = true
	page["suivant"] = nil
	if a.Ref == "" {
		// For a count the cited source is the complete reviewed register, not
		// an unrelated method example pulled from the first row.
		counts := summary["effectifs"].(map[string]int)
		for _, key := range []string{"etablie", "partielle", "impossible"} {
			if _, present := counts[key]; !present {
				counts[key] = 0
			}
		}
		page["personnes"] = map[string]string{}
		if a.Candidat != "" {
			page["personnes"] = map[string]string{a.Candidat: d.names[a.Candidat]}
		}
		page["resultats"] = []explorerFields{}
		page["aCiter"] = []explorerFields{}
		page["limites"] = "Effectifs de tous les rapprochements du registre avant pagination. Premier tour, 30 jours par fin de terrain. Une vague de référence peut être antérieure. Citez resume.donnees pour ce décompte."
	} else {
		page["limites"] = "Premier tour sur 30 jours par fin de terrain. Une référence antérieure peut documenter une vague. Lisez les raisons et citez les résultats et questionnaires de aCiter. Aucun transfert, effet causal ni probabilité déduits."
		for _, p := range page["aCiter"].([]explorerFields) {
			r := d.rows[p["id"].(string)]
			p["publication"] = r.Published
			// A configuration can be qualified in one survey and undecidable in another.
			if a.Vue == "configurations" {
				id := page["resultats"].([]explorerFields)[0]["candidat"].(string)
				p["score"] = r.score(id)
			}
		}
	}
	return page, empty, nil
}

func (d *explorerData) convergenceSummary(a radarArgs, doc *analysisDocument) (any, bool, error) {
	a.Format = "court"
	current := currentLead(d, a, doc.byID)
	states := current["perimetresParEtat"].(map[string]int)
	total := current["totalPerimetres"].(int)
	current["minimumAtteint"] = total - states["insuffisant"]
	current["avancesConfirmees"] = states["convergence"]
	current["jours"] = *a.Jours
	current["donnees"] = site + "/api/radar/analyses.json"
	pieces := []explorerFields{}
	seen := map[string]bool{}
	for _, example := range current["exemples"].([]explorerFields) {
		for _, inst := range example["instituts"].([]explorerFields) {
			ids := []string{}
			for _, proof := range inst["preuves"].([]explorerFields) {
				id := proof["id"].(string)
				ids = append(ids, id)
				if !seen[id] {
					if doc.questionnaires[id] == "" {
						return nil, false, invalidCorpus
					}
					seen[id] = true
					piece := readingCitation(d.rows[id], doc.questionnaires[id])
					piece["ecart"], piece["publication"] = proof["ecart"], proof["publication"]
					pieces = append(pieces, piece)
				}
			}
			inst["preuves"] = ids
		}
	}
	args := url.Values{"regle": {"lead"}, "a": {a.Candidat}, "b": {a.Adversaire}, "jours": {strconv.Itoa(*a.Jours)}, "minimum": {strconv.Itoa(a.Minimum)}, "date": {d.AsOf}}
	link := site + "/radar/analyses/#vue=alertes&" + args.Encode()
	note := "Premier tour. Dernières vagues par institut, liste et critères identiques. minimumAtteint compte les périmètres assez documentés. Une avance confirmée exige aussi l’unanimité. Une égalité, une divergence ou une indétermination la bloque. Un exemple par état, écarts A moins B en points. Ne pas additionner les instituts de périmètres différents."
	names := map[string]string{a.Candidat: d.names[a.Candidat], a.Adversaire: d.names[a.Adversaire]}
	return summaryResult(d, "convergence-v2", link, note, total, names, current, pieces), total == 0, nil
}

func summaryResult(d *explorerData, method, link, note string, total int, names map[string]string, summary explorerFields, pieces []explorerFields) explorerFields {
	summary["complet"] = true
	return explorerFields{"arret": d.AsOf, "methode": method, "url": link, "limites": note, "total": total, "offset": 0, "suivant": nil, "resultats": []explorerFields{}, "proches": false, "personnes": names, "resume": summary, "aCiter": pieces}
}

// Route only. Never echo the question, fill an uncertain filter, or interpret
// words from a free text question as a quantitative observation.
func (d *explorerData) summaryRoute(text string) explorerFields {
	q := " " + normalize(text) + " "
	has := func(terms ...string) bool {
		for _, term := range terms {
			if strings.Contains(q, " "+term+" ") {
				return true
			}
		}
		return false
	}
	options := []explorerFields{}
	add := func(tool, mode, view, fields string) {
		item := explorerFields{"outil": tool, "parametres": fields}
		if mode != "" {
			item["mode"] = mode
		}
		if view != "" {
			item["vue"] = view
		}
		options = append(options, item)
	}
	switch {
	case has("citations du radar", "citation du radar", "citation permanente", "citation tient elle encore", "citations datees"):
		add(radarWatch, "synthese", "citations", "reprendre ensuite la ref seule pour relire la citation et ses sources")
	case has("variation", "variations", "entre deux dates", "depuis hier", "calendrier", "sortie de periode", "echeance", "expire", "expiration", "pourquoi le radar", "pourquoi ca change", "pourquoi ca bouge"):
		add(radarWatch, "synthese", "variations", "candidat requis, depuis et date facultatifs pour les fenêtres de 30 jours et leurs échéances sans nouvelle publication")
	case has("duree de vie", "duree", "devenir des signaux", "signaux confirmes", "signal confirme", "vague suivante"):
		add(radarWatch, "synthese", "duree", "candidat facultatif pour le suivi des signaux à la vague comparable suivante")
	case has("historique des affirmations", "historique d une affirmation", "suivi des affirmations", "changements de verdict", "verdicts"):
		add(radarWatch, "synthese", "historique", "candidat, frequence, depuis et date facultatifs pour les changements de verdict à la date du constat")
	case has("questionnaires", "questionnaire", "libelles des questions"):
		add(radarWatch, "synthese", "questionnaires", "candidat, institut et famille facultatifs pour comparer les conditions et libellés")
	case has("genealogie", "famille de scenarios", "familles de scenarios", "candidature unique"):
		add(radarWatch, "synthese", "genealogie", "candidat facultatif pour les familles d’hypothèses, sans inférer de variation")
	case has("tendance", "tendances", "perimetre constant", "liste constante", "vagues comparables"):
		add(radarWatch, "synthese", "tendance", "candidat facultatif pour les vagues strictement comparables")
	case has("registre", "rapprochement", "rapprochements", "comparabilite", "comparaisons", "reg", "mvt", "cfg"):
		add(radarWatch, "synthese", "registre", "ref facultative, identifiant reg-, mvt- ou cfg-")
	case has("journal", "signal", "signaux"):
		add(radarWatch, "signaux", "", "depuis et candidat facultatif")
	case has("archive", "archives", "edition", "publiait"):
		add(radarReplay, "", "", "date de publication à reconstituer, vérifier aussi la date d’archive disponible")
	case has("premiere fois", "depuis quand", "memoire", "historique", "contradiction"):
		add(radarWatch, "synthese", "memoire", "candidat et date facultative ou ref du journal")
	case has("deuxieme", "deuxiemes", "seconde position") && has("instituts", "unanimes", "unanimite", "accord"):
		add(radarWatch, "synthese", "affirmation", "ref de forme deuxieme-<jours>, sur 7, 30 ou 90 jours pour vérifier l’unanimité des instituts")
	case has("dependance", "sensibilite", "distance", "stabilite", "reproductibilite"):
		add(radarWatch, "synthese", "indicateurs", "candidat")
	case has("progression", "progresse", "progressent"):
		add(radarWatch, "synthese", "affirmation", "ref de forme progression-<candidat>-<jours>, sur 7, 21, 30 ou 90 jours")
	case has("convergence", "convergent", "perimetres", "instituts"):
		add(radarWatch, "synthese", "convergence", "candidat, adversaire, minimum, jours et date facultative pour une avance confirmée par plusieurs instituts")
	case has("remplace", "remplacement", "substitution", "retrait", "ajout"):
		add(radarSensitivity, "", "", "candidat, type et retrait éventuel pour des listes d’une même enquête")
	case has("toujours", "jamais", "qualifie", "qualifiee", "qualification", "avance", "devant", "deux premiers", "premiere ou deuxieme", "au moins une fois"):
		add(radarWatch, "synthese", "affirmation", "candidat, frequence, jours et date facultative. Pour une avance, ajouter adversaire. Pour une présence, ajouter pivot et famille avec ou sans")
	case has("liste", "listes", "publication", "publications", "scenario", "scenarios", "duel", "duels"):
		add(radarFind, "", "", "avec, sans, tour, institut et dates de publication depuis et date selon la recherche")
	}
	page := summaryResult(d, "orientation-v1", site+"/mcp/documentation/#radar-mcp", "Aucun chiffre calculé. Vérifiez le périmètre et les paramètres avant le calcul.", len(options), map[string]string{}, explorerFields{"vue": "orientation"}, []explorerFields{})
	page["resume"].(explorerFields)["complet"] = false
	if len(options) == 0 {
		page["resume"].(explorerFields)["motif"] = "Question non reconnue. Précisez le classement, la période ou le type de comparaison à vérifier."
	}
	page["resultats"] = options
	return page
}
