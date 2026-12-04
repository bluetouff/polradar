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
