package main

import (
	"slices"
	"strings"
	"testing"
	"time"
)

const classPrioritiesQuestion = "Dans la fiche de Jean-Luc Mélenchon sur les effectifs par classe, quelles sont les deux priorités indiquées pour la réduction du nombre d’élèves par classe ? Donne une valeur pour chacune."
const classPrioritiesValue = "Les élèves, en priorité en maternelle et dans les réseaux d’éducation prioritaire."

func TestMeasureFieldsUseOnlyTheirAssignedOriginalPassage(t *testing.T) {
	store := &store{root: fixture(t)}
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	m := c.Measures[0]
	people, deadline := "Locataires sous le plafond indiqué.", "Fin 2030."
	m.Beneficiaries, m.Timing = &people, &deadline
	m.SourceRefs = []reference{
		{SourceID: "source", Locator: "Texte général", Fragment: "page=1"},
		{SourceID: "source", Locator: "Annexe des bénéficiaires", Fields: []string{"beneficiaries"}},
		{SourceID: "source", Locator: "Bénéficiaires, page 5", Fragment: "page=5", Fields: []string{"beneficiaries"}},
	}
	for range 2 {
		c.Measures[0] = m
		h := handler(store, openUsage(t.TempDir(), time.Now()))
		result := answerThroughTransports(t, h, "Dans la fiche « Étude de cas », quels sont les bénéficiaires et le calendrier ?", c.commit)
		expectComparisonFields(t, result.Data, map[string]any{
			"/resultats/0/chiffres/0/valeur": people, "/resultats/0/chiffres/0/urlSource": "https://example.org/programme#page=5",
			"/resultats/0/chiffres/1/valeur": deadline, "/resultats/0/chiffres/1/sourceId": "polradar-fiche:mesure",
		})
		slices.Reverse(m.SourceRefs)
	}
}

