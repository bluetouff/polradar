package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestPublishedNumberedVoteAnswers(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition antérieure aux réponses documentaires")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, tc := range []struct {
		number   string
		question string
		facts    [][2]string
	}{
		{"9759", "Au scrutin 9759 sur le budget pour 2027, à combien s’élève la majorité absolue des suffrages exprimés ?", [][2]string{{"Majorité absolue", "230"}}},
		{"9202", "Au vote sur l’article premier du texte AESH, scrutin 9202, combien y a-t-il eu de votes contre ?", [][2]string{{"Voix contre", "119"}}},
		{"8706", "Quel résultat a obtenu la proposition de loi organique sur la réponse judiciaire aux violences sexuelles au scrutin 8706 ? Donne aussi le nombre de votants.", [][2]string{{"Nombre de votants", "570"}, {"Issue du scrutin", "adopté"}}},
		{"8705", "Combien de voix pour et d’abstentions la proposition contre les violences sexuelles et sexistes a-t-elle réunies le 13 octobre au scrutin 8705 ?", [][2]string{{"Voix pour", "503"}, {"Abstentions", "67"}}},
		{"8610", "Pour la résolution sur la commande publique au scrutin 8610, combien y a-t-il eu de voix favorables et de voix défavorables ?", [][2]string{{"Voix pour", "151"}, {"Voix contre", "187"}}},
		{"8609", "Sur la résolution relative à l’accès à l’eau potable dans les territoires ultramarins, combien de suffrages ont été exprimés au scrutin 8609 ?", [][2]string{{"Suffrages exprimés", "316"}}},
		{"8434", "Le texte visant à moderniser la gestion du patrimoine immobilier de l’État a-t-il été adopté lors du scrutin 8434 ? Combien de voix favorables ?", [][2]string{{"Voix pour", "276"}, {"Issue du scrutin", "adopté"}}},
		{"8433", "Combien de députés ont voté contre l’ensemble du projet de loi sur les phénomènes troublant l’ordre public au scrutin 8433 ?", [][2]string{{"Voix contre", "179"}}},
		{"8430", "Lors du scrutin 8430 sur l’ensemble du projet de loi relatif à la protection des enfants, combien y a-t-il eu d’abstentions ?", [][2]string{{"Abstentions", "173"}}},
		{"8427", "Au scrutin 8427 sur la souveraineté agricole, combien de suffrages ont été exprimés ? Je cherche le total des voix pour et contre.", [][2]string{{"Suffrages exprimés", "520"}}},
		{"8419", "Combien de voix contre au scrutin 8419 sur les maladies cardio-neuro-vasculaires ?", [][2]string{{"Voix contre", "0"}}},
		{"6512", "Lors du vote sur l’ensemble du texte sur le parcours inclusif des enfants à besoins éducatifs particuliers, scrutin 6512, combien y a-t-il eu de votants ?", [][2]string{{"Nombre de votants", "125"}}},
		{"6319", "L’Assemblée a-t-elle adopté le texte de la CMP sur les fraudes sociales et fiscales au scrutin 6319 ? Donne aussi les voix contre.", [][2]string{{"Voix contre", "182"}, {"Issue du scrutin", "adopté"}}},
	} {
		t.Run(tc.number, func(t *testing.T) {
			out := answerThroughTransports(t, h, tc.question, c.commit)
			raw, err := json.Marshal(out.Data)
			if err != nil {
				t.Fatal(err)
			}
			var answer documentaryAnswer
			if err := json.Unmarshal(raw, &answer); err != nil {
				t.Fatal(err)
			}
			if answer.Intent != "scrutin" || answer.State != "documente" || len(answer.Results) != 1 {
				t.Fatalf("scrutin %s non résolu : %s", tc.number, answer.State)
			}
			item := answer.Results[0]
			id := "VTANR5L17V" + tc.number
			url := "https://www.assemblee-nationale.fr/dyn/17/scrutins/" + tc.number
			if item.ID != id || len(item.Sources) != 1 || item.Sources[0].ID != id || item.Sources[0].URL != url || len(item.Facts) != len(tc.facts) {
				t.Fatalf("preuve ou faits inattendus : %+v", item)
			}
			for i, want := range tc.facts {
				fact := item.Facts[i]
				if fact.Label != want[0] || fact.Value != want[1] || fact.ValeurCitable != want[1] || fact.URLSource != url || fact.SourceID != id || fact.Period != item.Date {
					t.Errorf("fait %d : %+v, attendu %v", i, fact, want)
				}
			}
		})
	}
	t.Run("totaux officiels distincts", func(t *testing.T) {
		const id = "VTANR5L17V8427"
		const url = "https://www.assemblee-nationale.fr/dyn/17/scrutins/8427"
		rpc := runTool(h, "polradar_donnees", dataArgs{Collection: "parlement", ID: id, ExpectedRevision: c.commit})
		var response struct {
			Result struct {
				IsError           bool
				StructuredContent output
			}
		}
		if rpc.Code != http.StatusOK || json.Unmarshal(rpc.Body.Bytes(), &response) != nil || response.Result.IsError || response.Result.StructuredContent.Commit != c.commit {
			t.Fatalf("lecture du scrutin %s : HTTP %d", id, rpc.Code)
		}
		expectComparisonFields(t, response.Result.StructuredContent.Data, map[string]any{
			"/publication/id":                id,
			"/publication/source":            url,
			"/publication/totaux/exprimes":   float64(520),
			"/publication/totaux/votants":    float64(561),
			"/publication/totaux/pour":       float64(296),
			"/publication/totaux/contre":     float64(224),
			"/publication/totaux/abstention": float64(41),
		})
	})
	for _, tc := range []struct{ name, question, state, reason, id string }{
		{"absent", "Combien de voix contre au scrutin 999999 ?", "sans-resultat", "aucune_correspondance", ""},
		{"ambigu", "Combien de voix pour au scrutin numéro 1 ?", "ambigu", "numero_reutilise", ""},
		{"même numéro du Sénat dans deux sessions", "Quel résultat au scrutin 263 du Sénat ?", "ambigu", "numero_reutilise", ""},
		{"Sénat avec un objet incompatible", "Quel résultat au scrutin 263 du Sénat sur la pêche à pied ?", "sans-resultat", "aucune_correspondance", ""},
		{"deux numéros", "Combien de voix contre au scrutin 9202 ou au scrutin 9203 ?", "ambigu", "scrutin_a_preciser", ""},
		{"législature", "Combien de voix pour au scrutin numéro 1 de la 17e législature ?", "documente", "", "VTANR5L17V1"},
		{"date complète", "Combien de voix pour au scrutin numéro 1 du 4 juillet 2017 ?", "documente", "", "VTANR5L15V1"},
		{"date sans année", "Combien de voix pour au scrutin numéro 1 du 11 juillet ?", "documente", "", "VTANR5L16V1"},
		{"date incompatible", "Combien de voix contre au scrutin numéro 9202 du 30 octobre ?", "sans-resultat", "aucune_correspondance", ""},
		{"date invalide", "Combien de voix contre au scrutin 9202 du 31 novembre 2026 ?", "ambigu", "date_scrutin_invalide", ""},
		{"institution incompatible", "Combien de voix contre au scrutin 9202 au Sénat ?", "sans-resultat", "aucune_correspondance", ""},
		{"numéro réutilisé et sujet incompatible", "Combien de voix pour au scrutin numéro 1 sur la gravité quantique ?", "sans-resultat", "aucune_correspondance", ""},
		{"issue et sujet incompatible", "Quel est le résultat du scrutin 8419 sur la stratégie nationale de lutte contre l’antisémitisme ?", "sans-resultat", "aucune_correspondance", ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			out := answerThroughTransports(t, h, tc.question, c.commit)
			expected := map[string]any{"/intention": "scrutin", "/etat": tc.state}
			if tc.reason != "" {
				expected["/motif"] = tc.reason
			}
			if tc.id != "" {
				expected["/resultats/0/id"] = tc.id
			}
			expectComparisonFields(t, out.Data, expected)
			if tc.state == "sans-resultat" && !out.Empty {
				t.Fatal("le scrutin ne respecte pas le périmètre demandé")
			}
		})
	}
	for _, tc := range []struct{ name, question, number, title, count string }{
		{"objet incompatible", "Combien de voix contre au scrutin 8419 sur la stratégie nationale de lutte contre l’antisémitisme ?", "8419", "maladies cardio-neuro-vasculaires", "0"},
		{"date exacte et objet incompatible", "Combien de voix contre au scrutin 8419 du 20 juillet 2026 sur la stratégie nationale de lutte contre l’antisémitisme ?", "8419", "maladies cardio-neuro-vasculaires", "0"},
		{"autre scrutin et valeur non nulle", "Le 20 juillet 2026 à l’Assemblée, combien de députés ont voté contre la souveraineté agricole au scrutin n°8420 ?", "8420", "montagne vivante et souveraine", "198"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			out := answerThroughTransports(t, h, tc.question, c.commit)
			id := "VTANR5L17V" + tc.number
			url := "https://www.assemblee-nationale.fr/dyn/17/scrutins/" + tc.number
			expectComparisonFields(t, out.Data, map[string]any{
				"/etat":                                 "documente",
				"/motif":                                "sujet_scrutin_incompatible",
				"/couverture/total":                     float64(1),
				"/resultats/0/id":                       id,
				"/resultats/0/chiffres/0/libelle":       "Voix contre",
				"/resultats/0/chiffres/0/valeurCitable": tc.count,
				"/resultats/0/chiffres/0/sourceId":      id,
				"/resultats/0/chiffres/0/urlSource":     url,
			})
			for path, want := range map[string]string{
				"/explication":                      "L’intitulé officiel diffère",
				"/resultats/0/titre":                tc.title,
				"/resultats/0/chiffres/0/condition": "Uniquement pour le scrutin n°" + tc.number,
			} {
				value, _ := answerAt(out.Data, path)
				text, _ := value.(string)
				if !strings.Contains(text, want) {
					t.Errorf("%s : %q doit contenir %q", path, text, want)
				}
			}
			if out.Empty {
				t.Fatal("le décompte du scrutin est documenté")
			}
		})
	}
}
