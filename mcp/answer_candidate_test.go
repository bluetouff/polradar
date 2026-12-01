package main

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"
)

func TestPublishedCandidateBiographies(t *testing.T) {
	data := &store{root: publishedSite(t)}
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if !slices.ContainsFunc(c.Candidates, func(person candidate) bool { return len(person.Biography) > 0 }) {
		t.Skip("édition antérieure aux notices biographiques")
	}
	for _, person := range c.Candidates {
		t.Run(person.ID, func(t *testing.T) {
			if len(person.Biography) < 1 || len(person.Biography) > answerBiographyLimit {
				t.Fatal("nombre d’éléments biographiques invalide")
			}
			h := handler(data, openUsage(t.TempDir(), time.Now()))
			got := answerThroughTransports(t, h, "Quel est le parcours de "+person.Name+" ?", c.commit)
			expectComparisonFields(t, got.Data, map[string]any{
				"/intention":       "candidature",
				"/etat":            "documente",
				"/resultats/0/id":  person.ID,
				"/resultats/0/url": site + "/candidats/" + person.ID + "/",
			})
			for i, fact := range person.Biography {
				path := fmt.Sprintf("/resultats/0/biographie/%d/", i)
				proof := c.answerCitation(fact.Reference)
				if proof.URL == "" || proof.Passage == "" || proof.Document == "" {
					t.Fatal("source biographique incomplète")
				}
				expectComparisonFields(t, got.Data, map[string]any{
					path + "texte":          fact.Text,
					path + "source/id":      fact.Reference.SourceID,
					path + "source/url":     proof.URL,
					path + "source/passage": fact.Reference.Locator,
				})
			}
		})
	}
	if !t.Failed() {
		t.Logf("%d biographies vérifiées sur REST et MCP", len(c.Candidates))
	}
}

func TestAnswerCandidateProfileKeepsQuestionScope(t *testing.T) {
	data := &store{root: fixture(t)}
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	profile := answerThroughTransports(t, h, "Donne-moi la fiche d’Exemple", c.commit)
	for path, want := range map[string]string{
		"/intention":                "candidature",
		"/etat":                     "documente",
		"/couverture/url":           site + "/candidats/exemple/",
		"/resultats/0/id":           "exemple",
		"/resultats/0/statut":       "Déclarée",
		"/resultats/0/typeDate":     "consultation",
		"/resultats/0/sources/0/id": "source",
	} {
		if got, _ := answerAt(profile.Data, path); got != want {
			t.Errorf("%s = %v, attendu %s", path, got, want)
		}
	}
	proposal := answerThroughTransports(t, h, "Montre-moi la fiche d’Exemple sur le service public", c.commit)
	if intent, _ := answerAt(proposal.Data, "/intention"); intent != "proposition" {
		t.Fatal("le sujet précis doit rester dans la recherche de propositions")
	}
	unknown := answerThroughTransports(t, h, "Qui est Inconnu ?", c.commit)
	if intent, _ := answerAt(unknown.Data, "/intention"); intent == "candidature" || !unknown.Empty {
		t.Fatal("une personne inconnue ne doit pas recevoir un dossier")
	}
}

func TestAnswerCandidateProfileWithMissingStatusSource(t *testing.T) {
	root := fixture(t)
	path := filepath.Join(root, corpusExport)
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	raw = bytes.Replace(raw, []byte(`"status":"Déclarée","statusSource":"source"`),
		[]byte(`"status":"Candidature retirée","statusSource":"indisponible","withdrawnOn":"2026-01-03"`), 1)
	if err := os.WriteFile(path, raw, 0600); err != nil {
		t.Fatal(err)
	}
	data := &store{root: root}
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	got := answerThroughTransports(t, h, "Qui est Exemple ?", c.commit)
	for path, want := range map[string]string{
		"/etat":           "partiel",
		"/motif":          "source_statut_indisponible",
		"/resultats/0/id": "exemple",
		"/couverture/url": site + "/candidats/exemple/",
	} {
		if value, _ := answerAt(got.Data, path); value != want {
			t.Errorf("%s = %v, attendu %s", path, value, want)
		}
	}
	for _, path := range []string{"/resultats/0/statut", "/resultats/0/sources/0", "/resultats/0/chiffres/0"} {
		if _, ok := answerAt(got.Data, path); ok {
			t.Errorf("valeur non sourcée dans %s", path)
		}
	}
}

func TestPublishedCandidateProfile(t *testing.T) {
	data := &store{root: publishedSite(t)}
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, tc := range []struct{ question, person string }{
		{"Qui est Riner ?", "riner"},
		{"Quel est le statut de la candidature de François Ruffin ?", "ruffin"},
		{"François Ruffin est-il toujours candidat à la présidentielle ?", "ruffin"},
		{"François Ruffin a-t-il retiré sa candidature ?", "ruffin"},
	} {
		t.Run(tc.person, func(t *testing.T) {
			person, ok := c.people[tc.person]
			if !ok {
				if c.commit == answerLegacyCommit {
					t.Skip("dossier absent de l’édition de compatibilité")
				}
				t.Fatal("candidature absente du registre")
			}
			got := answerThroughTransports(t, h, tc.question, c.commit)
			for path, want := range map[string]string{
				"/intention":                 "candidature",
				"/etat":                      "documente",
				"/couverture/url":            site + "/candidats/" + tc.person + "/",
				"/resultats/0/id":            tc.person,
				"/resultats/0/statut":        person.Status,
				"/resultats/0/sources/0/id":  person.StatusSource,
				"/resultats/0/sources/0/url": c.bySource[person.StatusSource].URL,
			} {
				if value, _ := answerAt(got.Data, path); value != want {
					t.Errorf("%s = %v, attendu %s", path, value, want)
				}
			}
			if value, present := answerAt(got.Data, "/resultats/0/chiffres/0/valeur"); present != (person.WithdrawnOn != "") || present && value != person.WithdrawnOn {
				t.Errorf("date de retrait = %v, attendu %s", value, person.WithdrawnOn)
			}
		})
	}
}
