package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func watchSample() watchRegister {
	p := watchPiece{"Page de référence", "/mesures/exemple/#version-1", "Texte daté"}
	pieces := []watchPiece{p, {"Version antérieure", "https://example.org/programme", "Point de départ"}, {"Réserve", "https://example.org/texte", "Limite déclarée"}}
	return watchRegister{
		Version: 1, SourceCommit: strings.Repeat("a", 40), AsOf: "2026-03-04",
		Sujets: []watchSubject{
			{Ref: "cite-a", Domaine: "radar", Question: "A devance-t-il toujours B ?", URL: "/radar/citations/cite-a/", Date: "2026-03-04", Etat: "contredite", Reponse: "Une exception.", Methode: "Classement", Candidats: []string{"a", "b"}, Limites: []string{"Premier tour"}, Pieces: pieces},
			{Ref: "budget", Domaine: "programme", Question: "Quel est le budget du groupe ?", URL: "/questions-suivies/budget/", Date: "2026-03-03", Etat: "nuancer", Reponse: "Une proposition du groupe.", Methode: "Relevé", Candidats: []string{}, Limites: []string{"Avant le vote"}, Pieces: pieces},
		},
		Evenements: []watchEvent{
			{ID: "archive", Methode: "Classement initial", Limites: []string{"Réserve originale"}, Ref: "cite-a", Date: "2026-03-01", Nature: "edition", Edition: strings.Repeat("b", 40), Niveau: "stable", Etat: "valable", Apres: "Lecture conservée.", Motif: "Édition d’origine.", Causes: []string{"document"}, Pieces: pieces},
			{ID: "calcul", Ref: "cite-a", Date: "2026-03-01", Nature: "reconstitution", Niveau: "verifier", Etat: "contredite", Apres: "Lecture recalculée.", Motif: "Nouvelle publication.", Causes: []string{"enquete"}, Pieces: pieces},
			{ID: "texte", Ref: "budget", Date: "2026-03-03", Nature: "document", Niveau: "connaitre", Etat: "nuancer", Apres: "Texte collectif.", Motif: "Dépôt.", Causes: []string{"programme"}, Pieces: []watchPiece{p}},
			{ID: "sortie", Ref: "cite-a", Date: "2026-03-04", Nature: "reconstitution", Niveau: "stable", Etat: "contredite", Apres: "Une exception.", Motif: "Sortie de période.", Causes: []string{"periode"}, Pieces: []watchPiece{p}},
		},
	}
}

func writeWatchSample(t *testing.T, root string, r watchRegister) {
	t.Helper()
	raw, err := json.Marshal(r)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(root, "api", "changements.json"), raw, 0600); err != nil {
		t.Fatal(err)
	}
}

func TestWatchRegisterChecks(t *testing.T) {
	c := &snapshot{root: fixture(t), commit: watchSample().SourceCommit}
	if r, err := c.watchRegister(); err != nil || r != nil {
		t.Fatal("Registre inventé")
	}
	for name, change := range map[string]func(*watchRegister){
		"source absente":       func(r *watchRegister) { r.Sujets[0].Pieces = []watchPiece{} },
		"édition sans limite":  func(r *watchRegister) { r.Evenements[0].Limites = nil },
		"édition sans méthode": func(r *watchRegister) { r.Evenements[0].Methode = "" },
		"révision":             func(r *watchRegister) { r.SourceCommit = strings.Repeat("b", 40) },
		"chemin":               func(r *watchRegister) { r.Sujets[0].URL = "//example.com/" },
		"traversée":            func(r *watchRegister) { r.Sujets[0].Pieces[0].URL = "/page/../ailleurs/" },
		"schéma":               func(r *watchRegister) { r.Sujets[0].Pieces[0].URL = "javascript:alert(1)" },
		"hôte":                 func(r *watchRegister) { r.Sujets[0].Pieces[0].URL = "https://127.0.0.1/" },
		"ambiguïté":            func(r *watchRegister) { r.Sujets = append(r.Sujets, r.Sujets[0]) },
		"référence":            func(r *watchRegister) { r.Evenements[0].Ref = "inconnue" },
		"doublon":              func(r *watchRegister) { r.Evenements = append(r.Evenements, r.Evenements[0]) },
		"causes":               func(r *watchRegister) { r.Evenements[0].Causes = []string{"document", "document"} },
		"date":                 func(r *watchRegister) { r.Evenements[0].Date = "2026-02-29" },
		"avenir":               func(r *watchRegister) { r.Evenements[0].Date = "2026-03-05" },
		"édition":              func(r *watchRegister) { r.Evenements[1].Edition = r.SourceCommit },
		"texte":                func(r *watchRegister) { r.Evenements[0].Apres = "<img>" },
	} {
		t.Run(name, func(t *testing.T) {
			r := watchSample()
			change(&r)
			writeWatchSample(t, c.root, r)
			if _, err := c.watchRegister(); !errors.Is(err, invalidCorpus) {
				t.Fatal("Registre invalide accepté")
			}
		})
	}
}

type watchParams = map[string]any

