package main

import (
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

const evolutionMethod = "evolutions-premier-tour-v1"

var evolutionKey = regexp.MustCompile(`^[a-zA-Z0-9_.:-]{1,200}$`)

type radarEvolutions struct {
	Version                           int
	SourceCommit, AsOf, MethodVersion string
	Fiches                            []radarEvolution
	byID                              map[string]*radarEvolution
}

type radarEvolution struct {
	ID, Theme, Cle, Date, Observation, Frequence string
	Titre, Constat, Limite, Etat                 string
	Candidats, Preuves                           []string
	cause, family                                string
	families                                     []string
	counts                                       variationCount
	followup                                     radarFollowup
}

func evolutionSection(theme string) string {
	switch theme {
	case "tendance", "genealogie", "questionnaires":
		return "series"
	case "duree", "historique":
		return "duree"
	}
	return ""
}

func evolutionFamily(family string) bool {
	return slices.Contains([]string{"droite-centre", "centre", "gauche-hors-lfi", "gauche-hors-npa"}, family)
}

func (f *radarEvolution) day() string {
	if f.Theme == "historique" {
		return f.Observation
	}
	return f.Date
}

func (f *radarEvolution) link(d *explorerData) string {
	return site + "/radar/evolutions/#vue=" + evolutionSection(f.Theme) + "&ref=" + f.ID + "&edition=" + d.SourceCommit
}

// A statement can change when a witness expires. Verify both sides of
// the transition against every test, not just the published examples.
func (f *radarEvolution) validHistory(d *explorerData) bool {
	id := f.Candidats[0]
	if len(f.Candidats) != 1 || !slices.Contains([]string{"toujours", "parfois", "jamais"}, f.Frequence) ||
		!validExplorerDay(f.Observation) || f.Observation < f.Date || f.Observation > d.AsOf ||
		f.Cle != id+":"+f.Frequence+":"+f.Observation {
		return false
	}
	start := windowStart(f.Observation, 30)
	prior := windowStart(f.Observation, 31)
	var before, after []*explorerRow
	for i := range d.Rows {
		r := &d.Rows[i]
		if r.Round != "premier" || r.Published > f.Observation || r.End < prior || r.score(id) == nil {
			continue
		}
		if r.Published < f.Observation {
			before = append(before, r)
		}
		if r.End >= start {
			after = append(after, r)
		}
	}
	for _, key := range f.Preuves {
		r := d.rows[key]
		if r.End < prior || r.End < start && r.Published == f.Observation || r.score(id) == nil {
			return false
		}
	}
	verdict := func(v variationCount) string {
		if v.Total == 0 {
			return "absent"
		}
		return pathVerdict(f.Frequence, map[string]int{"oui": v.Yes, "non": v.No, "indetermine": v.Unknown})
	}
	f.counts = variationCounts(after, id)
	if verdict(f.counts) != f.Etat || verdict(variationCounts(before, id)) == f.Etat {
		return false
	}
	added := slices.ContainsFunc(after, func(r *explorerRow) bool { return r.Published == f.Observation })
	removed := slices.ContainsFunc(before, func(r *explorerRow) bool { return r.End == prior })
	switch {
	case added && removed:
		f.cause = "mixte"
	case added:
		f.cause = "publication"
	case removed:
		f.cause = "expiration"
	default:
		return false
	}
	return true
}

func sameEvolutionScope(a, b *explorerRow, doc *analysisDocument) bool {
	x, y := doc.byID[a.ID], doc.byID[b.ID]
	scope, _ := x["leadScope"].(string)
	basis, _ := x["leadBasis"].(string)
	return a.Institute == b.Institute && a.Survey != b.Survey && a.End < b.Start && a.Published <= b.Published && rosterID(a) == rosterID(b) &&
		scope != "" && scope == y["leadScope"] && basis != "" && basis == y["leadBasis"]
}

// Rejoin each proof with the immutable explorer and the verified question.
// The public edition supplies copy, not links, counts or candidate identities.
func (f *radarEvolution) valid(d *explorerData, doc *analysisDocument) bool {
	if !evolutionKey.MatchString(f.Cle) || f.ID != readingID("evo", f.Theme, f.Cle) || len(f.Candidats) == 0 || len(f.Candidats) > len(d.names) ||
		len(f.Preuves) == 0 || len(f.Preuves) > 32 || f.Theme != "historique" && (f.Frequence != "" || f.Observation != "") {
		return false
	}
	for _, text := range []string{f.Titre, f.Constat, f.Limite} {
		if !radarText(text) || strings.TrimSpace(text) == "" || utf8.RuneCountInString(text) > 600 {
			return false
		}
	}
	latest := ""
	for i, key := range f.Preuves {
		r := d.rows[key]
		if r == nil || r.Round != "premier" || doc.questionnaires[key] == "" || slices.Contains(f.Preuves[:i], key) {
			return false
		}
		latest = max(latest, r.Published)
	}
	if f.Date != latest {
		return false
	}
	for i, id := range f.Candidats {
		if id == collective || d.names[id] == "" || slices.Contains(f.Candidats[:i], id) || !slices.ContainsFunc(f.Preuves, func(key string) bool { return d.rows[key].score(id) != nil }) {
			return false
		}
	}
	a := d.rows[f.Preuves[0]]
	switch f.Theme {
	case "historique":
		return f.validHistory(d)
	case "duree":
		if len(f.Candidats) != 1 || len(f.Preuves) < 2 || !slices.Contains([]string{"confirme", "inverse", "non-confirme", "isole", "indetermine"}, f.Etat) {
			return false
		}
		for i, key := range f.Preuves {
			if d.rows[key].score(f.Candidats[0]) == nil || i > 0 && !sameEvolutionScope(d.rows[f.Preuves[i-1]], d.rows[key], doc) {
				return false
			}
		}
		return true
	case "genealogie":
		family, survey, ok := strings.Cut(f.Cle, ":")
		f.family = family
		return ok && evolutionFamily(family) && f.Etat == "hypothese" && !slices.ContainsFunc(f.Preuves, func(key string) bool { return d.rows[key].Survey != survey })
	case "tendance", "questionnaires":
		if len(f.Preuves) != 2 {
			return false
		}
		b := d.rows[f.Preuves[1]]
		key := a.ID + ":" + b.ID
		if f.Theme == "questionnaires" {
			if f.Cle != key {
				return false
			}
			if f.Etat != "comparable" {
				return f.Etat == "incomplet" || f.Etat == "variante" && a.Survey == b.Survey || f.Etat == "distinct" && a.Survey != b.Survey
			}
		} else if len(f.Candidats) != 1 || f.Cle != f.Candidats[0]+":"+key || f.Etat != "comparable" {
			return false
		}
		return sameEvolutionScope(a, b, doc) && slices.ContainsFunc(d.Changes, func(v explorerChange) bool { return v.A == a.ID && v.B == b.ID && slices.Contains(f.Candidats, v.ID) })
	}
	return false
}

// The state for a lifetime is that of the first following wave. The latest
// wave can disagree. Check both the original signal and the complete path.
func (c *snapshot) evolutionFollowups(d *explorerData, facts map[string]*radarEvolution) bool {
	var log signalDocument
	var paths radarPathDocument
	if readData(filepath.Join(c.root, "api", "radar", "signaux.json"), 4<<20, &log) != nil || !d.validSignals(&log) ||
		readData(filepath.Join(c.root, "api", "radar", "parcours.json"), 4<<20, &paths) != nil || paths.Version != 1 || paths.AsOf != d.AsOf || paths.SourceCommit != d.SourceCommit || paths.MethodVersion != d.MethodVersion || len(paths.Followups) != len(log.Signals) {
		return false
	}
	for i, s := range log.Signals {
		if !slices.Contains([]string{"entree", "sortie", "ordre", "variation"}, s.Kind) {
			continue
		}
		f, p := facts[s.ID], paths.Followups[i]
		if f == nil || p.ID != s.ID || !slices.Equal(s.People, f.Candidats) || len(s.Rows) != 2 || !slices.Equal(s.Rows, f.Preuves[:2]) || len(f.Preuves) != 2+len(p.Steps) {
			return false
		}
		start, _ := time.Parse(time.DateOnly, s.Date)
		if start.AddDate(0, 0, p.Age).Format(time.DateOnly) != d.AsOf {
			return false
		}
		state := "isole"
		for j, step := range p.Steps {
			id := f.Preuves[j+2]
			if len(step.Rows) != 1 || step.Rows[0] != id || step.Date != d.rows[id].Published || step.Date <= s.Date ||
				start.AddDate(0, 0, step.Days).Format(time.DateOnly) != step.Date ||
				!slices.Contains([]string{"confirme", "inverse", "non-confirme", "indetermine"}, step.Status) {
				return false
			}
			if j == 0 {
				state = step.Status
			}
		}
		if f.Etat != state {
			return false
		}
		f.followup = p
		delete(facts, s.ID)
	}
	return len(facts) == 0
}

func (c *snapshot) evolutionData(d *explorerData, analysis *analysisDocument) (*radarEvolutions, error) {
	c.extraMu.Lock()
	defer c.extraMu.Unlock()
	if c.evolutions != nil {
		return c.evolutions, nil
	}
	doc := new(radarEvolutions)
	if readData(filepath.Join(c.root, "api", "radar", "evolutions.json"), 2<<20, doc) != nil || doc.Version != 1 || doc.MethodVersion != evolutionMethod || doc.SourceCommit != d.SourceCommit || doc.AsOf != d.AsOf || doc.Fiches == nil {
		return nil, invalidCorpus
	}
	slices.SortStableFunc(doc.Fiches, func(a, b radarEvolution) int { return strings.Compare(b.day(), a.day()) })
	doc.byID = map[string]*radarEvolution{}
	durations := map[string]*radarEvolution{}
	for i := range doc.Fiches {
		f := &doc.Fiches[i]
		if doc.byID[f.ID] != nil || !f.valid(d, analysis) {
			return nil, invalidCorpus
		}
		if f.Theme == "duree" {
			durations[f.Cle] = f
		}
		doc.byID[f.ID] = f
	}
	doc.indexQuestionnaireFamilies()
	if !c.evolutionFollowups(d, durations) {
		return nil, invalidCorpus
	}
	c.evolutions = doc
	return doc, nil
}

// Only explicitly named hypotheses shared by both tests qualify.
// Keep memberships independent of dates, candidate names and institutes.
func (doc *radarEvolutions) indexQuestionnaireFamilies() {
	byTest := map[string][]string{}
	for i := range doc.Fiches {
		f := &doc.Fiches[i]
		if f.Theme != "genealogie" {
			continue
		}
		for _, id := range f.Preuves {
			byTest[id] = append(byTest[id], f.family)
		}
	}
	for i := range doc.Fiches {
		f := &doc.Fiches[i]
		if f.Theme != "questionnaires" {
			continue
		}
		for _, family := range byTest[f.Preuves[0]] {
			if slices.Contains(byTest[f.Preuves[1]], family) {
				f.families = append(f.families, family)
			}
		}
	}
}
