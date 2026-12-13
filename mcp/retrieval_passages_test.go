package main

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestPassageFileRequiresExactDigestAndBoundedSize(t *testing.T) {
	path := filepath.Join(t.TempDir(), "part.txt")
	digest := fmt.Sprintf("%x", sha256.Sum256([]byte("abcd")))
	for _, content := range []string{"abcd", "abce", "abc", "abcde", ""} {
		if err := os.WriteFile(path, []byte(content), 0600); err != nil {
			t.Fatal(err)
		}
		got, err := passageFile(path, digest, 4)
		if content == "abcd" {
			if err != nil || string(got) != content {
				t.Fatal("lot valide au plafond refusé")
			}
		} else if err == nil || got != nil {
			t.Fatal("lot invalide accepté")
		}
	}
}

func TestLookupByQuantityPreservesUnitAndSubject(t *testing.T) {
	var records []record
	if err := json.Unmarshal([]byte(`[{"id":"ouvrage","title":"Débit de la station","unit":"MWh","claimed":"41.7","observed":"42"},{"id":"autre","title":"Échanges régionaux","unit":"TWh","claimed":"41.7","observed":"41.7"}]`), &records); err != nil {
		t.Fatal(err)
	}
	c := &snapshot{}
	for _, q := range []struct{ text, want string }{
		{"Comment vérifier le chiffre de 41,7 MWh ?", "ouvrage"},
		{"À quoi correspond la valeur 41,7 TWh ?", "autre"},
		{"Comment vérifier le chiffre de 41,8 MWh ?", ""},
		{"Vérifier 41,7 MWh de subventions agricoles", ""},
	} {
		rows := c.answerVerificationParaphrase(records, q.text)
		if q.want == "" && len(rows) != 0 || q.want != "" && (len(rows) != 1 || rows[0].str("id") != q.want) {
			t.Errorf("%s : %v", q.text, rows)
		}
	}
}

func TestInflectedTermMatchesWithoutCountingTheSameRecordTwice(t *testing.T) {
	index := retrievalIndex{postings: map[string][]uint32{"salicorne": {0, 2 | retrievalTitleBit}, "salicornes": {retrievalTitleBit, 1, 2}}}
	want := []uint32{retrievalTitleBit, 1, 2 | retrievalTitleBit}
	for _, term := range []string{"salicorne", "salicornes"} {
		if got := index.termPostings(term); !reflect.DeepEqual(got, want) {
			t.Fatalf("%s : %v", term, got)
		}
	}
}

func TestFichePassageMustBelongToItsVersionAndDocument(t *testing.T) {
	root := fixture(t)
	c, err := (&store{root: root}).load()
	if err != nil {
		t.Fatal(err)
	}
	m := &c.Measures[c.byID["mesure"]]
	m.Revision = 2
	c.history[m.ID] = []edition{{ID: "fiche-v2", Number: 2}}
	pos := 0
	row := publishedPassage{Parent: "mesure-mesure", Nature: "citation-originale", Texte: "Les chenaux restent ouverts sauf en hiver.", Repere: "Section de test", URL: "https://example.org/programme#article", Document: "Document de test", Rattachement: &fichePassageBinding{Source: "source", Version: "fiche-v2", Position: &pos}}
	item := newAnswerItem(row.Parent, m.Title, measureURL(m.ID, m.Revision))
	if _, ok := c.boundPassage(row, &item); !ok || item.Version != "fiche-v2" || item.Passage.Source.ID != "source" || item.Passage.Source.URL != row.URL || item.Author != m.DisplayAuthor {
		t.Fatalf("attribution : %+v", item)
	}
	idx := retrievalIndex{publicIDs: map[string]int{}}
	idx.appendRankItem(retrievalItem{collection: "passages", item: item})
	if !reflect.DeepEqual(idx.passages["source-source"], idx.passages[row.Parent]) || len(idx.passages[row.Parent]) != 1 {
		t.Fatal("passage inaccessible depuis une de ses deux origines")
	}
	parent := retrievalItem{collection: "documents", item: answerItem{ID: "source"}}
	if !opensOnDocument(parent, idx.items[0]) {
		t.Fatal("le premier appel doit restituer le repère du document")
	}
	archived := idx.items[0]
	archived.item.Status = "archive"
	if opensOnDocument(parent, archived) {
		t.Fatal("extrait historique associé à un document courant")
	}
	row.Rattachement.Version = "fiche-v1"
	if _, ok := c.boundPassage(row, &item); ok {
		t.Fatal("ancienne version appliquée à une fiche récente")
	}
	row.Rattachement.Version = "fiche-v2"
	row.URL = "https://example.net/autre#article"
	if _, ok := c.boundPassage(row, &item); ok {
		t.Fatal("document étranger accepté")
	}
	row.URL = "https://example.org/programme#article"
	pos = 1
	if _, ok := c.boundPassage(row, &item); ok {
		t.Fatal("renvoi inexistant accepté")
	}
	pos = 0
	person := c.people[m.Candidate]
	person.WithdrawnOn = "2026-01-03"
	c.people[m.Candidate] = person
	if _, ok := c.boundPassage(row, &item); !ok || item.Status != "archive" {
		t.Fatal("candidature retirée présentée comme active")
	}
}