func watchCall(t *testing.T, h http.Handler, name string, args watchParams, revision, expected string) watchResult {
	t.Helper()
	w := runTool(h, name, args)
	var msg struct {
		Result struct {
			IsError           bool
			StructuredContent struct {
				RevisionDuSite string
				SansResultat   bool
				Donnees        watchResult
			}
			Meta map[string]toolFailureMetadata `json:"_meta"`
		}
		Error json.RawMessage
	}
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &msg) != nil || msg.Error != nil {
		t.Fatalf("Appel %s : enveloppe incorrecte %.320s", name, w.Body)
	}
	if expected == "revision_changee" || expected == "parametre_invalide" || expected == "service_indisponible" {
		meta := msg.Result.Meta["polradar.fr/erreur"]
		if !msg.Result.IsError || meta.Code != expected || expected == "revision_changee" && meta.Revision != revision {
			t.Fatalf("%s : erreur %s attendue, obtenu %.350s", name, expected, w.Body)
		}
		return watchResult{}
	}
	o := msg.Result.StructuredContent
	d := o.Donnees
	if msg.Result.IsError || o.RevisionDuSite != revision || d.Etat != expected || o.SansResultat != (expected != "ok") || d.Resultats == nil || d.Suggestions == nil || d.Limites == nil || o.SansResultat && len(d.Resultats) != 0 {
		t.Fatalf("%s : réponse %s attendue, obtenu %.420s", name, expected, w.Body)
	}
	return d
}

func TestWatchContract(t *testing.T) {
	root := fixture(t)
	r := watchSample()
	h := protocol(&store{root: root}, openUsage(t.TempDir(), time.Now()))
	run := func(name string, args watchParams, expected string) watchResult {
		t.Helper()
		return watchCall(t, h, name, args, r.SourceCommit, expected)
	}
	run(changesTool, watchParams{}, "lecture-indisponible")
	writeWatchSample(t, root, r)
	for _, a := range []watchParams{{"limit": 0}, {"limit": 13}, {"offset": 1}, {"date": "2026-02-29"}, {"date": "2026-03-05"}, {"depuis": "2026-03-03", "date": "2026-03-02"}, {"depuisEdition": r.SourceCommit}, {"depuis": "2026-01-01", "depuisEdition": r.Evenements[0].Edition}, {"ref": "../budget"}, {"niveau": "urgent"}, {"format": "long"}, {"domaine": "tous"}, {"query": "budget"}} {
		for _, tool := range []string{changesTool, briefingTool} {
			run(tool, a, "parametre_invalide")
		}
	}
	for _, a := range []watchParams{{}, {"ref": ""}, {"question": " ? "}, {"ref": "cite-a", "question": "budget"}, {"question": strings.Repeat("a", 351)}, {"ref": "cite-a", "offset": 0}, {"ref": "cite-a", "date": "2026-99-99"}} {
		run(verifyTool, a, "parametre_invalide")
	}
	first := run(changesTool, watchParams{"limit": 1}, "ok")
	if len(first.Limites) == 0 || !strings.Contains(first.Limites[0], "aucun ordre horaire") || first.Total != 4 || first.Suivant == nil || *first.Suivant != 1 || first.Resultats[0].ID != "sortie" {
		t.Fatal(first)
	}
	second := run(changesTool, watchParams{"limit": 1, "offset": *first.Suivant, "expectedRevision": r.SourceCommit}, "ok")
	if second.Resultats[0].ID != "texte" || second.Resultats[0].Pieces[0].URL != site+"/mesures/exemple/#version-1" {
		t.Fatal(second)
	}
	filtered := run(changesTool, watchParams{"depuisEdition": r.Evenements[0].Edition, "date": "2026-03-03"}, "ok")
	if filtered.Depuis != "2026-03-01" || filtered.Total != 1 || filtered.Resultats[0].ID != "texte" {
		t.Fatal(filtered)
	}
	run(changesTool, watchParams{"depuis": r.AsOf}, "sans-resultat")
	run(changesTool, watchParams{"candidat": "a", "domaine": "programme"}, "sans-resultat")
	b := run(briefingTool, watchParams{}, "ok")
	if b.Total != 2 || b.Resultats[0].ID != "calcul" || b.Resultats[0].Evenements != 3 || b.Resultats[1].ID != "texte" {
		t.Fatal(b)
	}
	dated := run(verifyTool, watchParams{"ref": "cite-a", "date": "2026-03-01"}, "ok").Resultats[0]
	if dated.Methode != "Classement initial" || len(dated.Limites) != 2 || dated.Limites[0] != "Réserve originale" || dated.Nature != "edition" || dated.Apres != "Lecture conservée." || len(dated.Pieces) != 2 || dated.TotalPieces != 3 {
		t.Fatal(dated)
	}
	current := run(verifyTool, watchParams{"question": "A devance-t-il toujours B?", "format": "dossier"}, "ok").Resultats[0]
	if current.Nature != "actuel" || current.Apres != "Une exception." || len(current.Pieces) != 3 || current.Ref != "cite-a" {
		t.Fatal(current)
	}
	run(verifyTool, watchParams{"ref": "budget", "date": "2026-03-03"}, "lecture-indisponible")
	run(verifyTool, watchParams{"question": "A ne devance jamais B"}, "sans-resultat")
	if len(run(verifyTool, watchParams{"question": "budget"}, "a-preciser").Suggestions) != 1 {
		t.Fatal("Suggestion absente")
	}
	r.SourceCommit = strings.Repeat("b", 40)
	writeWatchSample(t, root, r)
	run(changesTool, watchParams{}, "service_indisponible")
}
