package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func TestPublishedProgrammeNumeriqueBranco(t *testing.T) {
	corpus, err := (&store{root: publishedSite(t)}).load()
	if err != nil {
		t.Fatal(err)
	}
	// This compatibility fixture predates the digital review in the dossier export.
	if corpus.commit == answerLegacyCommit {
		t.Skip("édition antérieure au raccordement de la revue numérique")
	}
	for _, question := range []string{
		"C'est quoi le programme de branco sur le numérique ?",
		"Quelles sont les propositions numériques de Juan Branco ?",
		"Quel est le programme de Juan Branco en matière de numérique ?",
	} {
		value, empty, err := corpus.answer(answerArgs{Question: question})
		if err != nil || empty {
			t.Fatalf("%q : %v, %v", question, value, err)
		}
		answer := value.(documentaryAnswer)
		if answer.Coverage.Total == nil || *answer.Coverage.Total < 10 || len(answer.Results) != 3 {
			t.Fatalf("couverture numérique de Branco : %+v", answer)
		}
		if answer.Coverage.URL != site+"/numerique/candidats/#branco" || answer.State != "partiel" {
			t.Fatalf("accès au dossier et limite : %+v", answer)
		}
		for _, row := range answer.Results {
			if row.Person != "branco" || row.Author != "Juan Branco" || row.Version == "" ||
				len(row.Sources) == 0 || !strings.HasPrefix(row.Sources[0].URL, "https://") || row.Sources[0].Passage == "" {
				t.Fatalf("attribution ou preuve incomplète : %+v", row)
			}
		}
	}
	value, empty, err := corpus.search(searchArgs{
		Query: "C'est quoi le programme de branco sur le numérique ?", Candidate: "branco", Mode: "preuves",
	})
	if err != nil || empty {
		t.Fatalf("recherche du dossier numérique : %v, %v", value, err)
	}
	for _, row := range value.(map[string]any)["resultats"].([]map[string]any) {
		if row["auteur"] != "Juan Branco" || row["urlVersion"] == nil || row["preuves"] == nil {
			t.Fatalf("recherche sans attribution, version ou passage : %+v", row)
		}
	}
}

