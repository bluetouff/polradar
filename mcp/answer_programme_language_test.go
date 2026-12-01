package main

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestPublishedProgrammeNaturalQuestions(t *testing.T) {
	data := &store{root: publishedSite(t)}
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition antérieure à ces fiches")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, row := range []struct {
		name, question, person, measure, author, scope, source string
	}{
		{"credit", "Quel dispositif a présenté Gabriel Attal pour le crédit immobilier de l’ancien conjoint après une séparation ?", "attal", "attal-ffb-organisme-logement-relais-part-exconjoint", "Gabriel Attal", "campagne", "ffb-20261119-attal-3796s"},
		{"adaptation", "Quel mécanisme Delphine Batho a-t-elle décrit pour adapter les écoles et hôpitaux au changement climatique ?", "batho", "batho-ecoles-hopitaux-adaptation", "Delphine Batho", "campagne", "batho-programme-securite-climatique"},
		{"sport", "Quel dispositif Teddy Riner met-il en avant pour augmenter la place du sport à l’école ?", "riner", "riner-augmenter-sport-ecole", "Teddy Riner", "campagne", "riner-parisien-beziers-sport-ecole-20261127"},
		{"publicite", "Quelle solution Delphine Batho envisage-t-elle pour retirer les écrans publicitaires de l’espace public ?", "batho", "batho-ecrans-publicitaires-espace-public", "Delphine Batho", "campagne", "batho-programme-beaute"},
		{"constitution", "Quel dispositif a annoncé Serge Tinland pour la modernisation de la Constitution par référendum ?", "tinland", "tinland-referendum-constitution", "Serge Tinland", "campagne", "tinland-politique-interieure"},
		{"attribution-personnelle", "Quel dispositif David Lisnard met-il en avant à titre personnel pour l’éveil des enfants par la musique ?", "lisnard", "lisnard-video-projet-national-eveil-musical", "David Lisnard", "orientation", "lisnard-video-yybwoq-pzzo-2568"},
		{"attribution-parti-nationalite", "Que propose le parti de Marine Le Pen sur la suppression du droit du sol ?", "lepen", "lepen-supprimer-droit-du-sol-parti", "Rassemblement national", "parti", "rn-petition-droit-du-sol"},
		{"attribution-parti-prevention", "Que propose le parti de David Lisnard pour la prévention et les résultats mesurables ?", "lisnard", "lisnard-lier-financement-prevention-resultats-mesurables", "Nouvelle Énergie", "parti", "nouvelle-energie-livret-sante-2026"},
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
				if item.ID == row.measure && item.Person == row.person && item.Author == row.author &&
					item.Status == row.scope && item.Version != "" && strings.HasPrefix(item.URL, site+"/mesures/"+row.measure+"/#version-") &&
					slices.ContainsFunc(item.Sources, func(source answerSource) bool {
						return source.ID == row.source && source.Passage != "" && strings.HasPrefix(source.URL, "https://")
					}) {
					return
				}
			}
			t.Errorf("fiche ou provenance attendue absente : %s (%s, %s, %v)", row.measure, answer.State, answer.Intent, answer.Results)
		})
	}
	for _, row := range []struct {
		name, question, state string
	}{
		{"quantite", "Quel dispositif Teddy Riner met-il en avant pour augmenter la place du sport à 12 heures par semaine à l’école ?", "sans-resultat"},
		{"condition", "Quel dispositif a présenté Gabriel Attal pour le crédit immobilier de l’ancien conjoint après un décès ?", "sans-resultat"},
		{"condition-a-titre-personnel", "Quel dispositif a présenté Gabriel Attal pour le crédit immobilier de l’ancien conjoint à titre personnel après une séparation ?", "sans-resultat"},
		{"date", "Quel dispositif a annoncé Serge Tinland en 2018 pour la modernisation de la Constitution par référendum ?", "sans-resultat"},
		{"attribution-incompatible", "Que propose personnellement Raphaël Glucksmann pour encadrer les loyers et maintenir les aides au logement ?", "sans-resultat"},
		{"parti-a-preciser", "Que propose le parti de Raphaël Glucksmann pour maintenir les aides au logement et encadrer les loyers ?", "ambigu"},
		{"attribution-incompatible-reference", "Que propose personnellement Raphaël Glucksmann dans la fiche ps-travail-smic ?", "sans-resultat"},
		{"aucun-sujet", "Quel dispositif Teddy Riner met-il en avant ?", "ambigu"},
		{"attribution-contradictoire", "Que propose le parti de Raphaël Glucksmann personnellement sur les aides au logement ?", "ambigu"},
	} {
		t.Run(row.name, func(t *testing.T) {
			response := answerThroughTransports(t, h, row.question, c.commit)
			state, _ := answerAt(response.Data, "/etat")
			results, _ := answerAt(response.Data, "/resultats")
			if state != row.state || len(results.([]any)) != 0 {
				t.Errorf("périmètre modifié : état %s, %d fiches", state, len(results.([]any)))
			}
		})
	}
}
