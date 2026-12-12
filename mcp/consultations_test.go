package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestConsultationsRejectMixedRevisions(t *testing.T) {
	root := fixture(t)
	putCollectionFixture(t, root, "contrat-donnees.json", []byte(`{"version":1,"collections":{"corpus":1,"consultations":1}}`))
	data, err := (&store{root: root}).load()
	if err != nil {
		t.Fatal(err)
	}
	query := dataArgs{Collection: "consultations", Query: "OTRE recharge"}
	for _, bad := range []string{"", strings.Repeat("b", 40)} {
		putCollectionFixture(t, root, "consultations.json", []byte(`{"version":1,"sourceCommit":"`+data.commit+`","items":[{"id":"test","sourceCommit":"`+bad+`"}]}`))
		if _, _, err := data.publicData(query); !errors.Is(err, invalidCorpus) {
			t.Fatalf("Révision de fiche incohérente acceptée : %v", err)
		}
	}
	putCollectionFixture(t, root, "consultations.json", []byte(`{"version":1,"sourceCommit":"`+data.commit+`","items":[{"id":"test","sourceCommit":"`+data.commit+`","title":"OTRE","position":{"fr":"Recharge électrique","en":"Charging points"}}]}`))
	for _, q := range []string{"OTRE recharge", "electrique", "charging points"} {
		query.Query = q
		if _, empty, err := data.publicData(query); err != nil || empty {
			t.Fatalf("Recherche %q : %v, vide %v", q, err, empty)
		}
	}
	query.ID = "test"
	if _, _, err := data.publicData(query); !errors.Is(err, errFilter) {
		t.Fatal("mélange de recherche et lecture exacte")
	}
}

func TestPublishedConsultations(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	const collection = "consultations"
	if c.contract.major(collection) == 0 {
		t.Skip("édition antérieure aux consultations")
	}
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	base := restPrefix + "donnees/" + collection
	found, empty, err := c.answer(answerArgs{
		Question:         "consultation-otre-recharge-philippe",
		Mode:             "recherche",
		ExpectedRevision: c.commit,
		Constraints:      &answerConstraints{Type: "consultation", Candidates: []string{"philippe"}},
	})
	if err != nil || empty {
		t.Fatalf("Filtre du catalogue : %v, vide %v", err, empty)
	}
	answers := found.(documentaryAnswer).Results
	if len(answers) != 1 || answers[0].URL != site+"/consultations/#otre-recharge-philippe" {
		t.Fatal("Le filtre du catalogue n’a pas retrouvé le lien permanent")
	}
	var edition struct{ Items []record }
	if err := readData(c.root+"/api/consultations.json", answerCollectionLimit, &edition); err != nil {
		t.Fatal(err)
	}
	if len(edition.Items) <= publicationPageSize {
		t.Fatal("La recette attend une deuxième page")
	}
	var recharge record
	for _, row := range edition.Items {
		if row.str("id") == "otre-recharge-philippe" {
			recharge = row
		}
	}
	if len(recharge.str("evidenceSha256")) != 64 {
		t.Fatal("Empreinte de fiche absente")
	}
	var short struct{ Fr, En string }
	if json.Unmarshal(recharge["short"], &short) != nil || short.Fr == "" || short.En == "" {
		t.Fatal("Résumé bilingue absent")
	}
	for _, q := range []struct {
		path     string
		args     dataArgs
		expected map[string]any
	}{
		{"?offset=0", dataArgs{}, map[string]any{"/total": float64(len(edition.Items)), "/suivant": float64(publicationPageSize)}},
		{"?offset=15", dataArgs{Offset: 15}, map[string]any{"/offset": float64(15)}},
		{"?query=OTRE%20recharge%20philippe", dataArgs{Query: "OTRE recharge philippe"}, map[string]any{
			"/publications/0/id":             "otre-recharge-philippe",
			"/publications/0/change":         "acceleration",
			"/publications/0/stance":         "proposition",
			"/publications/0/short/fr":       short.Fr,
			"/publications/0/short/en":       short.En,
			"/publications/0/evidenceSha256": recharge.str("evidenceSha256"),
		}},
		{"/otre-recharge-philippe?", dataArgs{ID: "otre-recharge-philippe"}, map[string]any{"/publication/comparison/yearsEarlier": float64(3), "/publication/source/page": float64(3), "/publication/source/responseDate": nil, "/publication/comparison/scopeMatch": "unconfirmed", "/rubrique": site + "/consultations/#otre-recharge-philippe"}},
		{"/singa-ame-melenchon?", dataArgs{ID: "singa-ame-melenchon"}, map[string]any{"/publication/source/question": "5.2", "/publication/change": "extension", "/publication/comparison": nil}},
	} {
		q.args.Collection = collection
		q.args.ExpectedRevision = c.commit
		path := strings.TrimSuffix(q.path, "?")
		if strings.Contains(path, "?") {
			path += "&"
		} else {
			path += "?"
		}
		rest := call(h, http.MethodGet, base+path+"expectedRevision="+c.commit, "", nil)
		rpc := runTool(h, "polradar_donnees", q.args)
		var resp output
		var viaTool struct {
			Result struct {
				IsError           bool
				StructuredContent output
			}
		}
		if rest.Code != http.StatusOK || rpc.Code != http.StatusOK || json.Unmarshal(rest.Body.Bytes(), &resp) != nil || json.Unmarshal(rpc.Body.Bytes(), &viaTool) != nil || viaTool.Result.IsError || !reflect.DeepEqual(resp, viaTool.Result.StructuredContent) || resp.Commit != c.commit {
			t.Fatalf("Réponses REST et MCP incohérentes : %s, %d, %d", path, rest.Code, rpc.Code)
		}
		expectComparisonFields(t, resp.Data, q.expected)
	}
	if call(h, http.MethodGet, base+"?expectedRevision="+strings.Repeat("0", 40), "", nil).Code != http.StatusConflict {
		t.Fatal("Mauvaise édition non refusée")
	}
}
