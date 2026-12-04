package main

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestRetrieveDurationFromTheAttributedFiche(t *testing.T) {
	m := passageMeasure("ateliers", reference{SourceID: "projet", Locator: "Prêt de matériel", Fragment: "page=4"})
	m.Title = "Prolonger le prêt de matériel des ateliers ruraux"
	m.Description = "Les ateliers ruraux prêteraient le matériel pendant au moins trois semaines. Le prêt serait renouvelable une fois."
	c := passageSnapshot(m)
	c.byID = map[string]int{m.ID: 0}
	item := c.measureAnswer(m)
	for _, tc := range []struct {
		question string
		want     bool
	}{
		{"Combien de semaines au minimum pour le prêt de matériel des ateliers ruraux ?", true},
		{"Combien de temps pour le prêt de matériel des ateliers ruraux ?", true},
		{"Combien de jours pour le prêt de matériel des ateliers ruraux ?", false},
		{"Combien de temps par mois pour le prêt de matériel des ateliers ruraux ?", false},
		{"Quelle durée maximale pour le prêt de matériel des ateliers ruraux ?", false},
		{"Quel était le délai en 2017 pour les ateliers ruraux ?", false},
		{"Combien de temps pour le prêt de matériel des ateliers ruraux après une inondation ?", false},
		{"Combien de temps pour la construction des piscines ?", false},
	} {
		p, ok := c.programmeDurationPassage(item, passageCandidate, normalize(tc.question))
		if ok != tc.want || ok && (p.Text != m.Description || p.Nature != "texte-editorial" || p.Source.URL != item.URL) {
			t.Fatalf("%s : %+v, %v", tc.question, p, ok)
		}
	}
	const question = "combien de temps pour le pret de materiel des ateliers ruraux"
	item.Version = "autre-edition"
	if _, ok := c.programmeDurationPassage(item, passageCandidate, question); ok {
		t.Fatal("texte de la version courante utilisé pour une autre édition")
	}
	item = c.measureAnswer(m)
	c.Measures[0].Description = "Les ateliers ruraux prêtent le matériel. La formation dure trois semaines."
	if _, ok := c.programmeDurationPassage(item, passageCandidate, question); ok {
		t.Fatal("durée empruntée à une autre phrase")
	}
	c.Measures[0] = m
	c.Measures[0].Scope = "parti"
	if _, ok := c.programmeDurationPassage(item, passageCandidate, question); ok {
		t.Fatal("source collective attribuée à la personne")
	}
}

func TestPublishedProgrammePassagesRetainTheRequestedTerms(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := c.byID["philippe-reguler-installation-medecins-si-echec"]; !ok {
		t.Skip("fiches absentes de l’édition de compatibilité")
	}
	for _, tc := range []struct{ question, id, value, source string }{
		{"Dans le programme santé d’Édouard Philippe, combien de temps laisse-t-il à la négociation avant d’envisager une restriction d’installation des médecins ?", "philippe-reguler-installation-medecins-si-echec", "pendant un an", "philippe-sante-2026"},
		{"Dans le plan féministe de la campagne de Mélenchon, combien de jours de congé au minimum sont prévus pour les démarches permettant de sortir d’une situation de violence ?", "melenchon-feminisme-conge-demarches-victimes-violences", "au moins dix jours", "lfi-plan-feminisme-2027-pdf"},
		{"À quels deux âges Édouard Philippe prévoit-il un bilan de santé mentale pour les enfants scolarisés ?", "philippe-bilans-sante-mentale-six-douze", "six et douze ans", "philippe-sante-2026"},
		{"Dans L’Avenir en commun, quelles limites de contrats précaires sont proposées pour les PME et les grandes entreprises ?", "melenchon-programme-plafonner-contrats-precaires-dix-et-cinq-pourcent", "5 % dans les grandes entreprises", "lfi-social"},
	} {
		for _, format := range []string{"court", "dossier"} {
			raw, empty, err := c.answer(answerArgs{Question: tc.question, Format: format, ExpectedRevision: c.commit})
			if err != nil || empty {
				t.Fatalf("%s/%s : résultat vide (%v)", tc.id, format, err)
			}
			item := raw.(documentaryAnswer).Results[0]
			if item.ID != tc.id || item.Version == "" || item.Passage == nil ||
				!strings.Contains(item.Passage.Text, tc.value) || !slices.ContainsFunc(item.Sources, func(s answerSource) bool {
				return s.ID == tc.source && s.URL != "" && s.Passage != ""
			}) {
				t.Errorf("%s/%s : passage principal %+v, sources %+v", tc.id, format, item.Passage, item.Sources)
			}
		}
	}
}

