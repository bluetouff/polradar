package main

import "testing"

func TestPublishedEuropeanAmendmentAnswer(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	if c.contract.major("parlement-europeen") == 0 {
		t.Skip("archives européennes absentes de l’édition")
	}
	const (
		vote    = "MTG-PL-2024-03-13-DEC-166377"
		minutes = "PV-9-2024-03-13-RCV-ITM-015"
	)
	for _, test := range []struct {
		question string
		state    string
	}{
		{"Combien de voix pour et de voix contre le registre du Parlement européen donne-t-il pour l’amendement 102 du rapport Vázquez Lázara du 13 mars 2024 ? Donne les deux nombres.", "documente"},
		{"Combien de voix pour et contre l’amendement 102 du rapport Vázquez Lázara du 13 mars 2024 au Parlement européen ?", "documente"},
		{"Parlement européen le 2024-03-13. Voix pour et contre dans le scrutin sur l’amendement n° 102, rapport Vázquez Lázara ?", "documente"},
		{"Combien de voix pour et contre pour le scrutin MTG-PL-2024-03-13-DEC-166377 ?", "documente"},
		{"Combien de voix pour et contre l’amendement 102 du rapport Auteur Inconnu du 13 mars 2024 au Parlement européen ?", "sans-resultat"},
		{"Combien de voix pour et contre l’amendement 102 du rapport Vázquez Lázara au Parlement européen ?", "ambigu"},
	} {
		payload, _, err := c.answer(answerArgs{Question: test.question, ExpectedRevision: c.commit})
		if err != nil {
			t.Fatalf("%q : %v", test.question, err)
		}
		got := payload.(documentaryAnswer)
		if got.Intent != "scrutin" || got.State != test.state {
			t.Errorf("%q : intention=%s, état=%s, motif=%s", test.question, got.Intent, got.State, got.Reason)
			continue
		}
		if test.state != "documente" {
			continue
		}
		if len(got.Results) != 1 {
			t.Errorf("%q : %d résultats", test.question, len(got.Results))
			continue
		}
		item := got.Results[0]
		const minutesURL = "https://data.europarl.europa.eu/eli/dl/doc/" + minutes
		if item.ID != vote || len(item.Sources) != 2 || item.Sources[1].ID != minutes ||
			item.Sources[1].URL != minutesURL ||
			len(item.Facts) != 2 || item.Facts[0] != (answerFact{Label: "Voix pour", Value: "262", Period: "2024-03-13", SourceID: minutes, ValeurCitable: "262", URLSource: minutesURL}) ||
			item.Facts[1] != (answerFact{Label: "Voix contre", Value: "351", Period: "2024-03-13", SourceID: minutes, ValeurCitable: "351", URLSource: minutesURL}) {
			t.Errorf("%q : mauvais scrutin ou preuves absentes : %+v", test.question, item)
		}
	}
}
