package main

import (
	"strings"
	"testing"
	"time"
)

func TestAnswerQuantityEvidenceKeepsUnitsBasisAndPeriod(t *testing.T) {
	item := newAnswerItem("salaires", "Fixer le SMIC à 1 600 euros net par mois", site+"/mesures/salaires/")
	item.Sources = []answerSource{{ID: "programme", URL: "https://example.test/texte#page=12", Passage: "p. 12"}}
	for _, test := range []struct {
		question string
		want     bool
	}{
		{"Le SMIC serait-il de 1600 € net mensuels ?", true},
		{"Le SMIC mensuel net serait-il de 1 600 euros ?", true},
		{"Le SMIC mensuel brut serait-il de 1 600 euros ?", false},
		{"Un SMIC annuel net de 1600 euros ?", false},
		{"Le SMIC mensuel net est-il d’au moins 1 500 euros ?", true},
		{"Le SMIC mensuel net est-il de moins de 1 500 euros ?", false},
		{"Le SMIC mensuel net est-il de plus de 1 600 euros ?", false},
		{"Le SMIC mensuel net est-il d’environ 1 600 euros ?", false},
		{"Le SMIC serait-il de 1 600,00 € nets par mois ?", true},
		{"Le SMIC serait-il de 1600 € bruts par mois ?", false},
		{"Le SMIC serait-il de 1600 € nets par an ?", false},
		{"Le SMIC serait-il de -1600 € nets par mois ?", false},
		{"Le SMIC serait-il de 1600 % ?", false},
		{"Le SMIC serait-il de 80 € par mois ?", false},
		{"Le SMIC serait-il de 1600 millions d’euros ?", false},
	} {
		queries := answerQuantities(test.question)
		if len(queries) != 1 || itemSupportsQuantities(item, queries) != test.want {
			t.Errorf("quantité ou périmètre incorrect pour %q : %+v", test.question, queries)
		}
	}
	if got := answerQuantities("2,5 points de PIB, dont 1,2 point de PIB par an"); len(got) != 2 || got[0].period != "" || got[1].period != "an" {
		t.Fatalf("ne pas transférer la période à une autre valeur : %+v", got)
	}
	if got := answerQuantities("SMIC mensuel brut : 2 000 €, puis montant mensuel net : 1 700 €"); len(got) != 2 ||
		got[0].basis != "brut" || got[1].basis != "net" || got[0].period != "mois" || got[1].period != "mois" {
		t.Fatalf("les bases ne doivent pas passer d’un montant à l’autre : %+v", got)
	}
	for _, test := range []struct{ question, title string }{
		{"Baisse du déficit de 2 % du PIB", "Augmenter les dépenses de 2 % du PIB"},
		{"Baisser le déficit de 2 % du PIB", "Baisse de 2 % du montant du déficit"},
		{"Un prix de 80 € HT", "Prix de 80 € TTC"},
		{"Exploitation des réacteurs jusqu’à 80 ans", "Exploitation des réacteurs jusqu’à 60 ans"},
		{"Un dispositif de 25 euros", "Un dispositif d’environ 25 euros"},
		{"Un montant d’au moins 25 euros", "Un montant d’au plus 25 euros"},
	} {
		mismatch := item
		mismatch.Title = test.title
		if itemSupportsQuantities(mismatch, answerQuantities(test.question)) {
			t.Errorf("ne pas remplacer le signe ou l’assiette de %q par %q", test.question, test.title)
		}
	}
	item.Sources[0].Passage = ""
	if itemSupportsQuantities(item, answerQuantities("1600 euros nets par mois")) {
		t.Fatal("le titre seul, sans repère documentaire, ne prouve pas une quantité")
	}
}

