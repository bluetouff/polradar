package main

import (
	"encoding/json"
	"testing"
	"time"
)

func TestAnswerQuestionKey(t *testing.T) {
	if answerQuestionKey("Quelle est la position de sur le droit du sol ?") != answerQuestionKey("droit du sol") {
		t.Fatal("la formulation de la question doit reconnaître son sujet")
	}
	for _, topic := range []string{"le sol", "droit du sol à Mayotte"} {
		if answerQuestionKey(topic) == answerQuestionKey("droit du sol") {
			t.Fatalf("le périmètre a disparu de %q", topic)
		}
	}
	questions := []record{
		{"id": json.RawMessage(`"priorite-1"`), "answerAliases": json.RawMessage(`["sujet partagé", "question précise"]`)},
		{"id": json.RawMessage(`"priorite-2"`), "answerAliases": json.RawMessage(`["sujet partagé"]`)},
	}
	index, err := indexAnswerQuestions(questions)
	if err != nil || index[answerQuestionKey("sujet partagé")] != nil ||
		index[answerQuestionKey("question précise")].str("id") != "priorite-1" {
		t.Fatal("un alias ambigu ne doit pas sélectionner de dossier")
	}
}

func TestPublishedAnswerQuestionDossiers(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	d, err := c.dossiers()
	if err != nil {
		t.Fatal(err)
	}
	if d.questionIndex[answerQuestionKey("droit du sol")] == nil {
		t.Skip("édition antérieure aux nouveaux dossiers")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, tc := range []struct {
		question, dossier, candidate, version, source, state, motif, qualification string
	}{
		{"Quelle est la position de Marine Le Pen sur l’aide à l’Ukraine ?", "aide-ukraine", "lepen", "lepen-europe-1-v2", "", "documente", "", "reponse"},
		{"Que propose Teddy Riner sur l’aide à l’Ukraine ?", "aide-ukraine", "riner", "riner-interroger-consequences-aide-ukraine-v1", "riner-lci-ukraine-manche-2026-11-26", "partiel", "complements_seuls", "complement"},
		{"Que propose Karim Bouamrane sur la CSG des salaires ?", "fiscalite-csg-salaires", "bouamrane", "bouamrane-baisser-csg-jusquau-salaire-median-v1", "", "documente", "", "reponse"},
		{"Quelle est la position de Clara Egger sur la CSG des salaires ?", "fiscalite-csg-salaires", "egger", "", "", "sans-resultat", "document_examine", ""},
		{"Que propose Delphine Batho contre les déserts médicaux ?", "sante-installation-medecins", "batho", "batho-installation-medecins-centres-sante-v1", "batho-programme-pleine-sante", "documente", "", "reponse"},
		{"Que propose Gilles Platret sur le temps de travail ?", "travail-duree-travail", "platret", "platret-retour-39-heures-v1", "platret-communique-candidature", "documente", "", "reponse"},
		{"Quelle est la position de Sébastien Bonnal sur la loi SRU ?", "logement-obligations-parc-social", "bonnal", "bonnal-maintenir-quotas-loi-sru-v1", "", "documente", "", "reponse"},
		{"Quelle est la position de Jean-François Legendre sur l’AME ?", "immigration-aide-medicale-etat", "legendre", "legendre-questionner-ame-sans-reforme-v1", "legendre-manifeste-64", "partiel", "complements_seuls", "complement"},
		{"Que propose Jean-Luc Mélenchon pour les élèves par classe ?", "education-eleves-par-classe", "melenchon", "melenchon-education-2-v3", "lfi-school", "documente", "", "reponse"},
		{"Quelle est la position de Gabriel Attal sur le nucléaire ?", "climat-production-nucleaire", "attal", "attal-plan-messmer-2-v1", "", "documente", "", "reponse"},
		{"Que propose Marine Le Pen sur Parcoursup ?", "education-acces-etudes", "lepen", "lepen-publier-criteres-admission-superieur-v1", "lepen-tf1-parcoursup-octobre-2026", "documente", "", "reponse"},
		{"Que propose David Lisnard sur Parcoursup ?", "education-acces-etudes", "lisnard", "lisnard-remplacer-parcoursup-orientation-v1", "lisnard-bfm-rmc-ecole-2026", "documente", "", "reponse"},
		{"Que propose Édouard Philippe sur Parcoursup ?", "education-acces-etudes", "philippe", "philippe-conserver-ameliorer-parcoursup-orientation-v1", "philippe-questions-reponses-ecoles", "documente", "", "reponse"},
		{"Que propose Édouard Philippe pour les salariés au SMIC ?", "travail-salaire-minimum", "philippe", "philippe-travail-2-v4", "philippe-travail", "documente", "", "reponse"},
		{"Que propose David Lisnard sur l’hébergement des données de santé ?", "numerique-hebergement-sante", "lisnard", "lisnard-cadre-souverain-hebergement-donnees-sante-v1", "nouvelle-energie-livret-sante-2026", "documente", "", "reponse"},
		{"Que propose Jean-Luc Mélenchon sur la construction de prisons ?", "places-prison", "melenchon", "melenchon-regulation-carcerale-contraignante-v1", "melenchon-programme-2", "partiel", "complements_seuls", "complement"},
	} {
		t.Run(tc.candidate, func(t *testing.T) {
			got := answerThroughTransports(t, h, tc.question, c.commit)
			anchor := "#candidat-" + tc.candidate
			if tc.motif == "document_examine" {
				anchor = "#revue-" + tc.candidate
			}
			fields := map[string]any{
				"/etat":           tc.state,
				"/couverture/url": "https://polradar.fr/questions/" + tc.dossier + "/" + anchor,
			}
			withdrawn := c.people[tc.candidate].WithdrawnOn != ""
			if withdrawn {
				fields["/couverture/url"] = site + "/recherche/"
			}
			if tc.motif != "" {
				fields["/motif"] = tc.motif
			}
			if tc.version != "" {
				resultPath := "/resultats/0"
				if index, ok := c.byID["lepen-europe-1"]; tc.version == "lepen-europe-1-v2" && ok && c.Measures[index].Revision == 3 {
					tc.version = "lepen-europe-1-v3"
					tc.source = "lepen-conference-outremer-20261127-3528"
				}
				if _, ok := c.byID["lepen-jeunes-remplacer-parcoursup-par-resultats-bac"]; tc.version == "lepen-publier-criteres-admission-superieur-v1" && ok {
					tc.version = "lepen-jeunes-remplacer-parcoursup-par-resultats-bac-v1"
					tc.source = "lepen-jeunes-20261114-483s"
				}
				if index, ok := c.byID["batho-installation-medecins-centres-sante"]; tc.candidate == "batho" && ok && c.Measures[index].Revision == 2 {
					tc.version = "batho-installation-medecins-centres-sante-v2"
				}
				if _, ok := c.byID["riner-encourager-plaintes-victimes-racisme"]; tc.candidate == "riner" && ok {
					tc.version = "riner-interroger-consequences-aide-ukraine-v2"
				}
				if index, ok := c.byID["riner-interroger-consequences-aide-ukraine"]; tc.candidate == "riner" && ok && c.Measures[index].Revision == 3 {
					tc.version = "riner-interroger-consequences-aide-ukraine-v3"
					tc.source = "riner-afp-tf1-2026-11-25"
				}
				if _, ok := c.byID["riner-contester-envoi-militaires-francais-ukraine"]; tc.candidate == "riner" && ok {
					missionVersion := "riner-contester-envoi-militaires-francais-ukraine-v1"
					missionSource := "riner-larrouturou-salon-maires-2026-11-25"
					if _, added := c.byID["riner-consulter-francais-poursuite-aide-ukraine"]; added {
						fields["/resultats/0/versionId"] = "riner-consulter-francais-poursuite-aide-ukraine-v2"
						fields["/resultats/0/relation/qualification"] = "complement"
						fields["/resultats/0/sources/0/id"] = "riner-consulter-francais-poursuite-aide-ukraine-video"
						missionVersion = "riner-contester-envoi-militaires-francais-ukraine-v2"
						missionSource = "riner-france2-explications-missions-ukraine-20261129"
						resultPath = "/resultats/1"
					}
					fields[resultPath+"/versionId"] = missionVersion
					fields[resultPath+"/relation/qualification"] = "complement"
					fields[resultPath+"/sources/0/id"] = missionSource
					if resultPath == "/resultats/1" {
						resultPath = "/resultats/2"
					} else {
						resultPath = "/resultats/1"
					}
				}
				fields[resultPath+"/candidatureAssociee"] = tc.candidate
				fields[resultPath+"/versionId"] = tc.version
				if withdrawn {
					if _, present := answerAt(got.Data, resultPath+"/relation"); present {
						t.Error("une fiche de candidature retirée renvoie à un dossier de comparaison actif")
					}
				} else {
					fields[resultPath+"/relation/qualification"] = tc.qualification
					fields[resultPath+"/relation/versionCitee"] = tc.version
				}
				if tc.source != "" {
					fields[resultPath+"/sources/0/id"] = tc.source
				}
				if ref, ok := answerAt(got.Data, resultPath+"/sources/0/passage"); !ok || ref == "" {
					t.Error("repère du passage absent")
				}
			} else {
				fields["/resultats"] = []any{}
			}
			expectComparisonFields(t, got.Data, fields)
		})
	}
}

func TestPublishedAnswerOutreMerTravel(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	const id = "lepen-outremer-aller-retour-hexagone"
	at, ok := c.byID[id]
	if !ok || c.Measures[at].Revision < 2 {
		t.Skip("édition antérieure au dossier sur le prix des trajets")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, question := range []string{
		"Que propose Marine Le Pen pour les billets d’avion entre les outre-mer et l’Hexagone ?",
		"Quel est le prix des billets d’avion entre les outre-mer et la métropole proposé par Marine Le Pen ?",
	} {
		t.Run(question, func(t *testing.T) {
			got := answerThroughTransports(t, h, question, c.commit)
			expectComparisonFields(t, got.Data, map[string]any{
				"/etat":                               "documente",
				"/couverture/url":                     site + "/questions/mobilite-prix-trajets-outre-mer/#candidat-lepen",
				"/resultats/0/id":                     id,
				"/resultats/0/versionId":              id + "-v2",
				"/resultats/0/sources/0/id":           "lepen-conference-outremer-20261127-509",
				"/resultats/0/relation/qualification": "reponse",
			})
		})
	}
	t.Run("trajet différent", func(t *testing.T) {
		got := answerThroughTransports(t, h, "Que propose Marine Le Pen sur le prix des billets d’avion entre Paris et Lyon ?", c.commit)
		expectComparisonFields(t, got.Data, map[string]any{"/etat": "sans-resultat", "/resultats": []any{}})
	})
}

func TestPublishedAnswerBrancoRetirement(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	const fusion = "branco-retraites-fusionner-caisses-publiques-et-privees"
	if _, ok := c.byID[fusion]; !ok {
		t.Skip("édition antérieure à la relecture des retraites")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))

	got := answerThroughTransports(t, h, "Que propose Juan Branco sur la fusion des caisses de retraite ?", c.commit)
	expectComparisonFields(t, got.Data, map[string]any{
		"/etat":           "documente",
		"/couverture/url": site + "/questions/retraites-organisation-regimes-solidarite/#candidat-branco",
	})
	raw, _ := answerAt(got.Data, "/resultats")
	results, ok := raw.([]any)
	if !ok {
		t.Fatal("liste des propositions absente")
	}
	var found bool
	for _, result := range results {
		if id, _ := answerAt(result, "/id"); id == fusion {
			found = true
			expectComparisonFields(t, result, map[string]any{
				"/auteur":        "Juan Branco",
				"/sources/0/url": "https://ruches.org/projet-1784217879253.pdf#page=55",
			})
		}
	}
	if !found {
		t.Fatal("proposition de fusion des caisses absente")
	}

	age := answerThroughTransports(t, h, "Que propose Juan Branco sur la question retraites-conditions-depart ?", c.commit)
	expectComparisonFields(t, age.Data, map[string]any{
		"/etat":      "sans-resultat",
		"/resultats": []any{},
	})
}
