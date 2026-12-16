package main

import (
	"cmp"
	"errors"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

type watchArgs struct {
	Ref              string `json:"ref,omitempty" jsonschema:"Identifiant d’une question suivie."`
	Domaine          string `json:"domaine,omitempty" jsonschema:"radar ou programme."`
	Candidat         string `json:"candidat,omitempty" jsonschema:"Identifiant de candidature. Ne vaut pas attribution."`
	Niveau           string `json:"niveau,omitempty" jsonschema:"verifier, connaitre ou stable."`
	Depuis           string `json:"depuis,omitempty" jsonschema:"Après ce jour exclu (AAAA-MM-JJ). Incompatible avec depuisEdition."`
	DepuisEdition    string `json:"depuisEdition,omitempty" jsonschema:"Après la date d’un relevé figé du Radar. Reprendre le champ edition, distinct de revisionDuSite. Incompatible avec depuis."`
	Date             string `json:"date,omitempty" jsonschema:"Jusqu’à ce jour inclus (AAAA-MM-JJ), par défaut la date d’arrêt du registre."`
	Format           string `json:"format,omitempty" jsonschema:"court (deux pièces maximum par entrée) ou dossier (toutes ses pièces)."`
	Limit            int    `json:"limit,omitempty" jsonschema:"Nombre d’entrées de 1 à 12, 5 par défaut."`
	Offset           int    `json:"offset,omitempty" jsonschema:"Position suivant, avec expectedRevision obligatoire après la première page."`
	ExpectedRevision string `json:"expectedRevision,omitempty" jsonschema:"Révision du site de la première page."`
}

type watchVerifyArgs struct {
	Ref              string `json:"ref,omitempty" jsonschema:"Identifiant exact, exclusif avec question."`
	Question         string `json:"question,omitempty" jsonschema:"Question suivie complète ou mots pour retrouver sa ref. Exclusif avec ref."`
	Date             string `json:"date,omitempty" jsonschema:"Lecture au jour exact (AAAA-MM-JJ), sans interpolation. Omettre pour la réponse courante."`
	Format           string `json:"format,omitempty" jsonschema:"court (deux pièces maximum) ou dossier (toutes ses pièces)."`
	ExpectedRevision string `json:"expectedRevision,omitempty" jsonschema:"Révision du site attendue."`
}

type watchLink struct {
	Ref      string `json:"ref"`
	Question string `json:"question"`
	URL      string `json:"url"`
}

type watchEntry struct {
	watchLink
	Domaine      string       `json:"domaine"`
	Candidats    []string     `json:"candidats"`
	Date         string       `json:"date"`
	Nature       string       `json:"nature" jsonschema:"actuel, edition conservée, reconstitution ou document (date de la pièce uniquement)."`
	Etat         string       `json:"etat"`
	Apres        string       `json:"apres"`
	Methode      string       `json:"methode"`
	Limites      []string     `json:"limites"`
	Pieces       []watchPiece `json:"pieces"`
	TotalPieces  int          `json:"totalPieces"`
	ID           string       `json:"id,omitempty"`
	URLEvenement string       `json:"urlEvenement,omitempty"`
	Edition      string       `json:"edition,omitempty"`
	Niveau       string       `json:"niveau,omitempty"`
	Causes       []string     `json:"causes,omitempty"`
	Avant        *string      `json:"avant,omitempty"`
	Motif        string       `json:"motif,omitempty"`
	Evenements   int          `json:"evenements,omitempty" jsonschema:"En briefing, nombre d’événements retenus pour ce sujet avant regroupement."`
}

type watchResult struct {
	Etat          string       `json:"etat"`
	Arret         string       `json:"arret"`
	Depuis        string       `json:"depuis,omitempty"`
	DepuisEdition string       `json:"depuisEdition,omitempty"`
	Date          string       `json:"date"`
	Total         int          `json:"total"`
	Offset        int          `json:"offset"`
	Suivant       *int         `json:"suivant"`
	Resultats     []watchEntry `json:"resultats"`
	Suggestions   []watchLink  `json:"suggestions"`
	Limites       []string     `json:"limites"`
}

func (c *snapshot) watchStart(revision, date, format string) (*watchRegister, watchResult, error) {
	var out watchResult
	if err := c.checkRevision(revision); err != nil {
		return nil, out, err
	}
	if date != "" && !dayOK(date) || format != "" && format != "court" && format != "dossier" {
		return nil, out, errFilter
	}
	r, err := c.watchRegister()
	if err != nil {
		return nil, out, err
	}
	out = watchResult{Etat: "lecture-indisponible", Date: date, Resultats: []watchEntry{}, Suggestions: []watchLink{}, Limites: []string{}}
	if r == nil {
		out.Limites = append(out.Limites, "Le registre des questions suivies est indisponible dans cette édition.")
	} else {
		out.Arret = r.AsOf
		if out.Date == "" {
			out.Date = r.AsOf
		}
	}
	return r, out, nil
}

func (s *watchSubject) link() watchLink {
	return watchLink{Ref: s.Ref, Question: s.Question, URL: s.URL}
}

func (s *watchSubject) entry(e *watchEvent, format string) watchEntry {
	row := watchEntry{watchLink: s.link(), Domaine: s.Domaine, Candidats: s.Candidats, Methode: s.Methode}
	if e == nil {
		row.Date, row.Nature, row.Etat, row.Apres, row.Pieces, row.Limites = s.Date, "actuel", s.Etat, s.Reponse, s.Pieces, s.Limites
	} else {
		row.ID, row.URLEvenement = e.ID, site+"/radar/changements/#"+e.ID
		row.Date, row.Nature, row.Etat, row.Apres, row.Pieces = e.Date, e.Nature, e.Etat, e.Apres, e.Pieces
		row.Niveau, row.Causes, row.Edition, row.Avant, row.Motif = e.Niveau, e.Causes, e.Edition, e.Avant, e.Motif
		// Never project today's editorial answer or missing evidence onto an older document.
		row.Limites = []string{}
		switch e.Nature {
		case "document":
			row.Limites = []string{"Date de la pièce. Elle ne date pas la réponse de Polradar à cette question."}
		case "reconstitution":
			row.Limites = append([]string{"Reconstitution avec les données et corrections de cette édition."}, s.Limites...)
		case "edition":
			row.Methode = e.Methode
			row.Limites = slices.Clone(e.Limites)
		}
	}
	row.TotalPieces = len(row.Pieces)
	if format != "dossier" && row.TotalPieces > 2 {
		row.Pieces = row.Pieces[:2]
		row.Limites = append(slices.Clone(row.Limites), "Pièces partielles. Utilisez format=dossier pour les lire toutes.")
	}
	return row
}

func (c *snapshot) watchChanges(a watchArgs) (any, bool, error)  { return c.watchList(a, false) }
func (c *snapshot) watchBriefing(a watchArgs) (any, bool, error) { return c.watchList(a, true) }

func (c *snapshot) watchList(a watchArgs, briefing bool) (any, bool, error) {
	if a.Ref != "" && !watchValidID(a.Ref) || a.Candidat != "" && !watchValidID(a.Candidat) ||
		a.Domaine != "" && a.Domaine != "radar" && a.Domaine != "programme" || a.Niveau != "" && !slices.Contains(watchLevels, a.Niveau) ||
		a.Depuis != "" && (!dayOK(a.Depuis) || a.DepuisEdition != "") || a.DepuisEdition != "" && !commitID.MatchString(a.DepuisEdition) ||
		a.Limit < 0 || a.Limit > watchLimit || a.Offset < 0 || a.Offset > maxPageOffset || a.Offset > 0 && a.ExpectedRevision == "" {
		return nil, false, errFilter
	}
	r, out, err := c.watchStart(a.ExpectedRevision, a.Date, a.Format)
	if err != nil || r == nil {
		return out, true, err
	}
	out.Offset, out.Depuis, out.DepuisEdition = a.Offset, a.Depuis, a.DepuisEdition
	if a.DepuisEdition != "" {
		out.Depuis = r.editions[a.DepuisEdition]
		if out.Depuis == "" {
			return nil, false, errors.New("Relevé inconnu. Reprenez edition sur une entrée figée du Radar ou indiquez depuis avec une date.")
		}
		out.Limites = append(out.Limites, "Les événements du jour du relevé sont exclus. Aucune comparaison à l’intérieur de cette journée.")
	}
	if out.Depuis > out.Date || out.Date > r.AsOf {
		return nil, false, errors.New("Vérifiez les bornes. La fin doit suivre ou égaler le début et rester dans la période couverte.")
	}
	rows := []*watchEvent{}
	counts := map[string]int{}
	for i := range r.Evenements {
		e := &r.Evenements[i]
		s := r.subjects[e.Ref]
		if e.Date <= out.Depuis || e.Date > out.Date || a.Ref != "" && e.Ref != a.Ref || a.Domaine != "" && s.Domaine != a.Domaine ||
			a.Candidat != "" && !slices.Contains(s.Candidats, a.Candidat) || a.Niveau != "" && e.Niveau != a.Niveau {
			continue
		}
		rows = append(rows, e)
		counts[e.Ref]++
	}
	slices.SortFunc(rows, func(a, b *watchEvent) int {
		if briefing && a.Niveau != b.Niveau {
			return cmp.Compare(slices.Index(watchLevels, a.Niveau), slices.Index(watchLevels, b.Niveau))
		}
		return cmp.Or(cmp.Compare(b.Date, a.Date), cmp.Compare(a.ID, b.ID))
	})
	if briefing {
		seen := map[string]bool{}
		rows = slices.DeleteFunc(rows, func(e *watchEvent) bool {
			if seen[e.Ref] {
				return true
			}
			seen[e.Ref] = true
			return false
		})
		out.Limites = append(out.Limites, "Par question, événement le plus récent du niveau prioritaire. Utilisez polradar_verify pour la réponse actuelle.")
	}
	out.Total = len(rows)
	if a.Limit == 0 {
		a.Limit = 5
	}
	out.Suivant = nextPageOffset(a.Offset, a.Limit, out.Total)
	if out.Suivant != nil && !briefing {
		out.Limites = append(out.Limites, "Extrait du plus récent au plus ancien. À date égale, aucun ordre horaire n’est établi. Pour continuer, utilisez suivant comme offset avec la même révision.")
	}
	for _, e := range rows[min(a.Offset, out.Total):min(a.Offset+a.Limit, out.Total)] {
		row := r.subjects[e.Ref].entry(e, a.Format)
		if briefing {
			row.Evenements = counts[e.Ref]
		}
		out.Resultats = append(out.Resultats, row)
	}
	out.Etat = "ok"
	if out.Total == 0 {
		out.Etat = "sans-resultat"
		out.Limites = append(out.Limites, "Aucun événement correspondant dans les questions suivies. La couverture est partielle.")
	}
	return out, out.Total == 0, nil
}

// Preserve negations, numbers, signs and punctuation when accepting a
// question. Only loose suggestions can use lexical matching.
func watchWording(s string) string {
	return strings.TrimSpace(strings.TrimSuffix(strings.Join(strings.Fields(accents.Replace(strings.ToLower(s))), " "), "?"))
}

// A milestone can predate the first change. Reuse the Radar's signed
// readings and evidence selection, without interpolating between days.
func (c *snapshot) watchMilestone(s *watchSubject, date, format string) (*watchEntry, error) {
	d, err := c.radarExplorer()
	if err != nil {
		return nil, err
	}
	citations, err := c.validatedCitations(d)
	if err != nil {
		return nil, err
	}
	for _, x := range citations {
		if x.Ref != s.Ref {
			continue
		}
		if x.Question != s.Question || s.Date != x.Actuel.Arret {
			return nil, invalidCorpus
		}
		for _, step := range x.Jalons {
			if step.Arret != date {
				continue
			}
			reading := *s
			reading.Date, reading.Reponse = step.Arret, step.Conclusion
			reading.Etat = map[string]string{"verifie": "valable", "contredit": "contredite", "partiel": "nuancer", "indetermine": "indeterminee"}[step.Verdict]
			reading.Limites = append(slices.Clone(step.Limites), "Reconstitution avec les données et corrections de cette édition.")
			reading.Pieces = []watchPiece{}
			for _, p := range step.evidence("reconstitution") {
				reading.Pieces = append(reading.Pieces, watchPiece{Titre: p["institut"].(string), URL: p["source"].(string), Passage: p["description"].(string)})
			}
			reading.Pieces = append(reading.Pieces, watchPiece{Titre: "Périmètre et détail des calculs", URL: s.URL, Passage: s.Question})
			entry := reading.entry(nil, format)
			entry.Nature = "reconstitution"
			return &entry, nil
		}
		return nil, nil
	}
	return nil, invalidCorpus
}

func (c *snapshot) watchVerify(a watchVerifyArgs) (any, bool, error) {
	if (a.Ref == "") == (a.Question == "") || a.Ref != "" && !watchValidID(a.Ref) ||
		a.Question != "" && (normalize(a.Question) == "" || utf8.RuneCountInString(a.Question) > watchQuestionLimit || strings.ContainsFunc(a.Question, unicode.IsControl)) {
		return nil, false, errFilter
	}
	r, out, err := c.watchStart(a.ExpectedRevision, a.Date, a.Format)
	if err != nil || r == nil {
		return out, true, err
	}
	s := r.subjects[a.Ref]
	if a.Question != "" {
		exact := []*watchSubject{}
		words := strings.Fields(normalize(a.Question))
		for i := range r.Sujets {
			item := &r.Sujets[i]
			if watchWording(item.Question) == watchWording(a.Question) {
				exact = append(exact, item)
			}
			label := " " + normalize(item.Question+" "+item.Ref+" "+strings.Join(item.Candidats, " ")) + " "
			if len(out.Suggestions) < watchLimit && !slices.ContainsFunc(words, func(word string) bool { return !strings.Contains(label, " "+word+" ") }) {
				out.Suggestions = append(out.Suggestions, item.link())
			}
		}
		if len(exact) == 1 {
			s = exact[0]
			out.Suggestions = []watchLink{}
		}
	}
	if s == nil {
		out.Etat = "sans-resultat"
		if len(out.Suggestions) > 0 {
			out.Etat = "a-preciser"
			out.Limites = append(out.Limites, "Demandez quelle question retenir, puis reprenez sa ref. Les suggestions ne vérifient aucune affirmation.")
		} else {
			out.Limites = append(out.Limites, "Question absente du registre suivi. Consultez polradar_answer pour les autres recherches.")
		}
		return out, true, nil
	}
	var e *watchEvent
	if a.Date != "" {
		// A dated speech or ballot is not a dated verification. Prefer the
		// preserved reading over a reconstruction made after a correction.
		for i := range r.Evenements {
			item := &r.Evenements[i]
			if item.Ref != s.Ref || item.Date != a.Date || item.Nature == "document" || slices.Contains(item.Causes, "correction") || slices.Contains(item.Causes, "methode") {
				continue
			}
			if e == nil || item.Nature == "edition" {
				e = item
			}
		}
		if e == nil && s.Domaine == "radar" && a.Date <= s.Date {
			milestone, err := c.watchMilestone(s, a.Date, a.Format)
			if err != nil {
				return nil, false, err
			}
			if milestone != nil {
				out.Etat, out.Total = "ok", 1
				out.Resultats = append(out.Resultats, *milestone)
				return out, false, nil
			}
		}
		if e == nil {
			out.Limites = append(out.Limites, "Aucune lecture conservée ou reconstituée à cette date. Omettez date pour consulter la réponse courante.")
			out.Suggestions = append(out.Suggestions, s.link())
			return out, true, nil
		}
	}
	out.Etat, out.Total = "ok", 1
	out.Resultats = append(out.Resultats, s.entry(e, a.Format))
	return out, false, nil
}
