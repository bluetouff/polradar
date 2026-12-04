package main

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
)

func TestRetrievalPollFactsStayInTheirNoticeAndScenario(t *testing.T) {
	const official = "https://www.commission-des-sondages.fr/files/notices/2026/novembre/12345-exemple.pdf"
	const neighbor = "https://www.commission-des-sondages.fr/medias/fichiers/add/3211"
	const archived = pollProofURL
	hash := strings.Repeat("a", 64)
	notices := pollProofCatalogueFixture(t, hash)
	notices.audits["essai-scenario-c"] = pollNoticeAudit{number: "12346", sha256: hash, url: neighbor}
	notice := pollPassageDocument{"12345", "notice-essai", hash}
	pages := &pollPassageRegistry{
		urls: map[pollPassageDocument]string{notice: official},
		locations: map[pollPassageKey]pollPassageLocation{
			{notice, "sampleSize", "1437", ""}:                  {page: 2},
			{notice, "registeredSample", "1211", ""}:            {page: 3},
			{notice, "fieldworkStart", "2026-11-18", ""}:        {page: 4},
			{notice, "fieldworkEnd", "2026-11-20", ""}:          {page: 5},
			{notice, "usefulSample", "908", "essai-scenario-a"}: {page: 6, scenarioNumber: 2},
			{notice, "usefulSample", "909", "essai-scenario-b"}: {page: 7, scenarioNumber: 4},
		},
	}
	var rows []record
	if err := json.Unmarshal([]byte(`[
		{"id":"essai-scenario-a","surveyId":"essai-vague-a","institute":"Ifop","commissioner":"Chronique du nord",
		 "noticeSource":"notice-essai","round":"premier","noticePage":13,"scenario":"Premier tour · groupe A",
		 "fieldworkStart":"2026-11-18","fieldworkEnd":"2026-11-20","published":"2026-11-24",
		 "sampleSize":1437,"registeredSample":1211,"usefulSample":908,"results":[{"id":"mendes"}]},
		{"id":"essai-scenario-b","surveyId":"essai-vague-a","institute":"Ifop","commissioner":"Chronique du nord",
		 "noticeSource":"notice-essai","round":"premier","noticePage":14,"scenario":"Premier tour · groupe B",
		 "fieldworkStart":"2026-11-18","fieldworkEnd":"2026-11-20","published":"2026-11-24",
		 "sampleSize":1437,"registeredSample":1211,"usefulSample":909,"results":[{"id":"bertrand"}]},
		{"id":"essai-scenario-c","surveyId":"essai-vague-c","institute":"Ifop","commissioner":"Courrier du sud",
		 "noticeSource":"notice-voisine","round":"premier","noticePage":13,"scenario":"Premier tour · groupe C",
		 "fieldworkStart":"2026-11-20","fieldworkEnd":"2026-11-21","published":"2026-11-24",
		 "sampleSize":1721,"registeredSample":1301,"usefulSample":908,"results":[{"id":"mendes"}]}
	]`), &rows); err != nil {
		t.Fatal(err)
	}
	c := &snapshot{
		catalog: catalog{Polls: rows, Candidates: []candidate{{ID: "mendes", Name: "Camille Mendès"}}},
		bySource: map[string]source{
			"notice-essai":   {ID: "notice-essai", Title: "Notice d’essai", URL: archived},
			"notice-voisine": {ID: "notice-voisine", Title: "Notice voisine", URL: neighbor},
		},
		pollNotices: notices, pollPassages: pages,
	}
	find := func(question string) []answerItem {
		t.Helper()
		return retrievalPollTestFind(t, c, question)
	}
	for _, row := range []struct {
		question string
		facts    []string
	}{
		{"Quelle est la taille de l’échantillon dans la notice 12345 ?", []string{"1437 " + official + "#page=2"}},
		{"Dans la notice 12345, combien d’inscrits sur les listes électorales ?", []string{"1211 " + official + "#page=3"}},
		{"Dans la notice 12345, étaient-ils tous inscrits sur les listes électorales ?", []string{"Non " + official}},
		{"Quelles dates de collecte figurent dans la notice n° 12345 ?", []string{"2026-11-18 " + official + "#page=4", "2026-11-20 " + official + "#page=5"}},
		{"Dans la notice 12345, quel est l’échantillon utile de la deuxième hypothèse ?", []string{"908 " + official + "#page=6"}},
		{"Pour essai-scenario-b, quel est l’effectif utile ?", []string{"909 " + official + "#page=7"}},
		{"Dans la notice 12345 quel est l’effectif utile avec Camille Mendès ?", []string{"908 " + official + "#page=6"}},
		{"Dans la notice 12345, quel est l’effectif total et la base utile du scénario 2 ?", []string{"1437 " + official + "#page=2", "908 " + official + "#page=6"}},
		{"Dans la notice 12345, quel est l’effectif utile du scénario présenté à la page 14 ?", []string{"909 " + official + "#page=7"}},
		{"Dans la notice 12345, quel est l’effectif utile attesté à la page 7 ?", []string{"909 " + official + "#page=7"}},
		{"Combien d’inscrits sur la page 3 de la notice 12345 ?", []string{"1211 " + official + "#page=3"}},
		{"Combien d’inscrits sur la page 13 de la notice 12345 ?", nil},
		{"Quelle taille de l’échantillon Ifop du 18 au 20 novembre 2026 ?", []string{"1437 " + official + "#page=2"}},
		{"Combien de personnes ont été interrogées dans la notice 12345 pour le Courrier du sud ?", nil},
		{"Dans la notice 12345, quelle est la base utile de la troisième hypothèse ?", nil},
		{"Quel est l’effectif utile de la notice 12345 ?", nil},
		{"Combien d’inscrits Ifop ont été interrogés le 20 novembre 2026 ?", nil},
		{"Dans la notice 12345, quelle est la taille de l’échantillon le 24 novembre 2026 ?", nil},
		{"Dans la notice 12345, quelle est la taille de l’échantillon en 2025 ?", nil},
		{"Quelle est la taille de l’échantillon YouGov dans la notice 12345 ?", nil},
		{"Pour essai-scenario-c, quel est l’effectif utile ?", nil},
		{"Combien d’inscrits dans les notices 12345 et 12346 ?", nil},
	} {
		t.Run(row.question, func(t *testing.T) {
			got := retrievalPollFactLinks(find(row.question))
			if !slices.Equal(got, row.facts) {
				t.Fatalf("faits et passages = %v, attendus %v", got, row.facts)
			}
		})
	}
	answer := find("Dans la notice 12345, étaient-ils tous inscrits sur les listes électorales ?")
	if len(answer) != 1 || len(answer[0].Facts) != 1 || answer[0].Facts[0].Basis != "1211 inscrits sur 1437 personnes interrogées" ||
		!slices.ContainsFunc(answer[0].Sources, func(s answerSource) bool { return s.URL == official+"#page=2" }) ||
		!slices.ContainsFunc(answer[0].Sources, func(s answerSource) bool { return s.URL == official+"#page=3" }) {
		t.Fatalf("dénominateur ou pages justificatives manquantes : %+v", answer)
	}
	slices.Reverse(c.Polls)
	if got := retrievalPollFactLinks(find("Dans la notice 12345, combien d’inscrits ?")); !slices.Equal(got, []string{"1211 " + official + "#page=3"}) {
		t.Fatalf("l’ordre des scénarios a changé la preuve : %v", got)
	}
	c.Polls[1]["registeredSample"] = json.RawMessage("1212")
	if got := find("Pour essai-scenario-a, combien d’inscrits ?"); len(got) != 0 {
		t.Fatalf("deux effectifs incompatibles dans une même enquête : %v", got)
	}
	c.pollNotices = pollProofCatalogueFixture(t, strings.Repeat("b", 64))
	if got := retrievalPollFactLinks(find("Quelle est la taille de l’échantillon dans la notice 12345 ?")); !slices.Equal(got, []string{"1437 " + archived}) {
		t.Fatalf("l’ancien registre ne doit fournir aucun fragment : %v", got)
	}
	emitted := 0
	c.appendRetrievalPollNotices(func(_ string, item answerItem, _ ...string) {
		emitted++
		if len(item.Facts) != 0 || !slices.ContainsFunc(item.Sources, func(source answerSource) bool {
			return !strings.Contains(source.URL, "#")
		}) {
			t.Errorf("une entrée lexicale expose des faits ou des fragments non sélectionnés : %+v", item)
		}
	})
	if emitted == 0 {
		t.Fatal("les notices restent découvrables dans l’index lexical")
	}
}

