package main

import (
	"encoding/json"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestProgrammeAnnualScheduleSubject(t *testing.T) {
	for _, question := range []string{
		"Combien investir par mois dans le fonds souverain, et pour quelle durée ?",
		"Dans le livret, quels montants annuels pour le fonds souverain ?",
		"Quel montant et quel calendrier pour le fonds souverain en 2028 ?",
		"Quel montant total et quel calendrier pour le fonds souverain ?",
		"Quel montant annuel pour le fonds souverain sur dix ans ?",
		"Combien d’emplois l’industrie créera-t-elle chaque année ?",
		"Quel montant annuel et quel calendrier pour le fonds souverain sans les incitations fiscales ?",
	} {
		if subject := programmeAnnualScheduleSubject(normalize(question)); len(subject) != 0 {
			t.Errorf("question hors périmètre : %q → %v", question, subject)
		}
	}
	for _, condition := range []string{"Réservé aux personnes de 18 ans.", "Annonce faite il y a deux ans."} {
		if programmeAmountHasDuration(condition) {
			t.Errorf("durée d'investissement indue pour %q", condition)
		}
	}
}

func TestPublishedProgrammeAnnualFundingSchedule(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	const id = "polony-orienter-epargne-fonds-souverain"
	index, ok := c.byID[id]
	if !ok || c.Measures[index].Revision < 4 {
		t.Skip("édition antérieure aux deux calendriers")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	version := id + "-v" + strconv.Itoa(c.Measures[index].Revision)

	for _, question := range []string{
		"Que prévoit Natacha Polony pour le montant et le calendrier du fonds souverain industriel ?",
		"Fonds souverain de Natacha Polony, combien par an et pendant combien de temps ?",
		"Combien Natacha Polony veut-elle investir chaque année dans son fonds souverain ?",
		"Quels montants annuels et sur combien d’années pour le fonds souverain de Polony ?",
		"Quel est le budget annuel du fonds souverain de Polony et quelle durée est annoncée ?",
		"Quelle somme par an dans le fonds souverain de Polony et sur combien d’années, sources à l’appui ?",
		"Quel montant et quelles échéances Natacha Polony annonce-t-elle pour son fonds souverain ?",
	} {
		t.Run(question, func(t *testing.T) {
			reply := answerThroughTransports(t, h, question, c.commit)
			raw, err := json.Marshal(reply.Data)
			if err != nil {
				t.Fatal(err)
			}
			var answer documentaryAnswer
			if err := json.Unmarshal(raw, &answer); err != nil {
				t.Fatal(err)
			}
			if answer.State != "documente" || len(answer.Results) != 1 {
				t.Fatalf("une fiche documentée attendue : état %s, %d résultats", answer.State, len(answer.Results))
			}
			item := answer.Results[0]
			if item.ID != id || item.Version != version || item.Author != "Natacha Polony" ||
				!strings.Contains(item.Summary, "2040") || !strings.Contains(item.Summary, "2037") {
				t.Fatalf("version, auteur ou horizons incorrects : %+v", item)
			}
			if len(item.Facts) != 2 || len(item.Sources) != 2 {
				t.Fatalf("deux montants annuels et deux sources attendus : %v, %v", item.Facts, item.Sources)
			}
			expected := []struct{ value, duration, source, url string }{
				{"27000000000", "quinze ans", "polony-quinze-mesures-2027", "https://www.npolony.fr/projet/mesures/programme-mesures.pdf#page=5"},
				{"40000000000", "dix ans", "polony-meeting-industrie-20261212", "https://www.npolony.fr/discours/premier-meeting/un-new-deal-productif"},
			}
			for i, want := range expected {
				fact := item.Facts[i]
				source, ambiguous := answerFactReference(fact, item.Sources)
				if fact.Value != want.value || fact.Unit != "euros" || fact.Period != "an" ||
					!strings.Contains(fact.Condition, want.duration) || fact.SourceID != want.source ||
					fact.URLSource != want.url || ambiguous || source.Passage == "" {
					t.Errorf("montant annuel ou référence déformée : %+v", fact)
				}
			}
		})
	}
}
