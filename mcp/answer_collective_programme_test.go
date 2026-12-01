package main

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestPublishedCollectiveProgrammeAttribution(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition antérieure à ces fiches")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, row := range []struct {
		name, question, measure, author, source string
	}{
		{"smic", "Quel serait le montant du SMIC dans le projet du PS ?", "ps-travail-smic", "Parti socialiste", "ps-projet-2027-vivre-libres"},
		{"aides-au-logement", "Le PS propose-t-il de maintenir les aides au logement ?", "ps-logement-loyers", "Parti socialiste", "ps-projet-2027-vivre-libres"},
		{"contre-budget", "Que prévoit le groupe RN dans son contre-budget pour la dotation de l’audiovisuel public ?", "groupe-rn-reduire-dotation-privatiser-audiovisuel-public", "Groupe Rassemblement national", "groupe-rn-contre-budget-2027"},
		{"contre-budget-2027", "Que défend le Groupe Rassemblement national dans son contre-budget 2027 sur la privatisation de l’audiovisuel public ?", "groupe-rn-reduire-dotation-privatiser-audiovisuel-public", "Groupe Rassemblement national", "groupe-rn-contre-budget-2027"},
		{"prevention", "Que recommande Nouvelle Énergie sur la prévention et les résultats mesurables ?", "lisnard-lier-financement-prevention-resultats-mesurables", "Nouvelle Énergie", "nouvelle-energie-livret-sante-2026"},
		{"droit-du-sol", "Que préconise le Rassemblement national sur la suppression du droit du sol ?", "lepen-supprimer-droit-du-sol-parti", "Rassemblement national", "rn-petition-droit-du-sol"},
	} {
		t.Run(row.name, func(t *testing.T) {
			response := answerThroughTransports(t, h, row.question, c.commit)
			body, err := json.Marshal(response.Data)
			if err != nil {
				t.Fatal(err)
			}
			var answer documentaryAnswer
			if err := json.Unmarshal(body, &answer); err != nil {
				t.Fatal(err)
			}
			for _, item := range answer.Results {
				if item.Author != row.author || item.Person != "" || item.Status != "parti" {
					t.Errorf("attribution hors périmètre : %q, dossier %q, portée %q", item.Author, item.Person, item.Status)
				}
			}
			for _, item := range answer.Results {
				if item.ID != row.measure || item.Version == "" || !strings.HasPrefix(item.URL, site+"/mesures/"+row.measure+"/#version-") ||
					!slices.ContainsFunc(item.Sources, func(source answerSource) bool {
						return source.ID == row.source && source.Passage != "" && strings.HasPrefix(source.URL, "https://")
					}) {
					continue
				}
				if row.name == "smic" && !slices.ContainsFunc(item.Facts, func(fact answerFact) bool {
					return fact.Value == "1690" && fact.Unit == "€" && fact.Period == "mois" && fact.Basis == "net" && fact.SourceID == row.source
				}) {
					t.Error("montant mensuel net et sourcé absent")
				}
				return
			}
			t.Errorf("fiche ou citation absente : %s (%s)", row.measure, answer.State)
		})
	}
	for _, row := range []struct{ name, question, state string }{
		{"sigle-ambigu", "Que propose le RN sur l’audiovisuel public ?", "ambigu"},
		{"deux-organisations", "Que propose le PS et Nouvelle Énergie sur les aides au logement ?", "ambigu"},
		{"annee-differente", "Que prévoit le groupe RN dans son contre-budget 2025 pour la privatisation de l’audiovisuel public ?", "sans-resultat"},
		{"mauvais-signataire", "Que propose le Parti socialiste dans la fiche lepen-supprimer-droit-du-sol-parti ?", "sans-resultat"},
		{"signature-non-verifiee", "Que propose le PS dans la fiche ps-securites-avis-conforme-csm-nomination-magistrats-parquet ?", "sans-resultat"},
		{"base-non-documentee", "Quel serait le montant du SMIC brut dans le projet du PS ?", "sans-resultat"},
		{"aucun-sujet", "Que propose le PS ?", "ambigu"},
		{"aucun-passage", "Que propose Nouvelle Énergie pour transférer le siège de la Banque centrale européenne à Brest ?", "sans-resultat"},
	} {
		t.Run(row.name, func(t *testing.T) {
			response := answerThroughTransports(t, h, row.question, c.commit)
			state, _ := answerAt(response.Data, "/etat")
			results, _ := answerAt(response.Data, "/resultats")
			items, ok := results.([]any)
			if state != row.state || !ok || len(items) != 0 {
				t.Errorf("état %s, %d résultats (attendu %s sans résultat)", state, len(items), row.state)
			}
		})
	}
}

func TestPublishedCoalitionProjectAttribution(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	const sourceID = "ecologistes-projet-protocole-lfi-20261130"
	if _, ok := c.bySource[sourceID]; !ok {
		t.Skip("édition antérieure au projet de coalition")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, row := range []struct{ question, measure, fragment string }{
		{"Que prévoit le projet d’accord entre LFI et Les Écologistes sur l’aide à l’Ukraine ?", "aide-financiere-militaire-civile-ukraine", "#page=13"},
		{"Que contient le projet de coalition Les Écologistes et LFI sur le moratoire des centres de données non souverains ?", "moratoire-centres-donnees-non-souverains", "#page=12"},
	} {
		t.Run(row.measure, func(t *testing.T) {
			response := answerThroughTransports(t, h, row.question, c.commit)
			body, err := json.Marshal(response.Data)
			if err != nil {
				t.Fatal(err)
			}
			var answer documentaryAnswer
			if err := json.Unmarshal(body, &answer); err != nil {
				t.Fatal(err)
			}
			for _, item := range answer.Results {
				if item.Author != coalitionAuthor || item.Person != "" || item.Status != "parti" || !strings.Contains(item.Summary, "soumis au vote des adhérents écologistes") {
					t.Errorf("projet collectif mal qualifié : %#v", item)
				}
			}
			for _, item := range answer.Results {
				if item.ID == "projet-coalition-lfi-ecologistes-"+row.measure && item.Version == item.ID+"-v1" &&
					slices.ContainsFunc(item.Sources, func(source answerSource) bool {
						return source.ID == sourceID && source.Passage != "" && strings.HasSuffix(source.URL, row.fragment)
					}) {
					return
				}
			}
			t.Errorf("proposition ou page source absente : %s (%s : %s)", row.measure, answer.State, body)
		})
	}
}