func TestPublishedProgrammeMetricQuestions(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition antérieure à ces mesures et leurs chiffres")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, test := range []struct {
		name, question, id string
		values             []string
	}{
		{"formation et recrutement", "Dans le volet santé, combien de médecins Édouard Philippe prévoit-il de former par an et combien d’assistants médicaux veut-il recruter ?", "philippe-former-medecins-assistants-infirmiers", []string{"14000", "20000"}},
		{"unité annuelle", "Combien de médecins par an Édouard Philippe envisage-t-il de former pendant le quinquennat ?", "philippe-former-medecins-assistants-infirmiers", []string{"14000"}},
		{"ratio public privé", "Dans le plan Horizon 2050 d’Édouard Philippe, combien d’euros privés prévoit-il pour un euro public ?", "philippe-travail-plan-horizon-2050", []string{"1"}},
		{"durée après reprise", "Quelle durée de cumul intégral de l’AAH et du salaire Édouard Philippe prévoit-il après la reprise d’un emploi ?", "philippe-cumuler-integralement-aah-et-salaire-pendant-un-an-a-la-reprise-demploi", []string{"1"}},
		{"durée annuelle en zone sous-dotée", "Édouard Philippe veut faire intervenir des médecins dans les zones sous-dotées. Quelle durée minimale prévoit-il chaque année ?", "philippe-obligation-solidarite-medecins", []string{"1"}},
	} {
		t.Run(test.name, func(t *testing.T) {
			out := answerThroughTransports(t, h, test.question, c.commit)
			raw, err := json.Marshal(out.Data)
			if err != nil {
				t.Fatal(err)
			}
			var answer documentaryAnswer
			if err := json.Unmarshal(raw, &answer); err != nil {
				t.Fatal(err)
			}
			if answer.State != "documente" || len(answer.Results) != 1 || answer.Results[0].ID != test.id {
				t.Fatalf("fiche %s attendue, état %s, %d résultats", test.id, answer.State, len(answer.Results))
			}
			item := answer.Results[0]
			values := make([]string, 0, len(item.Facts))
			for _, fact := range item.Facts {
				values = append(values, fact.Value)
				if !slices.ContainsFunc(item.Sources, func(s answerSource) bool { return s.ID == fact.SourceID && s.Passage != "" && s.URL != "" }) {
					t.Errorf("chiffre sans passage cité : %s", fact.Label)
				}
			}
			if !slices.Equal(values, test.values) {
				t.Errorf("chiffres obtenus %v, attendus %v", values, test.values)
			}
		})
	}
	for _, question := range []string{
		"Combien d’assistants médicaux par an Édouard Philippe veut-il recruter ?",
		"Combien d’assistants médicaux Édouard Philippe veut-il recruter en un an ?",
		"Combien d’infirmiers en pratique avancée Édouard Philippe veut-il recruter par an pendant le quinquennat ?",
		"Édouard Philippe veut faire intervenir des médecins dans les zones sous-dotées. Quelle durée minimale prévoit-il par mois ?",
		"Dans le plan Horizon 2050 d’Édouard Philippe, combien d’euros privés prévoit-il pour deux euros publics ?",
		"Dans le plan Horizon 2050 d’Édouard Philippe, combien d’euros publics prévoit-il pour un euro privé ?",
		"Quelle durée de cumul intégral de l’AAH et du salaire Édouard Philippe prévoit-il après une démission ?",
		"Combien de médecins Édouard Philippe prévoit-il de former par an et combien d’hôpitaux veut-il construire ?",
	} {
		t.Run(question, func(t *testing.T) {
			out := answerThroughTransports(t, h, question, c.commit)
			if !out.Empty {
				t.Error("chiffre présenté malgré une condition non documentée")
			}
		})
	}
}

