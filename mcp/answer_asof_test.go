package main

import (
	"encoding/json"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"
)

func testHistoryPointer(value string) *string { return &value }

func historyTestSnapshot() *snapshot {
	measureID := "teste-temps-travail"
	tested := candidate{
		ID: "teste", Name: "Camille Teste", StatusSource: "withdrawal",
		WithdrawnOn: "2026-11-28",
	}
	old := measure{
		ID: measureID, Candidate: tested.ID, Theme: "travail", Scope: "campagne",
		Title: "Réduire le temps de travail", Description: "Description de la première version.",
		SourceRefs: []reference{{SourceID: "release-a", Locator: "Page 3", Fragment: "page=3"}},
	}
	current := old
	current.Title = "Modifier le temps de travail"
	current.Description = "Description de la version récente."
	current.SourceRefs = []reference{{SourceID: "release-b", Locator: "Page 5", Fragment: "page=5"}}
	current.Financing = testHistoryPointer("Financement décrit dans le document.")
	current.Revision = 3
	return &snapshot{
		commit: strings.Repeat("a", 40),
		catalog: catalog{
			Meta: struct {
				Updated string `json:"corpusUpdated"`
				Edition string `json:"edition"`
			}{"2026-12-03", "2026-12-03"},
			Candidates: []candidate{tested},
			// The dossier and the historical editions carry their own authors.
			Themes:   []theme{{ID: "travail", Label: "Travail & salaires"}},
			Measures: []measure{current},
		},
		byID:   map[string]int{measureID: 0},
		people: map[string]candidate{tested.ID: tested},
		bySource: map[string]source{
			"release-a":  {ID: "release-a", Title: "Document de test A", URL: "https://example.org/programme-a", Published: testHistoryPointer("2026-11-20"), Checked: "2026-11-22"},
			"release-b":  {ID: "release-b", Title: "Document de test B", URL: "https://example.org/programme-b", Published: testHistoryPointer("2026-11-26"), Checked: "2026-11-27"},
			"withdrawal": {ID: "withdrawal", Title: "Communiqué de test", URL: "https://example.org/retrait", Published: testHistoryPointer("2026-11-28")},
		},
		history: map[string][]edition{measureID: {
			{ID: measureID + "-v1", MeasureID: measureID, Number: 1, Observed: "2026-11-22", Recorded: testHistoryPointer("2026-11-23T23:30:00Z"),
				Kind: "import", Author: tested.Name, Snapshot: old},
			{ID: measureID + "-v2", MeasureID: measureID, Number: 2, Observed: "2026-11-24", Recorded: testHistoryPointer("2026-11-25T18:00:00Z"),
				Kind: "correction", Summary: "Correction éditoriale de test.", Author: tested.Name, Snapshot: old},
			{ID: measureID + "-v3", MeasureID: measureID, Number: 3, Observed: "2026-11-27", Recorded: testHistoryPointer("2026-11-27T09:00:00+01:00"),
				Kind: "programme", Summary: "Nouvelle version de test.", Author: tested.Name, Snapshot: current},
		}},
	}
}

func callHistoryAt(t *testing.T, data *snapshot, question, state string) documentaryAnswer {
	t.Helper()
	got, handled, err := data.answerAsOf(answerArgs{Question: question}, normalize(question))
	if err != nil || !handled || got.State != state || got.Intent != "historique" {
		t.Fatalf("%q : réponse %+v, routage %v, erreur %v", question, got, handled, err)
	}
	return got
}