func TestAnswerAmbiguousSurnameDoesNotChooseACandidature(t *testing.T) {
	c := &snapshot{catalog: catalog{Candidates: []candidate{
		{ID: "camille-martin", Name: "Camille Martin"},
		{ID: "lea-martin", Name: "Léa Martin"},
	}}}
	people, topic := c.answerCandidates("que propose martin sur les transports")
	if len(people) != 0 || !answerHas(topic, "martin") {
		t.Fatal("le filtre implicite écrase une candidature homonyme")
	}
	value, empty, err := c.answer(answerArgs{Question: "Que propose Martin sur les transports ?"})
	if err != nil || !empty {
		t.Fatalf("la question ambiguë ne doit pas produire de preuve : %v", err)
	}
	a := value.(documentaryAnswer)
	if a.State != "ambigu" || a.Reason != "candidature_a_preciser" || len(a.Links) != 3 || a.Links[1].Label == a.Links[2].Label {
		t.Fatalf("il faut rendre le choix du prénom explicite : %+v", a)
	}
	people, _ = c.answerCandidates("que propose lea martin sur les transports")
	if len(people) != 1 || people[0].ID != "lea-martin" {
		t.Fatal("le prénom et le nom doivent lever l’ambiguïté")
	}
}

func TestPublishedUnsupportedPremisesStayOutsideResults(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	const vessel = "becht-ouvrir-le-porte-avions-charles-de-gaulle-au-public-apres-son-retrait-du-servic"
	if _, ok := c.byID[vessel]; !ok {
		t.Skip("édition antérieure aux fiches témoins")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, question := range []string{
		"Qui propose la retraite à 80 ans ?",
		"Quel est le programme présidentiel 2027 de Charles de Gaulle ?",
		"Quel est le programme présidentiel 2027 de Marie Curie ?",
		"Quel candidat propose un SMIC mensuel de 80 euros ?",
		"Qui propose un SMIC brut mensuel de 1 700 euros ?",
		"Qui propose un départ à la retraite à 60 ans et 89 annuités ?",
		"Melenchon propose-t-il une retraite a 80 ans ?",
		"Charles de Gaulle a-t-il un programme pour 2027 ?",
		"Que propose Charles de Gaulle dans son programme 2027 ?",
		"Qui propose un SMIC de 80 euros par mois ?",
		"Qui propose un SMIC de 1 600 euros nets par heure ?",
		"Quels candidats ne veulent pas de la retraite à 60 ans ?",
		"Que propose Marie Curie sur les retraites ?",
	} {
		t.Run(question, func(t *testing.T) {
			out := answerThroughTransports(t, h, question, c.commit)
			if !out.Empty {
				t.Fatal("une réponse à une prémisse non étayée doit rester vide")
			}
			expectComparisonFields(t, out.Data, map[string]any{"/etat": "sans-resultat", "/resultats": []any{}})
		})
	}
	for _, test := range []struct{ question, key, value string }{
		{"Que sait-on du porte-avions Charles-de-Gaulle ?", "/resultats/0/id", vessel},
		{"Quelles propositions mentionnent le porte-avions Charles-de-Gaulle ?", "/resultats/0/id", vessel},
		{"Quel âge de départ à la retraite propose Jean-Luc Mélenchon ?", "/resultats/0/candidatureAssociee", "melenchon"},
		{"Que propose Jean-Luc Mélenchon sur les retraites ?", "/resultats/0/candidatureAssociee", "melenchon"},
	} {
		out := answerThroughTransports(t, h, test.question, c.commit)
		expectComparisonFields(t, out.Data, map[string]any{test.key: test.value})
	}
	raw := answerThroughTransports(t, h, "Qui veut prolonger les réacteurs nucléaires à 80 ans ?", c.commit)
	rows := raw.Data.(map[string]any)["resultats"].([]any)
	if _, known := c.byID["retailleau-nov29-fixer-horizon-exploitation-reacteurs-80-ans"]; known && raw.Empty {
		t.Fatal("la proposition de fixer un horizon de 80 ans est documentée")
	}
	for _, row := range rows {
		if !strings.Contains(row.(map[string]any)["titre"].(string), "80 ans") {
			t.Fatalf("un autre horizon ne prouve pas la proposition demandée : %+v", row)
		}
	}
}