func TestPublishedMeasureDiscovery(t *testing.T) {
	data := &store{root: publishedSite(t)}
	corpus, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if len(corpus.SearchThemes) == 0 {
		t.Skip("édition antérieure aux thèmes transversaux")
	}
	for _, tc := range []struct{ candidate, theme, query, id string }{
		{"zemmour", "numerique", "liberté d’expression", "zemmour-suppression-arcom"},
		{"melenchon", "agriculture", "OGM", "melenchon-ogm-ntg"},
	} {
		value, empty, err := corpus.search(searchArgs{
			Query: tc.query, Candidate: tc.candidate, Theme: tc.theme, Limit: maxSearchLimit,
		})
		if err != nil || empty {
			t.Fatalf("recherche %s/%s : %v, %v", tc.candidate, tc.theme, value, err)
		}
		found := false
		for _, row := range value.(map[string]any)["resultats"].([]map[string]any) {
			if row["id"] == tc.id && row["theme"] != tc.theme && row["urlVersion"] != nil && row["source"] != nil {
				found = true
				break
			}
		}
		if !found {
			t.Errorf("la fiche %s doit conserver sa classification et sa citation dans le thème %s", tc.id, tc.theme)
		}
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	const question = "Que propose Édouard Philippe sur la vaccination contre les papillomavirus ?"
	out := answerThroughTransports(t, h, question, corpus.commit)
	raw, err := json.Marshal(out.Data)
	if err != nil {
		t.Fatal(err)
	}
	var answer documentaryAnswer
	if err := json.Unmarshal(raw, &answer); err != nil {
		t.Fatal(err)
	}
	for _, item := range answer.Results {
		if item.ID == "philippe-vaccination-papillomavirus" && item.Author == "Édouard Philippe" && item.Version != "" && len(item.Sources) > 0 && item.Sources[0].Passage != "" {
			return
		}
	}
	t.Fatalf("réponse sourcée introuvable pour %q : %+v", question, answer.Results)
}

func TestPublishedProposalsWithSpecificWording(t *testing.T) {
	data := &store{root: publishedSite(t)}
	corpus, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := corpus.byID["riner-augmenter-sport-ecole"]; !ok {
		t.Skip("édition antérieure à la prise de parole de Béziers")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, tc := range []struct{ question, measureID, author, sourceID string }{
		{"Que propose Riner pour augmenter le sport à l’école ?", "riner-augmenter-sport-ecole", "Teddy Riner", "riner-parisien-beziers-sport-ecole-20261127"},
		{"Quelle TVA sur les matériaux biosourcés propose Fabien Roussel ?", "roussel-ffb-tva-materiaux-biosources", "Fabien Roussel", "roussel-ffb-20261119-ffb-tva-materiaux-biosources"},
		{"Que propose Gabriel Attal pour le crédit immobilier d’un ex-conjoint après une séparation ?", "attal-ffb-organisme-logement-relais-part-exconjoint", "Gabriel Attal", "ffb-20261119-attal-3796s"},
		{"Quel statut Marine Le Pen propose-t-elle pour les nouvelles implantations industrielles ?", "lepen-ref-classer-implantations-industrielles-projets-majeurs", "Marine Le Pen", "ref2026-lepen-3708s"},
	} {
		t.Run(tc.measureID, func(t *testing.T) {
			out := answerThroughTransports(t, h, tc.question, corpus.commit)
			raw, err := json.Marshal(out.Data)
			if err != nil {
				t.Fatal(err)
			}
			var answer documentaryAnswer
			if err := json.Unmarshal(raw, &answer); err != nil {
				t.Fatal(err)
			}
			for _, item := range answer.Results {
				if item.ID != tc.measureID || item.Author != tc.author || item.Version == "" {
					continue
				}
				for _, source := range item.Sources {
					if source.ID == tc.sourceID && source.Passage != "" && strings.HasPrefix(source.URL, "https://") {
						return
					}
				}
			}
			t.Fatalf("fiche ou citation absente pour %q (%s)", tc.question, answer.State)
		})
	}
}

func TestPublishedProgrammesCandidatsPrioritaires(t *testing.T) {
	data := &store{root: publishedSite(t)}
	corpus, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if corpus.commit == answerLegacyCommit {
		t.Skip("édition antérieure à ces propositions")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, row := range []struct {
		question, person, measureID, sourceID string
	}{
		{"Que propose Serge Tinland sur la sortie de l’Union européenne ?", "tinland", "tinland-referendum-union-europeenne", "tinland-politique-europeenne"},
		{"Que propose Marine Le Pen sur la place de la France dans l’OTAN ?", "lepen", "lepen-sortir-commandement-integre-otan", "lepen-euronaval-otan-2026"},
		{"Le programme de Jean-Luc Mélenchon prévoit-il de sortir de l’Union européenne ?", "melenchon", "melenchon-rester-dans-union-et-euro-negocier-traites", "melenchon-programme-18"},
		{"Que propose David Lisnard pour libérer le foncier public ?", "lisnard", "lisnard-densifier-liberer-foncier-public", "lisnard-entretien-logement-2025"},
		{"Que propose Raphaël Glucksmann sur les salaires des enseignants ?", "glucksmann", "glucksmann-revaloriser-salaire-enseignants-10-25", "glucksmann-franc-jeu-salaires-2026"},
		{"Que propose Édouard Philippe pour l’installation des médecins ?", "philippe", "philippe-reguler-installation-medecins-si-echec", "philippe-sante-2026"},
		{"Les 400 000 logements par an de Nicolas Dupont-Aignan incluent-ils les maisons à un euro ?", "dupont-aignan", "dupont-aignan-objectif-400000-logements-renoves-construits", "dupont-aignan-pap-novembre-2026-objectif-400000-logements-renoves-construits"},
		{"Quel critère de durée de travail Fabien Roussel soutient-il pour régulariser les travailleurs sans papiers ?", "roussel", "roussel-regle-six-mois-travail-titre-sejour", "roussel-lci-novembre-2026-regle-six-mois-travail-titre-sejour"},
		{"Que propose Raphaël Glucksmann pour former les jeunes à l’intelligence artificielle ?", "glucksmann", "glucksmann-former-jeunes-utilisation-ia", "glucksmann-20261102-video-522"},
		{"Quelle durée du travail annuelle Bruno Retailleau propose-t-il pour la fonction publique ?", "retailleau", "retailleau-video-1623-heures-fonction-publique", "retailleau-video-au1v0vvornu-3979"},
		{"Que propose David Lisnard pour l’éveil musical des enfants ?", "lisnard", "lisnard-video-projet-national-eveil-musical", "lisnard-video-yybwoq-pzzo-2568"},
	} {
		t.Run(row.person, func(t *testing.T) {
			result := answerThroughTransports(t, h, row.question, corpus.commit)
			body, err := json.Marshal(result.Data)
			if err != nil {
				t.Fatal(err)
			}
			var answer documentaryAnswer
			if err := json.Unmarshal(body, &answer); err != nil {
				t.Fatal(err)
			}
			for _, item := range answer.Results {
				if item.ID != row.measureID || item.Person != row.person || item.Version == "" || item.Author == "" {
					continue
				}
				for _, source := range item.Sources {
					if source.ID == row.sourceID && source.Passage != "" && strings.HasPrefix(source.URL, "https://") {
						return
					}
				}
			}
			t.Fatalf("%q : fiche attribuée ou passage absents parmi les résultats : %+v", row.question, answer)
		})
	}
}