func TestAnswerHistoryAsOfRetainsDocumentaryDates(t *testing.T) {
	c := historyTestSnapshot()
	got := callHistoryAt(t, c, "Quelle était la version de la fiche teste-temps-travail au 24 novembre 2026, et qu’est-ce qui a changé depuis ?", "documente")
	h := got.HistoryAt
	if h == nil || h.From != "2026-11-24" || h.To != "2026-12-03" || h.TimeZone != "Europe/Paris" ||
		h.DateBasis != "enregistrement-polradar" || h.Matches != 1 || h.Incomplete != 0 || len(h.Entries) != 1 || len(got.Results) != 2 {
		t.Fatalf("Périmètre du résultat : %+v, résultats %+v", h, got.Results)
	}
	entry := h.Entries[0]
	if entry.Before == nil || !strings.HasSuffix(entry.Before.ID, "-v1") || entry.Before.Observed != "2026-11-22" || entry.Before.Recorded != "2026-11-23T23:30:00Z" ||
		entry.After == nil || !strings.HasSuffix(entry.After.ID, "-v3") || entry.StepTotal != 2 ||
		len(entry.Steps) != 2 || entry.Steps[0].Kind != "correction" || entry.Steps[1].Kind != "programme" {
		t.Fatalf("Versions et types de changement : %+v", entry)
	}
	if entry.Withdrawal == nil || entry.Withdrawal.Date != "2026-11-28" ||
		entry.Withdrawal.Source.URL != "https://example.org/retrait" {
		t.Fatalf("Retrait distinct de la mesure : %+v", entry.Withdrawal)
	}
	if index := slices.IndexFunc(entry.Changes, func(d answerHistoryAtChange) bool { return d.Field == "financement" }); index < 0 ||
		entry.Changes[index].Before != nil || entry.Changes[index].After == nil {
		t.Fatalf("Le financement a changé : %+v", entry.Changes)
	}
	for i, want := range []struct{ slug, publication, sourceURL string }{
		{"#version-1", "2026-11-20", "https://example.org/programme-a#page=3"},
		{"#version-3", "2026-11-26", "https://example.org/programme-b#page=5"},
	} {
		item := got.Results[i]
		if !strings.HasSuffix(item.URL, want.slug) || len(item.Sources) != 1 ||
			item.Sources[0].Publication != want.publication || item.Sources[0].URL != want.sourceURL {
			t.Fatalf("Preuve historique : %+v", item)
		}
	}
	link, err := url.Parse(got.Coverage.URL)
	if err != nil || link.Path != "/historique/" || link.Fragment != "comparaison-historique" ||
		link.Query().Get("revision") != c.commit || link.Query().Get("dateAvant") != h.From || link.Query().Get("dateApres") != h.To {
		t.Fatalf("Lien reproductible : %q, %v", got.Coverage.URL, err)
	}
}

func TestAnswerHistoryAsOfPreservesScopeAndUnknowns(t *testing.T) {
	c := historyTestSnapshot()
	for _, tc := range []struct{ question, state, reason string }{
		{"Que proposait Camille Teste sur le travail au 23 novembre 2026 ?", "sans-resultat", "aucune_version_datee"},
		{"Que proposait Camille Teste sur le travail au 24 novembre 2026 ?", "documente", ""},
		{"Quelle était la fiche « Réduire le temps de travail » au 2026-11-24 ?", "documente", ""},
		{"Quelle version de la fiche teste-temps-travail entre le 23 novembre 2026 et le 27 novembre 2026 ?", "partiel", "historique_date_incomplet"},
		{"Quelle version de la fiche teste-temps-travail au 31 février 2026 ?", "ambigu", "dates_historique_a_preciser"},
		{"Quelle version de la fiche teste-temps-travail au 26 novembre ?", "ambigu", "dates_historique_a_preciser"},
		{"Quelle version de la fiche teste-temps-travail au 4 décembre 2026 ?", "hors-perimetre", "date_apres_edition"},
		{"Que proposait Camille Teste sur une question inconnue au 24 novembre 2026 ?", "ambigu", "fiche_historique_a_preciser"},
	} {
		got := callHistoryAt(t, c, tc.question, tc.state)
		if got.Reason != tc.reason || tc.state == "sans-resultat" && len(got.Results) != 0 {
			t.Fatalf("%q : %+v", tc.question, got)
		}
	}
	same := callHistoryAt(t, c, "Compare la fiche teste-temps-travail au 27 novembre 2026 et au 28 novembre 2026.", "documente")
	if len(same.Results) != 1 || same.Coverage.Total == nil || *same.Coverage.Total != 1 ||
		len(same.HistoryAt.Entries) != 1 || len(same.HistoryAt.Entries[0].Changes) != 0 {
		t.Fatalf("État inchangé : %+v", same)
	}
	hist := c.history["teste-temps-travail"]
	hist[2].Recorded = nil
	incomplete := callHistoryAt(t, c, "Quelle version de la fiche teste-temps-travail au 28 novembre 2026 ?", "partiel")
	if incomplete.HistoryAt.Entries[0].Undated != 1 || incomplete.Results[0].Version != hist[1].ID {
		t.Fatalf("Une date d’observation ne vaut pas enregistrement : %+v", incomplete)
	}
}

