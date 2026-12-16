package main

import (
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

const (
	changesTool        = "polradar_changes"
	briefingTool       = "polradar_briefing"
	verifyTool         = "polradar_verify"
	watchLimit         = 12
	watchIDLimit       = 160
	watchQuestionLimit = 350
)

var watchNames = []string{changesTool, briefingTool, verifyTool}
var watchID = regexp.MustCompile("^[a-z0-9]+(-[a-z0-9]+)*$")
var watchLocalURL = regexp.MustCompile("^/[a-z0-9][a-z0-9-./_]*(#[a-z0-9-]+)?$")
var watchLevels = []string{"verifier", "connaitre", "stable"} // Priority order for the briefing.
var watchStates = []string{"valable", "nuancer", "contredite", "actualisee", "indeterminee"}
var watchCauses = []string{"enquete", "declaration", "programme", "correction", "methode", "periode", "vote", "document"}

type watchPiece struct {
	Titre   string `json:"titre"`
	URL     string `json:"url"`
	Passage string `json:"passage"`
}

type watchSubject struct {
	Ref, Domaine, Question, URL, Date, Etat, Reponse, Methode string
	Candidats, Limites                                        []string
	Pieces                                                    []watchPiece
}

type watchEvent struct {
	Methode                                                    string
	Limites                                                    []string
	ID, Ref, Date, Nature, Edition, Niveau, Etat, Apres, Motif string
	Avant                                                      *string
	Causes                                                     []string
	Pieces                                                     []watchPiece
}

type watchRegister struct {
	Version            int
	SourceCommit, AsOf string
	Sujets             []watchSubject
	Evenements         []watchEvent
	subjects           map[string]*watchSubject
	editions           map[string]string
}

func watchValidID(s string) bool { return len(s) <= watchIDLimit && watchID.MatchString(s) }

func watchText(s string) bool {
	return strings.TrimSpace(s) != "" && len(s) <= 4096 && !strings.ContainsFunc(s, unicode.IsControl) && !strings.ContainsAny(s, "<>")
}

func watchPieces(pieces []watchPiece) bool {
	if len(pieces) == 0 || len(pieces) > 32 {
		return false
	}
	for i := range pieces {
		p := &pieces[i]
		if !watchText(p.Titre) || !watchText(p.Passage) {
			return false
		}
		if strings.HasPrefix(p.URL, "/") {
			if !watchLocalURL.MatchString(p.URL) || strings.Contains(p.URL, "..") {
				return false
			}
			p.URL = answerPageURL(p.URL)
		}
		if publicOpinionURL(p.URL) == nil {
			return false
		}
	}
	return true
}

func (s *watchSubject) valid(asOf string) bool {
	if !watchValidID(s.Ref) || !watchText(s.Question) || utf8.RuneCountInString(s.Question) > watchQuestionLimit ||
		!dayOK(s.Date) || s.Date > asOf || !slices.Contains(watchStates, s.Etat) || !watchText(s.Methode) || !watchText(s.Reponse) ||
		s.Candidats == nil || len(s.Candidats) > 64 || s.Limites == nil || len(s.Limites) > 12 || !watchPieces(s.Pieces) {
		return false
	}
	for i, id := range s.Candidats {
		if !watchValidID(id) || slices.Contains(s.Candidats[:i], id) {
			return false
		}
	}
	for _, note := range s.Limites {
		if !watchText(note) {
			return false
		}
	}
	s.URL = answerPageURL(s.URL)
	return s.Domaine == "radar" && s.URL == site+"/radar/citations/"+s.Ref+"/" ||
		s.Domaine == "programme" && s.URL == site+"/questions-suivies/"+s.Ref+"/"
}

func (e *watchEvent) valid(asOf string) bool {
	if e.Nature == "edition" {
		if !commitID.MatchString(e.Edition) || !watchText(e.Methode) || len(e.Limites) == 0 || len(e.Limites) > 12 {
			return false
		}
		for _, v := range e.Limites {
			if !watchText(v) {
				return false
			}
		}
	} else if e.Edition != "" || e.Methode != "" || len(e.Limites) != 0 {
		return false
	}
	if !watchValidID(e.ID) || !dayOK(e.Date) || e.Date > asOf ||
		!slices.Contains([]string{"edition", "document", "reconstitution"}, e.Nature) ||
		!slices.Contains(watchLevels, e.Niveau) || !slices.Contains(watchStates, e.Etat) ||
		len(e.Causes) == 0 || len(e.Causes) > len(watchCauses) || !watchText(e.Apres) || !watchText(e.Motif) ||
		e.Avant != nil && !watchText(*e.Avant) || !watchPieces(e.Pieces) {
		return false
	}
	for i, c := range e.Causes {
		if !slices.Contains(watchCauses, c) || slices.Contains(e.Causes[:i], c) {
			return false
		}
	}
	return true
}

// Read only from this snapshot. An older edition can lack the feature;
// a present but unreadable, malformed or mismatched register is an error.
func (c *snapshot) watchRegister() (*watchRegister, error) {
	path := filepath.Join(c.root, "api", "changements.json")
	info, err := os.Lstat(path)
	if os.IsNotExist(err) {
		return nil, nil
	}
	if err != nil || !info.Mode().IsRegular() {
		return nil, invalidCorpus
	}
	var r watchRegister
	if readData(path, 2<<20, &r) != nil || r.Version != 1 || r.SourceCommit != c.commit || !dayOK(r.AsOf) ||
		len(r.Sujets) == 0 || len(r.Sujets) > 256 || r.Evenements == nil || len(r.Evenements) > 5000 {
		return nil, invalidCorpus
	}
	r.subjects = map[string]*watchSubject{}
	r.editions = map[string]string{}
	for i := range r.Sujets {
		s := &r.Sujets[i]
		if !s.valid(r.AsOf) || r.subjects[s.Ref] != nil {
			return nil, invalidCorpus
		}
		r.subjects[s.Ref] = s
	}
	seen := map[string]bool{}
	for i := range r.Evenements {
		e := &r.Evenements[i]
		s := r.subjects[e.Ref]
		if seen[e.ID] || s == nil || !e.valid(r.AsOf) || (s.Domaine == "radar") != (e.Nature != "document") {
			return nil, invalidCorpus
		}
		seen[e.ID] = true
		if e.Edition != "" && s.Domaine == "radar" {
			if day := r.editions[e.Edition]; day != "" && day != e.Date {
				return nil, invalidCorpus
			}
			r.editions[e.Edition] = e.Date
		}
	}
	return &r, nil
}
