package main

import (
	"slices"
	"strings"
	"testing"
)

func TestPublishedDatedNominalBudgetVote(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("cas du registre courant")
	}
	query := "Quel était le vote nominatif de Marine Le Pen sur la première partie du budget 2027 à l’Assemblée le 4 novembre 2026 ?"
	value, empty, err := c.answer(answerArgs{Question: query})
	if err != nil || empty {
		t.Fatalf("vote introuvable : %v, %#v", err, value)
	}
	answer := value.(documentaryAnswer)
	if answer.Intent != "scrutin" || answer.State != "documente" || len(answer.Results) != 1 || answer.Results[0].ID != "VTANR5L17V9759" {
		t.Fatalf("mauvais relevé : %#v", answer)
	}
	if !slices.ContainsFunc(answer.Results[0].Facts, func(f answerFact) bool {
		return f.Label == "Marine Le Pen" && f.Value == "contre" && f.Condition == "Vote par délégation" &&
			f.URLSource == "https://www.assemblee-nationale.fr/dyn/17/scrutins/9759"
	}) {
		t.Fatalf("vote nominatif non relié : %#v", answer.Results[0].Facts)
	}
}

func TestPublishedBundleKeepsIndependentEvidence(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("cas des relations de l’édition courante")
	}
	get := func(q string) documentaryAnswer {
		t.Helper()
		data, empty, err := c.answer(answerArgs{Question: q, Format: "court"})
		if err != nil || empty {
			t.Fatalf("%s : %v, %#v", q, err, data)
		}
		return data.(documentaryAnswer)
	}
	query := "Compare Marine Le Pen et Gabriel Attal sur l'aide à mourir, et comment ont-ils voté au scrutin du 15 juillet 2026 ? Quel est le droit en vigueur ?"
	answer := get(query)
	if answer.Intent != "dossier" || len(answer.Parts) != 3 || len(answer.Parts[0].People) != 2 {
		t.Fatalf("volets de preuve incomplets : %#v", answer)
	}
	votes := answer.Parts[1]
	if votes.Kind != "scrutin" || len(votes.Items) != 1 || answer.Results[votes.Items[0]].ID != "VTANR5L17V8280" {
		t.Fatalf("le dossier doit lire le relevé relié à cette date : %#v", votes)
	}
	for _, row := range []struct{ name, vote string }{{"Marine Le Pen", "contre"}, {"Gabriel Attal", "pour"}} {
		if !slices.ContainsFunc(answer.Results[votes.Items[0]].Facts, func(f answerFact) bool {
			return f.Label == row.name && f.Value == row.vote && strings.HasSuffix(f.URLSource, "/scrutins/8280")
		}) {
			t.Fatalf("preuve nominative absente : %s", row.name)
		}
	}
	linked := get(strings.Replace(query, "comment ont-ils voté au scrutin du 15 juillet 2026", "quel a été leur vote", 1))
	if picks := linked.Parts[1].Items; len(picks) != 1 || linked.Results[picks[0]].ID != "VTANR5L17V8280" {
		t.Fatalf("une demande sans date doit rester dans le scrutin relié au sujet : %#v", linked.Parts[1])
	}
	law := answer.Parts[2]
	if law.Kind != "juridique" || len(law.Items) == 0 || !slices.ContainsFunc(answer.Results[law.Items[0]].Sources, func(s answerSource) bool {
		return strings.Contains(s.URL, "legifrance.gouv.fr") && strings.Contains(s.Passage, "article")
	}) {
		t.Fatalf("texte juridique et passage attendus : %#v", law)
	}
	next := get(strings.Replace(query, "15 juillet 2026", "16 juillet 2026", 1))
	if next.State != "partiel" || len(next.Parts[0].Items) == 0 || len(next.Parts[1].Items) != 0 || len(next.Parts[2].Items) == 0 {
		t.Fatalf("la mauvaise date ne doit ni déplacer le vote ni masquer les autres volets : %#v", next)
	}
	previousLaw := get(strings.Replace(query, "Quel est le droit en vigueur ?", "Quel était le droit en vigueur le 15 juillet 2026 ?", 1))
	if len(previousLaw.Parts[2].Items) != 0 || previousLaw.Parts[2].Reason != "date_droit_non_documentee" {
		t.Fatalf("le texte actuel ne doit pas être cité comme droit applicable à une date passée : %#v", previousLaw.Parts[2])
	}
}

func TestPublishedBundleFundingKeepsDateUnitAndAttribution(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("chiffrages liés aux versions de l’édition courante")
	}
	q := "Que propose la fiche retailleau-institutions-assistant-ia-agents et quel est le chiffrage annoncé ?"
	data, empty, err := c.answer(answerArgs{Question: q, Format: "dossier"})
	if err != nil || empty {
		t.Fatalf("dossier budgétaire introuvable : %v %#v", err, data)
	}
	answer := data.(documentaryAnswer)
	if len(answer.Parts) != 2 || len(answer.Parts[1].Items) == 0 {
		t.Fatalf("chiffrage introuvable : %#v", answer)
	}
	want := map[string]string{
		"retailleau-ia-economies-terme": "annuel",
		"retailleau-ia-transformation":  "pluriannuel",
	}
	for _, i := range answer.Parts[1].Items {
		item := answer.Results[i]
		period := want[item.ID]
		if period == "" || item.Author != "Bruno Retailleau" || item.Status != "annonce" ||
			len(item.Facts) != 1 || item.Facts[0].Unit != "€" || !strings.HasPrefix(item.Facts[0].Period, period) ||
			!strings.Contains(item.Facts[0].URLSource, "avecretailleau.fr") {
			t.Fatalf("le montant annoncé est dissocié de ses conditions : %#v", item)
		}
		delete(want, item.ID)
	}
	if len(want) != 0 {
		t.Fatal("Poste absent", want)
	}
	data, _, err = c.answer(answerArgs{Question: "Que propose la fiche asselineau-institutions-suppression-regions et quel est le chiffrage annoncé ?"})
	if err != nil {
		t.Fatal(err)
	}
	answer = data.(documentaryAnswer)
	if len(answer.Parts) != 2 || len(answer.Parts[0].Items) == 0 || answer.Parts[1].State != "partiel" ||
		len(answer.Parts[1].Items) != 0 {
		t.Fatalf("un montant attaché à une version antérieure ne doit pas migrer : %#v", answer.Parts)
	}
	data, _, err = c.answer(answerArgs{Question: "Que propose la fiche retailleau-institutions-assistant-ia-agents et quel est le coût de la suppression des régions ?"})
	if err != nil {
		t.Fatal(err)
	}
	answer = data.(documentaryAnswer)
	if len(answer.Parts) != 2 || len(answer.Parts[0].Items) == 0 || answer.Parts[1].State != "ambigu" || len(answer.Parts[1].Items) != 0 {
		t.Fatalf("un chiffrage indépendant ne doit pas hériter du premier sujet : %#v", answer.Parts)
	}
}
