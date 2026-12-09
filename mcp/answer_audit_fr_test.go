package main

import (
	"net/url"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestPublishedAuditNuclearScopeAndAttribution(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.people["bouamrane"].WithdrawnOn == "" {
		t.Skip("édition antérieure au retrait documenté")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	const bouamrane = "bouamrane-nucleaire-geothermie-sortie-fossiles"
	const attal = "attal-plan-messmer-2"
	const renaissance = "renaissance-lancer-un-plan-pour-produire-industriellement-des-petits-reacteurs-nucleair"

	for _, format := range []string{"court", ""} {
		for _, question := range []string{
			"Que proposent les candidats sur le nucléaire ?",
			"Quelles sont les positions sur le nucléaire ?",
		} {
			r := answerArgsThroughTransports(t, h, answerArgs{Question: question, Format: format, ExpectedRevision: c.commit})
			expectComparisonFields(t, r.Data, map[string]any{
				"/etat": "partiel", "/motif": "liste_bornee", "/intention": "proposition",
				"/liens/1/url": site + "/questions/climat-production-nucleaire/",
				"/liens/2/url": site + "/questions/europe-defense-moyens/",
			})
			note, _ := answerAt(r.Data, "/explication")
			total, _ := answerAt(r.Data, "/couverture/total")
			group, _ := answerAt(r.Data, "/resultats")
			items := group.([]any)
			if size, ok := total.(float64); !ok || size <= float64(len(items)) || len(items) != answerLimit ||
				!strings.Contains(note.(string), "production d’électricité nucléaire ou la dissuasion militaire") {
				t.Fatalf("Périmètre incomplet pour %q, total %v : %v", question, total, note)
			}
			expectComparisonFields(t, r.Data, map[string]any{
				"/clarifications/0/libelle": "Production d’électricité nucléaire",
				"/clarifications/1/libelle": "Dissuasion militaire",
			})
			for _, row := range items {
				if id, _ := answerAt(row, "/id"); id == bouamrane {
					checkAuditNuclearWithdrawal(t, row)
				}
			}
		}

		for _, question := range []string{
			"Que propose Gabriel Attal sur le nucléaire ?",
			"Que prévoit Gabriel Attal pour la production d’électricité nucléaire ?",
		} {
			r := answerArgsThroughTransports(t, h, answerArgs{Question: question, Format: format, ExpectedRevision: c.commit})
			expectComparisonFields(t, r.Data, map[string]any{
				"/etat": "documente", "/intention": "proposition",
				"/couverture/url": site + "/questions/climat-production-nucleaire/#candidat-attal",
			})
			found := map[any]bool{}
			group, _ := answerAt(r.Data, "/resultats")
			for _, row := range group.([]any) {
				id, _ := answerAt(row, "/id")
				found[id] = true
				switch id {
				case attal:
					expectComparisonFields(t, row, map[string]any{
						"/auteur": "Gabriel Attal", "/statut": "campagne",
						"/sources/0/id": "attal-programme-plan-messmer-2",
					})
				case renaissance:
					expectComparisonFields(t, row, map[string]any{
						"/auteur": "Renaissance", "/statut": "parti", "/candidatureAssociee": "attal",
						"/sources/0/url": "https://doc.parti.re/Conventions-thematiques_Nouvelle-donne.pdf#page=15",
					})
				}
			}
			if !found[attal] || !found[renaissance] {
				t.Fatalf("Attributions documentaires manquantes : %q, %v", question, found)
			}
		}
	}
	t.Run("périmètres explicites et fiche de retrait", func(t *testing.T) {
		for _, question := range []string{"Quelles propositions sur l’électricité nucléaire ?", "Quelles propositions sur la dissuasion nucléaire ?"} {
			r := answerThroughTransports(t, h, question, c.commit)
			note, _ := answerAt(r.Data, "/explication")
			firstSource, ok := answerAt(r.Data, "/resultats/0/sources/0/url")
			if !ok || firstSource == "" || strings.Contains(note.(string), "Cherchez-vous") {
				t.Fatalf("Une question explicite doit rester directe : %q, %v", question, r.Data)
			}
		}
		r := answerThroughTransports(t, h, "Retrouve "+bouamrane, c.commit)
		row, _ := answerAt(r.Data, "/resultats/0")
		checkAuditNuclearWithdrawal(t, row)
	})
}

func checkAuditNuclearWithdrawal(t *testing.T, item any) {
	t.Helper()
	expectComparisonFields(t, item, map[string]any{
		"/candidatureAssociee": "bouamrane", "/statut": "orientation",
		"/statutCandidature": "Candidature retirée", "/statutCandidatureActuel": "Candidature retirée",
		"/dateRetrait": "2026-12-03", "/sourceStatut": "https://www.youtube.com/watch?v=r5lXtDVGAIg",
		"/sources/0/id": "bouamrane-entretien-oumma-2026-07-02",
	})
}

func TestPublishedAuditRetirementRelationsAndLink(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := c.byID["lepen-fixer-un-plancher-de-160-trimestres"]; !ok {
		t.Skip("édition antérieure à la présentation écrite de la réforme")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	const questionID = "retraites-conditions-depart"
	type evidence struct{ citedDay, currentDay, person, source string }
	expected := map[string]evidence{
		"attal-retraites-1":                         {"2026-11-16", "2026-11-29", "Gabriel Attal", "attal-work"},
		"lepen-retraites-age-carriere":              {"2026-11-19", "2026-11-26", "Marine Le Pen", "rn-retraites-17-novembre-2026"},
		"lepen-fixer-un-plancher-de-160-trimestres": {"2026-11-25", "2026-12-01", "Marine Le Pen", "lepen-retraites-document-24-novembre"},
	}
	legacy := c.commit == answerLegacyCommit
	currentReviewed := c.contract.major("indicateurs-documentaires") == dataMajor
	reason := "version_depassee"
	if legacy {
		reason = "qualification_relation_indisponible"
		// La fiche du plancher existe déjà, mais cette grille ne la cite pas.
		delete(expected, "lepen-fixer-un-plancher-de-160-trimestres")
	}
	if currentReviewed {
		reason = "autres_positions"
		for id, value := range expected {
			switch id {
			case "attal-retraites-1":
				value.source = "attal-index-retraite-duree-cotisation"
			case "lepen-fixer-un-plancher-de-160-trimestres":
				value.source = "lepen-retraites-document-24-novembre"
			}
			expected[id] = value
		}
	}
	for _, format := range []string{"court", ""} {
		for _, question := range []string{
			"Quel âge de départ à la retraite proposent Marine Le Pen et Gabriel Attal ?",
			"Quelles différences entre Marine Le Pen et Gabriel Attal sur l’âge de départ et la durée de cotisation pour la retraite ?",
		} {
			r := answerArgsThroughTransports(t, h, answerArgs{Question: question, Format: format, ExpectedRevision: c.commit})
			expectComparisonFields(t, r.Data, map[string]any{
				"/etat": "partiel", "/motif": reason, "/couverture/total": float64(2),
				"/couverture/url": site + "/questions/" + questionID + "/",
			})
			link, _ := answerAt(r.Data, "/liens/1/url")
			selection, err := url.Parse(link.(string))
			if err != nil || selection.Path != "/comparer/" || selection.RawQuery != "" ||
				selection.EscapedFragment() != "comparaison?c=lepen%2Cattal&question="+questionID {
				t.Fatalf("Lien de partage invalide : %v", link)
			}
			if currentReviewed {
				expectComparisonFields(t, r.Data, map[string]any{
					"/indicateurs/0/id":        "reperes-lepen-retraites-age-carriere",
					"/indicateurs/1/id":        "reperes-attal-retraites-1",
					"/indicateurs/1/versionId": "attal-retraites-1-v2",
				})
				link, _ := answerAt(r.Data, "/liens/3/url")
				if link != comparisonURL([]string{"lepen", "attal"}, questionID, c.commit) {
					t.Fatalf("Lien d’édition invalide : %v", link)
				}
			}
			seen := map[string]bool{}
			group, _ := answerAt(r.Data, "/resultats")
			for _, item := range group.([]any) {
				check := func(row any, sourcePath string) {
					id, _ := answerAt(row, "/id")
					proof, ok := expected[id.(string)]
					if !ok {
						return
					}
					seen[id.(string)] = true
					cited := 1
					if currentReviewed {
						cited = 2
					}
					expectComparisonFields(t, row, map[string]any{
						"/url": measureURL(id.(string), cited), "/versionId": id.(string) + "-v" + strconv.Itoa(cited),
						"/auteur": proof.person, "/statut": "campagne",
						sourcePath + "/id": proof.source,
					})
					if legacy {
						if relation, found := answerAt(row, "/relation"); found {
							t.Errorf("Qualification absente du corpus ancien pour %s : %v", id, relation)
						}
					} else if currentReviewed {
						expectComparisonFields(t, row, map[string]any{
							"/relation/qualification": "reponse", "/relation/regleVersion": "version-citee",
							"/relation/versionCitee":    id.(string) + "-v2",
							"/relation/versionCourante": id.(string) + "-v2",
							"/relation/statut":          "version-courante",
						})
					} else {
						expectComparisonFields(t, row, map[string]any{
							"/relation/qualification": "reponse", "/relation/regleVersion": "version-citee",
							"/relation/versionCitee": id.(string) + "-v1", "/relation/versionCourante": id.(string) + "-v2",
							"/relation/dateVersionCitee": proof.citedDay, "/relation/dateVersionCourante": proof.currentDay,
						})
					}
					source, hasSource := answerAt(row, sourcePath+"/url")
					passage, hasPassage := answerAt(row, sourcePath+"/passage")
					if !hasSource || !hasPassage || source == "" || passage == "" {
						t.Errorf("Référence incomplète pour %s : %v, %v", id, source, passage)
					}
				}
				check(item, "/sources/0")
				extras, _ := answerAt(item, "/comparaison/supplementaires")
				for _, item := range extras.([]any) {
					check(item, "/source")
				}
			}
			if len(seen) != len(expected) {
				t.Fatalf("Relations à revoir, obtenu %v", seen)
			}
		}
	}
	r := answerThroughTransports(t, h, "Lire la première version de la mesure attal-retraites-1", c.commit)
	expectComparisonFields(t, r.Data, map[string]any{
		"/intention": "historique", "/resultats/0/versionId": "attal-retraites-1-v1",
		"/resultats/0/url": measureURL("attal-retraites-1", 1), "/resultats/0/sources/0/id": "attal-work",
	})
}
