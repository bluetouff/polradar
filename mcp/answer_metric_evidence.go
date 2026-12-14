package main

import (
	"net/url"
	"path"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// A second pass over one author's documents, after an empty or passage-only answer.
// Keep grammatical variants separate from the vocabulary used for ranking.
var metricQuestionWords = wordSet("aurait auraient seraient serait pourrait voudraient avancer avancait promet annoncer ils elles ses figure figurent fallait faudrait inscrit associe " +
	"couvrirait couvriront concernerait devaient etre prevu matiere consacre composait puis part fraction pourcentage valeur unitaire supplement volume delai passer obtenir besoin devant intervention")
var metricExpressions = strings.NewReplacer(
	" par vote ", " par scrutin ",
	" taches administratives ", " personnels administratifs ",
	" zone rurale ", " rural ", " milieu rural ", " rural ", " ruraux ", " rural ",
	" rejoindre ", " acces ", " metier penible ", " metiers penibles ",
	" prendre en compte ", " retenir ", " retenues ", " retenir ", " exonerees ", " exonerer ",
	" ages ", " age ", " produit des taxes ", " recettes des taxes ", " supplementaires ", " supplementaire ",
	" en plus ", " supplementaire ", " a l horizon ", " d ici ", " quel total de ", " combien de ",
	" intelligence artificielle ", " ia ", " initier ", " former ",
	" volume horaire ", " duree ", " horaire minimum ", " duree minimum ",
	" temps de trajet ", " duree ", " toucher le ", " versement du ",
	" medecins specialistes ", " specialistes ", " un salarie a temps plein ", " un temps plein ",
	" jouer sur les taxes ", " fiscalite ", " en jouant sur les taxes ", " fiscalite ",
	" salaire inchange ", " sans baisse de salaire ",
	" au moins ", " minimum ", " au plus ", " maximum ", " maximale ", " maximum ", " maximal ", " maximum ",
	" lyceen ", " lycee ", " lyceens ", " lycee ", " lancer ", " declencher ", " declenche ", " declencher ",
	" inferieurs a ", " sous ", " inferieur a ", " sous ", " inclure ", " inclusion ", " faire entrer ", " inclusion ",
	" travaillerait ", " travail ", " relever ", " augmenter ",
	" fleche ", " affecter ", " vers ", " a ", " irait ", " affecter ", " produire ", " production ",
	" par an ", " annuel ", " annuelle ", " annuel ", " par semaine ", " hebdomadaire ",
)

func metricEvidenceText(text string) string {
	text = " " + normalize(text) + " "
	if answerHas(text, "plafond", "maximum", "maximal", "limite") {
		text = strings.ReplaceAll(text, " au depart ", " initial ")
	}
	// The grade already specifies the pupil population, e.g. "élèves en CE2".
	if strings.Contains(text, " enfants en ") || strings.Contains(text, " eleves en ") {
		for _, level := range assessmentLevels {
			if level.cycle != "primaire" {
				continue
			}
			for _, name := range level.names {
				for _, prefix := range []string{" enfants en ", " eleves en "} {
					text = strings.ReplaceAll(text, prefix+name+" ", " en "+name+" ")
				}
			}
		}
	}
	return programmeMetricText(metricExpressions.Replace(text))
}

// Only full party names identify collective documents. A candidate's presence
// in the catalogue is not evidence that they authored a party position.
func (c *snapshot) metricAuthor(people []candidate, topic string) (candidate, string, string) {
	if len(people) == 1 {
		p := people[0]
		if p.WithdrawnOn != "" {
			if answerHas(topic, "proposait", "avait propose", "promettait") && !answerHas(topic, "actuellement", "maintenant", "encore", "aujourd hui") {
				return p, "personnel", topic
			}
			for _, phrase := range []string{"avant son retrait", "campagne desormais archivee", "campagne archivee"} {
				if answerHas(topic, phrase) {
					return p, "personnel", strings.ReplaceAll(topic, phrase, " ")
				}
			}
		} else if !asksRetrievalArchive(topic) {
			return p, "personnel", topic
		}
	} else if len(people) == 0 {
		var selected candidate
		var mention string
		for _, p := range c.Candidates {
			name := normalize(p.Party)
			if strings.HasPrefix(name, "les ") && answerHas(topic, "des "+strings.TrimPrefix(name, "les ")) {
				name = "des " + strings.TrimPrefix(name, "les ")
			}
			if !strings.Contains(name, " ") || !answerHas(topic, name) {
				continue
			}
			if selected.ID != "" {
				return candidate{}, "", ""
			}
			selected, mention = p, name
		}
		if selected.ID != "" {
			return selected, "parti", strings.ReplaceAll(topic, mention, " ")
		}
	}
	return candidate{}, "", ""
}

// Keep the expensive source and version resolution behind a title match.
// Units and years alone do not identify what the number measures.
func metricTitleMatches(title string, terms []string) bool {
	words := indexedTerms(metricEvidenceText(title))
	hits := 0
	for _, term := range terms {
		if programmeDurationUnits[term] || answerHas("annuel hebdomadaire minimum maximum euro", term) || answerNumberParts.MatchString(term) {
			continue
		}
		if programmePassageTerm(words, term) {
			hits++
		}
	}
	return hits >= 2
}

// Only use a document filename to identify the publication, never to
// establish a quantity, a date or a condition.
func metricDocumentWords(ref answerSource) string {
	u, err := url.Parse(ref.URL)
	if err != nil {
		return ""
	}
	words := strings.Fields(normalize(path.Base(u.Path)))
	return strings.Join(slices.DeleteFunc(words, func(w string) bool {
		return len(w) < 3 || strings.ContainsAny(w, "0123456789") || w == "pdf"
	}), " ")
}

func metricEvidenceMatches(item answerItem, m measure, terms []string, topic string) bool {
	if item.Version == "" || len(item.Facts) == 0 || len(item.Facts) >= answerFactLimit || len(m.Metrics)+len(m.Amounts) > len(item.Facts) {
		return false
	}
	text := item.Title + " " + item.Summary + " " + m.Edition + " " + m.Theme
	documents := ""
	// A number and its conditions have to come from the same passage.
	for _, fact := range item.Facts {
		ref, ambiguous := answerFactReference(fact, item.Sources)
		if ambiguous || ref.Passage == "" || fact.Unit == "" || fact.Value == "" {
			return false
		}
		text += " " + ref.Document + " " + ref.Passage
		documents += " " + metricDocumentWords(ref)
	}
	for _, field := range []*string{m.Beneficiaries, m.Timing} {
		if field != nil {
			text += " " + *field
		}
	}
	for _, fact := range item.Facts {
		text += " " + programmeMetricFactText(fact) + " " + fact.Condition
	}
	language := indexedTerms(metricEvidenceText(text))
	docTerms := indexedTerms(documents)
	if answerHas(topic, "apres") && (!answerHas(topic, "apres adoption", "apres l adoption") ||
		!answerHas(normalize(text), "apres adoption", "apres l adoption")) {
		return false
	}
	for _, term := range terms {
		if term == "total" && len(item.Facts) == 2 && answerHas(normalize(m.Description), "dont") && item.Facts[0].Unit == item.Facts[1].Unit {
			continue
		}
		if !programmePassageTerm(language, term) && !programmePassageTerm(docTerms, term) {
			return false
		}
	}
	// Do not guess which value to return from a table. Multiple facts require
	// distinct requested fields, each with its own discriminating label.
	if len(item.Facts) > 1 {
		if !answerHas(topic, "et", "puis") || answerHas(topic, "quelle part", "quel taux", "quel pourcentage", "quel montant") {
			return false
		}
		var fields []map[string]bool
		for _, fact := range item.Facts {
			fields = append(fields, indexedTerms(metricEvidenceText(fact.Label+" "+fact.Unit)))
		}
		requested := answerTerms(metricEvidenceText(topic))
		for i, f := range item.Facts {
			if answerHas(normalize(f.Label), "annuel", "annuels", "annuelles", "annuelle") {
				fields[i]["annuel"] = true
			}
		}
		// A labelled subset and its total may share exactly the same unit.
		if len(fields) == 2 && item.Facts[0].Unit == item.Facts[1].Unit && answerHas(normalize(m.Description), "dont") {
			for i, f := range item.Facts {
				if strings.HasPrefix(normalize(f.Label), "dont ") && !strings.HasPrefix(normalize(item.Facts[1-i].Label), "dont ") {
					fields[1-i]["total"] = true
				}
			}
		}
		// A question about the horizon of a change can name the period
		// without providing its unit. The unit must come from the fact.
		if answerHas(topic, "quelle duree", "quel horizon", "combien de temps") {
			for i, f := range item.Facts {
				if programmeDurationUnits[normalize(f.Unit)] {
					fields[i]["horizon"] = true
				}
			}
			requested = append(requested, "horizon")
		}
		for i, words := range fields {
			unique := false
			for _, term := range requested {
				if !programmePassageTerm(words, term) || programmeMetricFraming[term] {
					continue
				}
				unique = true
				for j, other := range fields {
					if j != i && programmePassageTerm(other, term) {
						unique = false
					}
				}
				if unique {
					break
				}
			}
			if !unique {
				return false
			}
		}
		return true
	}
	fact := item.Facts[0]
	unit := programmeMetricText(answerExpandedUnit(fact.Unit))
	first, _, _ := strings.Cut(unit, " ")
	switch {
	case programmeAsksDuration(topic) || answerHas(topic, "volume horaire", "temps de trajet"):
		return programmeDurationUnits[first] && (!programmeMetricDuration.MatchString(topic) || answerHas(programmeMetricDuration.FindString(topic), first))
	case answerHas(topic, "montant", "somme", "valeur unitaire", "supplement"):
		return strings.Contains(fact.Unit, "€") || answerHas(unit, "euro")
	case answerHas(topic, "part", "fraction", "pourcentage", "taux"):
		return fact.Unit == "%"
	}
	words := indexedTerms(programmeMetricFactText(fact))
	return slices.ContainsFunc(terms, func(term string) bool { return programmePassageTerm(words, term) })
}

var metricExclusion = regexp.MustCompile(`^(.+?) (?:je cherche |je demande )?(?:l effectif|le nombre) (?:a [a-z]+ )?pas le nombre de ([a-z]+)$`)
var metricStudy = regexp.MustCompile(`^si je (?:fais|etudie) (?:de la )?([a-z]+) (?:a partir de |des )?quelle annee d etudes (?:pourrais|puis) je (.+)$`)

// A conditional population must be explicit in both the title and the
// differentiated metric. Other programme conditions keep the ordinary check.
func metricClaimSupported(claim programmeClaim, item answerItem) bool {
	if claim.supports(item) {
		return true
	}
	pop, ok := strings.CutPrefix(claim.condition, "en cas de ")
	if !ok || len(item.Facts) < 2 || len(strings.Fields(pop)) < 2 {
		return false
	}
	pop = metricEvidenceText(pop)
	if !answerHas(metricEvidenceText(item.Title), pop) {
		return false
	}
	claim.condition = ""
	return claim.supports(item) && slices.ContainsFunc(item.Facts, func(f answerFact) bool {
		return answerHas(metricEvidenceText(f.Label), pop) && answerFactURL(f, item.Sources) != ""
	})
}

func (c *snapshot) recoverMetricEvidence(result *documentaryAnswer, question, topic string, people []candidate) {
	partial := result.Reason == "passage_pertinent" && len(result.Results) == 1 && len(result.Results[0].Facts) == 0
	empty := result.Reason == "aucune_correspondance" && len(result.Results) == 0
	if (!partial && !empty) || result.Absence != nil || result.Constraints != nil {
		return
	}
	var collective collectiveProgramme
	if result.specificScope {
		q, ok := collectiveProgrammeQuestion(topic)
		if !ok || q.amount || q.author == "" || len(people) != 0 || q.document != "programme" && q.document != "projet" {
			return
		}
		collective = q
	}
	var excluded, discipline string
	if m := metricExclusion.FindStringSubmatch(topic); m != nil {
		topic, excluded = m[1], m[2]
	}
	if m := metricStudy.FindStringSubmatch(topic); m != nil {
		discipline = m[1]
		topic = "quelle annee d etudes " + discipline + " " + m[2]
	}
	if !(programmeMetricQuestion.MatchString(topic) || answerHas(topic, "quel total", "quel pourcentage", "quelle part", "quelle fraction", "de quel pourcentage", "quelle serait la valeur", "quel supplement", "quels ages", "quel volume", "quel prix", "quel temps de trajet")) ||
		!validAnswerDates(question) || answerHas(topic, "ratio", "par euro", "sans", "sauf", "hors", "pas", "uniquement", "seulement", "si", "avant de", "parti", "groupe parlementaire") {
		return
	}
	person, qualifier, subject := c.metricAuthor(people, topic)
	if person.ID == "" || answerHas(programmeMetricText(topic), "euro prive", "euro public", "pour un euro") {
		return
	}
	terms := slices.DeleteFunc(answerTerms(metricEvidenceText(subject)), func(s string) bool { return programmeMetricFraming[s] || metricQuestionWords[s] })
	if len(terms) < 2 || (answerHas(topic, "montant", "pourcentage", "taux", "part") && programmeAsksDuration(topic)) {
		return
	}
	claim := requestedProgrammeClaim(question, topic)
	var selected answerItem
	for _, index := range c.searchIndex.candidates[person.ID] {
		m := c.Measures[index]
		if m.Candidate != person.ID || !programmeAuthorMatches(m, person, qualifier) && !(qualifier == "parti" && m.Scope == "parti" && m.DisplayAuthor == "Document de parti") {
			continue
		}
		if len(m.Metrics)+len(m.Amounts) == 0 && !slices.ContainsFunc(m.SourceRefs, func(ref reference) bool { return ref.Fact != nil }) {
			continue
		}
		if !metricTitleMatches(m.Title+" "+m.Theme, terms) &&
			!(metricTitleMatches(m.Title+" "+m.Edition, terms) && answerHas(topic, "entretien", "interview") && answerHas(normalize(m.Edition), "entretien", "interview")) {
			continue
		}
		if result.specificScope {
			// A generic programme designation can be in the edition title.
			// Still require the registered signatory of each retained source.
			if qualifier != "parti" || !answerHas(normalize(m.Edition), collective.document) {
				continue
			}
			q := collective
			q.document = ""
			row, ok := c.qualifiedCollectiveMeasure(m, q)
			if !ok {
				continue
			}
			m = row
		}
		item := c.measureAnswer(m)
		if excluded != "" && (len(item.Facts) != 1 || programmePassageTerm(indexedTerms(item.Facts[0].Label+" "+item.Facts[0].Unit), excluded)) {
			continue
		}
		if discipline != "" && (!answerHas(normalize(m.Description), "etudiants en "+discipline, "etudiantes en "+discipline) || len(item.Facts) != 1 || !answerHas(normalize(item.Facts[0].Label), "annee d etudes")) {
			continue
		}
		if !metricEvidenceMatches(item, m, terms, subject) || claim.required() && !metricClaimSupported(claim, item) {
			continue
		}
		if len(item.Facts) == 1 {
			f := &item.Facts[0]
			if answerHas(normalize(m.Title), "moins de "+normalize(answerCitationValue(*f))) && !answerHas(normalize(m.Title), "pas moins de") {
				f.ValeurCitable = "Moins de " + answerCitationValue(*f)
			}
			if discipline != "" && answerHas(normalize(f.Label), "minimum", "minimale") {
				for name, n := range smallOrdinals {
					if strconv.Itoa(n) == f.Value && answerHas(normalize(m.Title), "des la "+name+" annee") {
						f.ValeurCitable = "Dès la " + f.Value + "e année"
						if n == 1 {
							f.ValeurCitable = "Dès la 1re année"
						}
					}
				}
				if f.ValeurCitable == "" {
					continue
				}
			}
		}
		if qualifier == "parti" && m.DisplayAuthor == "Document de parti" {
			if slices.ContainsFunc(item.Facts, func(f answerFact) bool {
				return normalize(documentDivergenceAuthor(c.DocumentAuthors[f.SourceID])) != normalize(person.Party)
			}) {
				continue
			}
			item.Author = person.Party
			item.Person = ""
			item.Sources = slices.DeleteFunc(item.Sources, func(s answerSource) bool {
				return normalize(documentDivergenceAuthor(c.DocumentAuthors[s.ID])) != normalize(person.Party)
			})
		}
		if selected.ID != "" {
			return
		}
		selected = item
	}
	if selected.ID == "" || partial && (selected.ID != result.Results[0].ID || selected.Version != result.Results[0].Version) {
		return
	}
	explanation := "La fiche précise le périmètre et la source de chaque chiffre."
	if qualifier == "parti" {
		explanation = "Ces chiffres viennent du document de la formation politique."
	} else if person.WithdrawnOn != "" {
		explanation = "Cette proposition est archivée. La candidature a été retirée."
	}
	if partial {
		mergePassages(&selected, result.Results[0])
	}
	result.Coverage.Scope = "Proposition de " + selected.Author
	result.Results = []answerItem{selected}
	result.finish(1, explanation)
}