func TestPublishedSourcedCampaignProposals(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.Meta.Edition < "2026-12-02" {
		t.Skip("édition antérieure à ces fiches de campagne")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, check := range []struct{ question, id, value, source string }{
		{
			"Combien de semaines durerait le congé handicap de Natacha Polony ?",
			"polony-handicap-conge-indemnise-16-semaines", "16 semaines",
			"https://www.npolony.fr/projet/handicap/programme-handicap.pdf#page=9",
		},
		{
			"Sous combien de jours Gabriel Attal veut-il permettre aux chercheurs d’accéder aux données de santé ?",
			"attal-unicancer-donnees-sante-chercheurs-trente-jours", "30 jours",
			"https://attalpresident.fr/actualites/lutte-contre-le-cancer-gabriel-attal-veut-faire-de-la-france-un-pays-qui-protege-autant-quil-soigne#:~:text=leur%20h%C3%A9bergement%20en%20France",
		},
	} {
		t.Run(check.id, func(t *testing.T) {
			result := answerThroughTransports(t, h, check.question, c.commit)
			expectComparisonFields(t, result.Data, map[string]any{
				"/resultats/0/id":                       check.id,
				"/resultats/0/chiffres/0/valeurCitable": check.value,
				"/resultats/0/chiffres/0/urlSource":     check.source,
			})
		})
	}
}

func TestPublishedMeasureFieldAnswers(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition de compatibilité antérieure à la fiche relue")
	}
	for _, tt := range []struct {
		name, question, state, id string
		labels, values            []string
	}{
		{
			"description de la fiche et demande distincte", classPrioritiesQuestion,
			"documente", "melenchon-education-2", []string{"Bénéficiaires"}, []string{classPrioritiesValue},
		},
		{
			"demande avant la référence",
			"Quels sont les bénéficiaires et le calendrier dans la fiche « Augmenter de 20 % le salaire moyen des enseignants » ?",
			"documente", "philippe-education-remuneration", []string{"Bénéficiaires", "Calendrier annoncé"}, []string{"Enseignants.", "Sur le quinquennat."},
		},
		{
			"financement et bénéficiaires d’une autre fiche",
			"Dans la fiche « Ouvrir un plan d’épargne retraite de 1 000 euros à chaque naissance », quels sont les bénéficiaires et le financement ?",
			"documente", "attal-mille-euros-par-nouveau-ne", []string{"Bénéficiaires", "Financement annoncé"},
			[]string{"Chaque nouveau-né.", "Versement initial de l’État, puis abondements familiaux facultatifs."},
		},
		{
			"priorités non précisées",
			"Dans la fiche philippe-education-remuneration, quelles priorités sont indiquées ?",
			"partiel", "philippe-education-remuneration", nil, nil,
		},
		{
			"un champ manque",
			"Dans la fiche melenchon-education-2, quels sont les bénéficiaires et le financement ?",
			"partiel", "melenchon-education-2", []string{"Bénéficiaires"}, []string{classPrioritiesValue},
		},
		{
			"thème trop large",
			"Dans la fiche de Jean-Luc Mélenchon sur la retraite, quels sont les bénéficiaires ?",
			"ambigu", "", nil, nil,
		},
		{
			"sujet inconnu",
			"Dans la fiche de Jean-Luc Mélenchon sur la scolarité sur Cérès, quels sont les bénéficiaires ?",
			"sans-resultat", "", nil, nil,
		},
	} {
		t.Run(tt.name, func(t *testing.T) {
			value, empty, err := c.answer(answerArgs{Question: tt.question, ExpectedRevision: c.commit})
			if err != nil {
				t.Fatal(err)
			}
			result := value.(documentaryAnswer)
			if result.State != tt.state || empty != (tt.id == "") {
				t.Fatalf("état documentaire inattendu : %+v", result)
			}
			if empty {
				if result.State == "ambigu" && (result.Coverage.Total == nil || *result.Coverage.Total < 2 || len(result.Links) < 2) {
					t.Fatalf("choix des fiches trop vague : %+v", result)
				}
				return
			}
			if len(result.Results) != 1 || result.Results[0].ID != tt.id || len(result.Results[0].Facts) != len(tt.values) {
				t.Fatalf("fiche ou faits inattendus : %+v", result)
			}
			item := result.Results[0]
			for i, f := range item.Facts {
				if f.Label != tt.labels[i] || f.Value != tt.values[i] || f.SourceID != "polradar-fiche:"+item.ID ||
					!slices.ContainsFunc(item.Sources, func(s answerSource) bool {
						return s.ID == f.SourceID && s.URL == item.URL && s.Passage != ""
					}) {
					t.Fatalf("champ ou preuve éditoriale incorrecte : %+v / %+v", f, item.Sources)
				}
			}
			if item.Version == "" || !strings.Contains(item.URL, "/#version-") {
				t.Fatalf("version de la fiche introuvable : %+v", item)
			}
			if tt.state == "partiel" && result.Reason != "champ_fiche_manquant" {
				t.Fatalf("absence de champ insuffisamment qualifiée : %+v", result)
			}
		})
	}

	t.Run("parité REST et MCP et passage original", func(t *testing.T) {
		h := handler(&store{root: c.root}, openUsage(t.TempDir(), time.Now()))
		evidence := answerThroughTransports(t, h, classPrioritiesQuestion, c.commit)
		const versionURL = "https://polradar.fr/mesures/melenchon-education-2/#version-3"
		const programme = "https://melenchon2027.fr/programme/livre/le-gout-du-futur-aux-nouvelles-frontieres-de-l-humanite/chapitre2"
		expectComparisonFields(t, evidence.Data, map[string]any{
			"/etat":                            "documente",
			"/intention":                       "proposition",
			"/resultats/0/id":                  "melenchon-education-2",
			"/resultats/0/versionId":           "melenchon-education-2-v3",
			"/resultats/0/url":                 versionURL,
			"/resultats/0/chiffres/0/valeur":   classPrioritiesValue,
			"/resultats/0/chiffres/0/sourceId": "polradar-fiche:melenchon-education-2",
			"/resultats/0/sources/0/id":        "lfi-school",
			"/resultats/0/sources/0/url":       programme + "#:~:text=R%C3%A9duire%20partout%20les%20effectifs%20par%20classe",
			"/resultats/0/sources/2/url":       versionURL,
		})
	})

	t.Run("ancienne version conservée", func(t *testing.T) {
		value, empty, err := c.answer(answerArgs{Question: "Dans la première version de la fiche melenchon-retraites-1, quels bénéficiaires sont indiqués ?", ExpectedRevision: c.commit})
		if err != nil {
			t.Fatal(err)
		}
		result := value.(documentaryAnswer)
		if empty || result.Intent != "historique" || len(result.Results) != 1 || !strings.HasSuffix(result.Results[0].URL, "/#version-1") {
			t.Fatalf("la demande de version ne doit pas ouvrir la fiche courante : %+v", result)
		}
	})
}