func TestPublishedProgrammeAnnualRespite(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	const id = "philippe-garantir-quinze-jours-de-repit-par-an-aux-aidants-les-plus-sollicites"
	if _, ok := c.byID[id]; !ok {
		t.Skip("édition antérieure à la proposition de répit")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	answer := answerThroughTransports(t, h, "Combien de jours de répit par an Édouard Philippe propose-t-il pour les proches aidants les plus sollicités ?", c.commit)
	expectComparisonFields(t, answer.Data, map[string]any{
		"/etat":                                 "documente",
		"/resultats/0/id":                       id,
		"/resultats/0/chiffres/0/valeur":        "15",
		"/resultats/0/chiffres/0/unite":         "jours/an",
		"/resultats/0/chiffres/0/valeurCitable": "15 jours par an",
		"/resultats/0/chiffres/0/urlSource":     "https://www.edouardphilippe.fr/programme/handicap",
	})
	if _, ok := answerAt(answer.Data, "/resultats/0/chiffres/1"); ok {
		t.Fatal("chiffre supplémentaire non demandé")
	}
	people, topic := c.answerCandidates(normalize("Combien de jours de répit par mois Édouard Philippe propose-t-il pour les proches aidants les plus sollicités ?"))
	if len(people) != 1 {
		t.Fatal("une candidature attendue")
	}
	result := newDocumentaryAnswer("proposition")
	c.answerProgrammeMetrics(&result, people[0], topic)
	if len(result.Results) != 0 {
		t.Fatal("chiffre annuel présenté avec une périodicité mensuelle")
	}
}

func TestPublishedStructuredProgrammeFacts(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	const mdph = "philippe-fixer-des-delais-de-reponse-aux-maisons-departementales-du-handicap"
	if index, ok := c.byID[mdph]; !ok || len(c.Measures[index].Metrics) == 0 {
		t.Skip("édition antérieure aux précisions chiffrées")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, row := range []struct {
		name, question, id, source string
		values                     []string
	}{
		{"délais MDPH", "Dans le volet handicap d’Édouard Philippe, quels délais pour la première réponse MDPH et pour la décision définitive ?", mdph, "philippe-programme-8", []string{"2 mois", "3 mois"}},
		{"décision finale MDPH", "Quel délai Édouard Philippe fixe-t-il pour la décision finale dans son programme sur la MDPH ?", mdph, "philippe-programme-8", []string{"3 mois"}},
		{"délai jusqu’à la décision", "Édouard Philippe fixerait un délai pour trancher un dossier à la MDPH. Quel délai court jusqu’à sa décision finale ?", mdph, "philippe-programme-8", []string{"3 mois"}},
		{"ajout d’EPR", "Au-delà des 6 réacteurs EPR déjà prévus, combien de réacteurs supplémentaires Édouard Philippe propose-t-il ?", "philippe-climat-1", "philippe-programme-5", []string{"8 réacteurs"}},
		{"minimum de liquidation", "Quel minimum de trimestres pour liquider sa retraite Marine Le Pen prévoit-elle dans le projet publié le 24 novembre 2026 ?", "lepen-fixer-un-plancher-de-160-trimestres", "lepen-retraites-document-24-novembre", []string{"160 trimestres"}},
		{"taux et plafond de la décote", "Quelle décote par trimestre de retraite manquant Marine Le Pen retient-elle et quel plafond donne-t-elle pour la décote totale ?", "lepen-fixer-un-plancher-de-160-trimestres", "lepen-retraites-document-24-novembre", []string{"2.5 % par trimestre manquant", "50 %"}},
		{"objectif et année de réalisation", "Dans le plan budgétaire de Marine Le Pen présenté le 6 octobre, quelle somme d’économies est visée et en quelle année ?", "lepen-140-milliards-economies-nettes-2032", "lepen-plan-redressement-budgetaire-2026", []string{"140 milliards d’euros", "2032 année"}},
	} {
		t.Run(row.name, func(t *testing.T) {
			out := answerThroughTransports(t, h, row.question, c.commit)
			raw, err := json.Marshal(out.Data)
			if err != nil {
				t.Fatal(err)
			}
			var answer documentaryAnswer
			if err := json.Unmarshal(raw, &answer); err != nil {
				t.Fatal(err)
			}
			if answer.State != "documente" || len(answer.Results) != 1 || answer.Results[0].ID != row.id {
				t.Fatalf("fiche %s attendue, état %s, %d résultats", row.id, answer.State, len(answer.Results))
			}
			item := answer.Results[0]
			if item.Status != "campagne" || item.Version == "" || len(item.Sources) != 1 || item.Sources[0].ID != row.source || item.Sources[0].Passage == "" || !strings.Contains(item.Sources[0].URL, "#:~:text=") {
				t.Fatalf("attribution, version ou passage incorrect : %+v", item)
			}
			values := make([]string, 0, len(item.Facts))
			for _, fact := range item.Facts {
				values = append(values, fact.Value+" "+fact.Unit)
				if fact.SourceID != row.source {
					t.Errorf("source incorrecte du chiffre : %+v", fact)
				}
			}
			if !slices.Equal(values, row.values) {
				t.Errorf("chiffres obtenus %v, attendus %v", values, row.values)
			}
		})
	}
	for _, question := range []string{
		"Quel délai Édouard Philippe fixe-t-il pour déposer un recours contre la décision finale de la MDPH ?",
		"Combien de réacteurs EPR supplémentaires Édouard Philippe prévoit-il d’ajouter aux 9 déjà prévus ?",
		"Quel minimum de trimestres Marine Le Pen retient-elle pour liquider sa retraite dans le projet présenté en novembre 2025 ?",
		"Quelle décote annuelle par trimestre de retraite manquant Marine Le Pen prévoit-elle chaque année ?",
	} {
		t.Run(question, func(t *testing.T) {
			people, topic := c.answerCandidates(normalize(question))
			if len(people) != 1 {
				t.Fatal("attribution de la question ambiguë")
			}
			result := newDocumentaryAnswer("proposition")
			c.answerProgrammeMetrics(&result, people[0], topic)
			if len(result.Results) != 0 {
				t.Errorf("chiffre obtenu malgré la condition non attestée : %+v", result.Results)
			}
		})
	}
}