func TestPublishedRetrievalPollsUseVerifiedPages(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("notices absentes de l’édition de compatibilité")
	}
	for _, tc := range []struct {
		question string
		facts    []string
	}{
		{"Pour la notice 10338, quel effectif total a été interrogé et combien d’inscrits sont comptés ?", []string{
			"1500 " + ipsosOctobreNotice + "#page=4", "1500 " + ipsosOctobreNotice + "#page=2",
		}},
		{"Combien de personnes sont dans l’effectif utile de la troisième hypothèse de la notice 10368 ?", []string{
			"883 " + clusterNovembreNotice + "#page=2",
		}},
	} {
		if got := retrievalPollFactLinks(retrievalPollTestFind(t, c, tc.question)); !slices.Equal(got, tc.facts) {
			t.Errorf("%s\nfaits et passages = %v, attendus %v", tc.question, got, tc.facts)
		}
	}
	question := "Pour la notice 10338, quel effectif total a été interrogé ? Et combien de personnes sont dans l’effectif utile de la troisième hypothèse de la notice 10368 ?"
	result := newDocumentaryAnswer("source")
	result.describe("sans-resultat", "aucune_correspondance", "")
	c.recoverDocumentaryPieces(&result, question, nil)
	want := []string{"1500 " + ipsosOctobreNotice + "#page=4", "883 " + clusterNovembreNotice + "#page=2"}
	if result.Intent != "recherche" || result.Reason != "pieces_connexes" || !slices.Equal(retrievalPollFactLinks(result.Results), want) {
		t.Fatalf("les volets de sondage ont perdu leur notice ou leur preuve : %+v", result.Results)
	}
}

func retrievalPollTestFind(t *testing.T, c *snapshot, question string) []answerItem {
	t.Helper()
	people, topic := c.answerCandidates(normalize(question))
	items, scoped := c.retrievePollNoticePieces(question, retrievalQuery{question: question, topic: topic, people: people, dates: answerDates(question)})
	if !scoped {
		t.Fatal("cible de sondage non reconnue")
	}
	return items
}

func retrievalPollFactLinks(items []answerItem) []string {
	var facts []string
	for _, item := range items {
		for _, fact := range item.Facts {
			facts = append(facts, fact.Value+" "+answerFactURL(fact, item.Sources))
		}
	}
	return facts
}
