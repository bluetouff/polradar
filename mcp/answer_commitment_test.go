package main

import (
	"encoding/json"
	"testing"
	"time"
)

func TestPublishedCandidateCommitmentQuestions(t *testing.T) {
	data := &store{root: publishedSite(t)}
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition antérieure aux engagements examinés")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, tc := range []struct{ question, person, id, scope, author, source string }{
		{"Serge Tinland envisage-t-il un vote sur la sortie de l’Union européenne ?", "tinland", "tinland-referendum-union-europeenne", "campagne", "Serge Tinland", "tinland-politique-europeenne"},
		{"Quel vote David Lisnard souhaite-t-il pour valider les nominations à la Banque de France ?", "lisnard", "lisnard-majorite-qualifiee-nominations-institutions", "campagne", "David Lisnard", "lisnard-discours-bayeux-2026"},
		{"Quel mode de financement David Lisnard prévoit-il pour la carte scolaire ?", "lisnard", "lisnard-carte-scolaire-financement", "campagne", "David Lisnard", "ed-src-cf651445ed12afd7e2e2"},
		{"Comment serait organisé le financement de la protection sociale selon Natacha Polony ?", "polony", "polony-pacte-csg-cotisations-negociations-salaires", "campagne", "Natacha Polony", "polony-zinfos-reunion-2026"},
		{"Quel mode de financement David Lisnard prévoit-il pour les programmes de prévention ?", "lisnard", "lisnard-lier-financement-prevention-resultats-mesurables", "parti", "Nouvelle Énergie", "nouvelle-energie-livret-sante-2026"},
	} {
		t.Run(tc.id, func(t *testing.T) {
			out := answerThroughTransports(t, h, tc.question, c.commit)
			raw, err := json.Marshal(out.Data)
			if err != nil {
				t.Fatal(err)
			}
			var answer documentaryAnswer
			if err := json.Unmarshal(raw, &answer); err != nil {
				t.Fatal(err)
			}
			if answer.Intent != "proposition" {
				t.Fatalf("intention %s, attendu proposition", answer.Intent)
			}
			for _, item := range answer.Results {
				if item.Person != tc.person || item.ID != tc.id || item.Status != tc.scope || item.Author != tc.author || item.Version == "" {
					continue
				}
				for _, source := range item.Sources {
					if source.ID == tc.source && source.Passage != "" && source.URL != "" && len(item.Facts) == 0 {
						return
					}
				}
			}
			t.Fatalf("fiche ou preuve indisponible : %+v", answer)
		})
	}
	for _, tc := range []struct{ name, question, intent, state, id string }{
		{"vote passé", "Comment Gabriel Attal a-t-il voté lors du scrutin 9916 du 17 novembre 2026 à l’Assemblée nationale sur la cybersécurité ?", "scrutin", "documente", "VTANR5L17V9916"},
		{"numéro incompatible", "Serge Tinland envisage-t-il un vote sur la sortie de l’Union européenne au scrutin numéro 9916 ?", "scrutin", "sans-resultat", ""},
		{"sujet à préciser", "Quel vote David Lisnard souhaite-t-il ?", "proposition", "ambigu", ""},
		{"aucune pièce", "Serge Tinland envisage-t-il un vote sur la fusion des codes postaux ?", "proposition", "sans-resultat", ""},
		{"montant demandé", "Quel mode de financement David Lisnard prévoit-il pour la carte scolaire, et combien cela coûterait en euros ?", "financement", "ambigu", ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			out := answerThroughTransports(t, h, tc.question, c.commit)
			fields := map[string]any{"/intention": tc.intent, "/etat": tc.state}
			if tc.id != "" {
				fields["/resultats/0/id"] = tc.id
			} else if !out.Empty {
				t.Fatal("le périmètre de la question ne permet pas de déduire une réponse")
			}
			expectComparisonFields(t, out.Data, fields)
		})
	}
}