func TestAnswerHistoryAsOfDoesNotOverrideOtherDateRequests(t *testing.T) {
	c := historyTestSnapshot()
	for _, q := range []string{
		"Quelle était sa position au scrutin du 4 novembre 2026 ?",
		"Quelle proposition de Camille Teste a fait l’objet d’un sondage au 12 novembre 2026 ?",
		"Dans la première version de la fiche « Reconstituer Fret SNCF », quel auteur est indiqué ?",
		"Que dit le programme du 3 novembre 2026 sur les services publics ?",
		"Quels changements de programme entre le 24 novembre 2026 et le 27 novembre 2026 ?",
		"Quelles étaient les règles du droit en vigueur au 24 novembre 2026 ?",
	} {
		if asksPositionAtDate(q, normalize(q)) {
			t.Fatalf("Question incompatible avec la vue à date : %q", q)
		}
		if _, handled, err := c.answerAsOf(answerArgs{Question: q}, normalize(q)); err != nil || handled {
			t.Fatalf("Le routage courant doit rester disponible pour %q : %v", q, err)
		}
	}
}

func TestPublishedAnswerHistoryAsOf(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	const measure = "retailleau-institutions-assistant-ia-agents"
	if len(c.history[measure]) < 2 {
		t.Skip("édition de compatibilité antérieure aux deux versions horodatées")
	}
	q := "Compare la fiche « Fournir un assistant d’IA sécurisé aux agents publics » au 23 novembre 2026 et au 24 novembre 2026."
	response, empty, err := c.answer(answerArgs{Question: q, ExpectedRevision: c.commit})
	if err != nil || empty {
		t.Fatalf("Question historique dans l’édition publiée : réponse vide %v, erreur %v", empty, err)
	}
	got := response.(documentaryAnswer)
	if got.State != "documente" || got.Intent != "historique" || got.HistoryAt == nil ||
		len(got.HistoryAt.Entries) != 1 || !got.HistoryAt.Entries[0].SharedSourceAddress ||
		len(got.Results) != 2 || got.Results[0].Version != measure+"-v1" || got.Results[1].Version != measure+"-v2" ||
		got.Results[1].Author != "Bruno Retailleau" || !strings.Contains(got.Results[1].Summary, "300 000") {
		t.Fatalf("Éditions publiques : %+v", got)
	}
	for _, item := range got.Results {
		if len(item.Sources) == 0 || item.Sources[0].ID != "retailleau-ia-services-publics" || item.Sources[0].Passage == "" {
			t.Fatalf("Passage du programme manquant : %+v", item)
		}
	}
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	for _, check := range []struct{ question, state string }{
		{q, "documente"},
		{"Quelle version de la fiche « Fournir un assistant d’IA sécurisé aux agents publics » au 1er novembre 2026 ?", "sans-resultat"},
	} {
		response := runTool(h, answerTool, map[string]string{"question": check.question, "expectedRevision": c.commit})
		var wire struct {
			Result struct {
				IsError           bool `json:"isError"`
				StructuredContent struct {
					Data documentaryAnswer `json:"donnees"`
				} `json:"structuredContent"`
			} `json:"result"`
		}
		if err := json.Unmarshal(response.Body.Bytes(), &wire); err != nil || response.Code != 200 ||
			wire.Result.IsError || wire.Result.StructuredContent.Data.State != check.state ||
			wire.Result.StructuredContent.Data.HistoryAt == nil {
			t.Fatalf("Résultat MCP non conforme pour %q : %s", check.question, response.Body.String())
		}
	}
}
