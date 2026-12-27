package main

import (
	"testing"
	"time"
)

func TestPublishedSurveyClaim(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	const question = "David Lisnard passe-t-il devant Jean-Luc Mélenchon dans tous les sondages de décembre 2026 ? Donne-moi une preuve et un contre-exemple."
	if c.commit == answerLegacyCommit {
		out := answerThroughTransports(t, h, question, c.commit)
		expectComparisonFields(t, out.Data, map[string]any{
			"/etat": "partiel", "/motif": "collection_indisponible",
		})
		if _, ok := answerAt(out.Data, "/verificationSondages"); ok {
			t.Fatal("Verdict publié sans listes exploitables")
		}
		return
	}
	d, err := c.radarExplorer()
	if err != nil {
		t.Fatal(err)
	}
	if d.AsOf < "2026-12-26" {
		t.Skip("édition antérieure aux enquêtes de la recette")
	}
	current := map[string]any{
		"/etat": "documente", "/verificationSondages/verdict": "contredit", "/verificationSondages/candidat": "lisnard",
		"/verificationSondages/adversaire": "melenchon", "/verificationSondages/frequence": "toujours",
		"/verificationSondages/tour": "premier", "/verificationSondages/debut": "2026-12-01",
		"/verificationSondages/finDemandee": "2026-12-31", "/verificationSondages/baseDates": "publication",
		"/resultats/0/statut": "devant", "/resultats/1/statut": "derriere", "/resultats/2/statut": "egalite",
	}
	if d.AsOf == "2026-12-26" {
		current["/verificationSondages/periodeEchue"] = false
		current["/verificationSondages/devant"] = float64(9)
		current["/verificationSondages/derriere"] = float64(26)
		current["/verificationSondages/egalites"] = float64(4)
		current["/verificationSondages/enquetes"] = float64(12)
		current["/verificationSondages/listesSansLesDeuxCandidats"] = float64(10)
		current["/resultats/1/sources/0/url"] = "https://www.commission-des-sondages.fr/files/notices/2026/decembre/10442-pres-iv-toluna-harris-interactive-20-decembre.pdf#page=37"
	}
	if d.AsOf == "2026-12-26" {
		t.Run("avances observées avant la fin de la période", func(t *testing.T) {
			out := answerThroughTransports(t, h, "Marine Le Pen devance-t-elle toujours Jean-Luc Mélenchon au second tour dans les sondages de décembre 2026 ?", c.commit)
			expectComparisonFields(t, out.Data, map[string]any{
				"/etat": "partiel", "/verificationSondages/verdict": "indetermine",
				"/verificationSondages/periodeEchue": false, "/verificationSondages/devant": float64(9),
			})
		})
	}
	for _, tc := range []struct {
		name, question string
		want           map[string]any
	}{
		{"preuve et contre-exemple", question, current},
		{"dates et sens de la relation", "Jean-Luc Mélenchon devance-t-il parfois David Lisnard dans les sondages publiés du 10 au 16 décembre 2026 ?", map[string]any{
			"/verificationSondages/candidat": "melenchon", "/verificationSondages/adversaire": "lisnard",
			"/verificationSondages/verdict": "verifie", "/verificationSondages/frequence": "parfois",
			"/verificationSondages/debut": "2026-12-10", "/verificationSondages/finDemandee": "2026-12-16",
			"/verificationSondages/periodeEchue": true,
		}},
		{"second tour sans scénario commun", "David Lisnard devance-t-il toujours Jean-Luc Mélenchon au second tour dans les sondages de décembre 2026 ?", map[string]any{
			"/etat": "sans-resultat", "/motif": "aucun_scenario_commun",
			"/verificationSondages/verdict": "indetermine", "/verificationSondages/tour": "second",
		}},
		{"duel sur une période fermée", "Marine Le Pen devance-t-elle toujours Jean-Luc Mélenchon dans les duels testés par les sondages du 1er au 20 décembre 2026 ?", map[string]any{
			"/verificationSondages/verdict": "verifie", "/verificationSondages/tour": "second",
			"/verificationSondages/devant": float64(9), "/verificationSondages/derriere": float64(0),
			"/resultats/0/chiffres/0/valeur": "66", "/resultats/0/chiffres/1/valeur": "34",
		}},
		{"période future", "David Lisnard devance-t-il toujours Jean-Luc Mélenchon dans les sondages de décembre 2050 ?", map[string]any{
			"/etat": "sans-resultat", "/motif": "periode_apres_edition",
		}},
		{"mois sans année", "David Lisnard devance-t-il toujours Jean-Luc Mélenchon dans les sondages de décembre ?", map[string]any{
			"/etat": "ambigu", "/motif": "periode_sondages_a_preciser",
		}},
		{"périmètre institut", "David Lisnard devance-t-il Jean-Luc Mélenchon dans les sondages Ifop publiés du 10 au 16 décembre 2026 ?", map[string]any{
			"/verificationSondages/instituts/0": "Ifop",
			"/verificationSondages/devant":      float64(3), "/verificationSondages/derriere": float64(4),
			"/resultats/0/auteur": "Ifop", "/resultats/1/auteur": "Ifop",
		}},
		{"exclusion d’institut", "David Lisnard devance-t-il Jean-Luc Mélenchon dans les sondages de décembre 2026 sauf ceux d’Ifop ?", map[string]any{
			"/etat": "ambigu", "/motif": "affirmation_a_preciser",
		}},
		{"population demandée", "David Lisnard devance-t-il Jean-Luc Mélenchon dans les sondages réalisés auprès des 18–24 ans en décembre 2026 ?", map[string]any{
			"/etat": "ambigu", "/motif": "affirmation_a_preciser",
		}},
		{"écart demandé", "David Lisnard devance-t-il Jean-Luc Mélenchon de 2 points dans les sondages de décembre 2026 ?", map[string]any{
			"/etat": "ambigu", "/motif": "affirmation_a_preciser",
		}},
		{"date relative hors lecture", "David Lisnard devance-t-il Jean-Luc Mélenchon dans les sondages aujourd’hui ?", map[string]any{
			"/etat": "ambigu", "/motif": "periode_sondages_a_preciser",
		}},
		{"période relative non reconnue", "David Lisnard devance-t-il Jean-Luc Mélenchon dans les sondages sur les 2 dernières semaines ?", map[string]any{
			"/etat": "ambigu", "/motif": "periode_sondages_a_preciser",
		}},
		{"date impossible", "David Lisnard devance-t-il Jean-Luc Mélenchon dans les sondages du 31 novembre 2026 au 15 décembre 2026 ?", map[string]any{
			"/etat": "ambigu", "/motif": "periode_sondages_a_preciser",
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			out := answerArgsThroughTransports(t, h, answerArgs{Question: tc.question, Format: "court", ExpectedRevision: c.commit})
			expectComparisonFields(t, out.Data, tc.want)
		})
	}
}