func TestNewPassagesReachBothTransportsAndKeepTheirEdition(t *testing.T) {
	root := fixture(t)
	dir := filepath.Join(root, "api", "passages")
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	write := func(path, body string) string {
		t.Helper()
		if err := os.WriteFile(path, []byte(body), 0600); err != nil {
			t.Fatal(err)
		}
		return fmt.Sprintf("%x", sha256.Sum256([]byte(body)))
	}
	catalogue := write(filepath.Join(root, publicSearchPath), `[{"id":"dossier-estuaire","type":"dossier","title":"Carnet de terrain","url":"/dossiers/estuaire/"}]`)
	var lines strings.Builder
	for i := 1; i <= 5; i++ {
		fmt.Fprintf(&lines, "{\"parent\":\"dossier-estuaire\",\"nature\":\"texte-editorial\",\"texte\":\"La salicorne dans le secteur %d, sauf en hiver.\",\"repere\":\"Section %d\",\"url\":\"https://polradar.fr/dossiers/estuaire/#s%d\",\"document\":\"Carnet de terrain\"}\n", i, i, i)
	}
	digest := fmt.Sprintf("%x", sha256.Sum256([]byte(lines.String())))
	shard := filepath.Join(dir, digest+".txt")
	write(shard, lines.String())
	manifest := write(filepath.Join(dir, "catalogue.json"), fmt.Sprintf(`{"version":1,"passages":5,"lots":[%q]}`, digest))
	rev := strings.Repeat("a", 40)
	write(filepath.Join(root, "build.json"), fmt.Sprintf(`{"sourceCommit":%q,"sha256":{%q:%q},"passagesSHA256":%q}`, rev, publicSearchPath, catalogue, manifest))
	h := handler(&store{root: root}, openUsage(t.TempDir(), time.Now()))
	query := answerArgs{Mode: "recherche", Format: "court", Question: "salicorne", ExpectedRevision: rev}
	get := func(q answerArgs) documentaryAnswer {
		t.Helper()
		body, _ := json.Marshal(q)
		rest := call(h, http.MethodPost, answerPath, string(body), nil)
		wire := runTool(h, answerTool, q)
		var httpData output
		var rpc struct {
			Result struct {
				StructuredContent output
				IsError           bool
			}
		}
		if rest.Code != 200 || json.Unmarshal(rest.Body.Bytes(), &httpData) != nil || json.Unmarshal(wire.Body.Bytes(), &rpc) != nil || rpc.Result.IsError || !reflect.DeepEqual(httpData, rpc.Result.StructuredContent) {
			t.Fatalf("transports divergents : %s / %s", rest.Body, wire.Body)
		}
		raw, _ := json.Marshal(httpData.Data)
		var answer documentaryAnswer
		if err := json.Unmarshal(raw, &answer); err != nil {
			t.Fatal(err)
		}
		return answer
	}
	first := get(query)
	if len(first.Results) != 3 || first.Coverage.Next == nil || *first.Coverage.Next != 3 {
		t.Fatalf("première page : %+v", first.Coverage)
	}
	query.Offset = *first.Coverage.Next
	second := get(query)
	newQuery := query
	newQuery.Offset, newQuery.Cursor = 0, "debut"
	firstWithCursor := get(newQuery)
	if first.Coverage.NextCursor != "" || len(firstWithCursor.Coverage.NextCursor) != answerCursorLength ||
		!reflect.DeepEqual(firstWithCursor.Results, first.Results) {
		t.Fatal("le curseur modifie la première page ou le format historique")
	}
	newQuery.Cursor = firstWithCursor.Coverage.NextCursor
	secondWithCursor := get(newQuery)
	if secondWithCursor.Coverage.NextCursor != "" || !reflect.DeepEqual(secondWithCursor.Results, second.Results) {
		t.Fatal("le curseur ne retrouve pas la page suivante attendue")
	}
	if len(second.Results) != 2 || second.Coverage.Next != nil {
		t.Fatalf("suite : %+v", second.Coverage)
	}
	seen := map[string]bool{}
	for _, row := range append(first.Results, second.Results...) {
		p := row.Passage
		if p == nil || !strings.Contains(p.Text, "sauf en hiver") || p.Source.Passage == "" || seen[p.Source.URL] {
			t.Fatalf("passage amputé ou répété : %+v", row)
		}
		seen[p.Source.URL] = true
	}
	if rest := call(h, http.MethodPost, answerPath, `{"question":"salicorne","mode":"recherche","offset":3}`, nil); rest.Code != 400 {
		t.Fatal("pagination hors édition acceptée")
	}
	query.ExpectedRevision = strings.Repeat("b", 40)
	body, _ := json.Marshal(query)
	if rest := call(h, http.MethodPost, answerPath, string(body), nil); rest.Code != 409 {
		t.Fatal("pagination entre deux éditions acceptée")
	}
	write(shard, "autres données")
	c, err := (&store{root: root}).load()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := c.buildRetrievalIndex(); err == nil {
		t.Fatal("lot altéré lu comme passage de cette édition")
	}
}
