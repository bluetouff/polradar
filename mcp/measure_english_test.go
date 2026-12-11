package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"reflect"
	"strconv"
	"testing"
	"time"
)

func TestEnglishMeasureWithoutTranslationKeepsTheOriginal(t *testing.T) {
	h := handler(&store{root: fixture(t)}, openUsage(t.TempDir(), time.Now()))
	path := "/api/v1/mesures/mesure"
	original := call(h, http.MethodGet, path, "", nil)
	english := call(h, http.MethodGet, path+"?language=en", "", nil)
	if original.Code != 200 || english.Code != 200 || original.Body.String() != english.Body.String() {
		t.Fatal("an edition without translations changed the original record")
	}
	schema := toolInput[measureArgs]("polradar_measure")
	if !reflect.DeepEqual(schema.Properties["language"].Enum, []any{"", "fr", "en"}) {
		t.Fatal("MCP does not advertise the available languages")
	}
}

func TestPublishedEnglishMeasureReadsMatchEdition(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	edition, err := c.englishEdition()
	if err != nil {
		t.Fatal(err)
	}
	const historicalID = "lepen-reserver-apl-aux-francais"
	const otherID = "philippe-perenniser-pret-taux-zero-accession"
	if len(edition.policies) == 0 || edition.policies[historicalID+"-v2"].ID == "" || edition.policies[otherID+"-v1"].ID == "" {
		t.Skip("edition predates the translated test records")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	read := func(args measureArgs) map[string]any {
		t.Helper()
		query := url.Values{"expectedRevision": {c.commit}}
		if args.Language != "" {
			query.Set("language", args.Language)
		}
		if args.Version != 0 {
			query.Set("version", strconv.Itoa(args.Version))
		}
		response := call(h, http.MethodGet, "/api/v1/mesures/"+args.ID+"?"+query.Encode(), "", nil)
		var direct output
		if response.Code != http.StatusOK || json.Unmarshal(response.Body.Bytes(), &direct) != nil ||
			!reflect.DeepEqual(direct, readEnglishMeasureTool(t, h, args)) {
			t.Fatalf("REST and MCP differ for %+v: %s", args, response.Body)
		}
		return direct.Data.(map[string]any)
	}
	for _, sample := range []struct {
		id      string
		version int
		view    string
	}{
		{historicalID, 0, historicalID + "-v2"},
		{historicalID, 2, historicalID + "-v2"},
		{otherID, 0, otherID + "-v1"},
		{historicalID, 1, historicalID + "-v1"},
	} {
		args := measureArgs{ID: sample.id, ExpectedRevision: c.commit, Version: sample.version, Language: "en"}
		record := read(args)
		translation, exists := record["presentation"]
		want, translated := edition.policies[sample.view]
		if exists != translated {
			t.Fatalf("unexpected translation availability for %s", sample.view)
		}
		if translated {
			fields := map[string]any{
				"/language": "en", "/id": sample.id, "/versionId": sample.view, "/title": want.Title,
				"/summary": want.Summary, "/review": want.Review,
			}
			if want.URL != "" {
				fields["/url"] = want.URL
			}
			if want.DetailURL != "" {
				fields["/detailUrl"] = site + "/en/records/" + sample.id + "/"
			}
			expectComparisonFields(t, translation, fields)
		}
		delete(record, "presentation")
		args.Language = "fr"
		if !reflect.DeepEqual(record, read(args)) {
			t.Fatalf("translation changed the source evidence of %s", sample.view)
		}
	}
	catalogueID := "mesure-" + historicalID
	canonical := read(measureArgs{ID: historicalID, Language: "en", ExpectedRevision: c.commit, Version: 2})
	catalogue := read(measureArgs{ID: catalogueID, Language: "en", ExpectedRevision: c.commit, Version: 2})
	if !reflect.DeepEqual(catalogue, canonical) {
		t.Fatal("reading the catalogue ID should return the same versioned record")
	}
	ids := []string{otherID, "absent-test-english-measure", catalogueID}
	group := readEnglishMeasureTool(t, h, measureArgs{IDs: ids, Language: "en", ExpectedRevision: c.commit})
	entries := group.Data.(map[string]any)["fiches"].([]any)
	for i, entry := range entries {
		row := entry.(map[string]any)
		if row["id"] != ids[i] {
			t.Fatalf("incorrect order in the batch: %v", row)
		}
		if i == 1 {
			if row["etat"] != "sans-resultat" || row["fiche"] != nil {
				t.Fatalf("missing record received data: %v", row)
			}
			continue
		}
		if !reflect.DeepEqual(row["fiche"], read(measureArgs{ID: ids[i], Language: "en", ExpectedRevision: c.commit})) {
			t.Fatalf("batch and individual reads differ for %s", ids[i])
		}
	}
}

func readEnglishMeasureTool(t *testing.T, h http.Handler, args measureArgs) output {
	t.Helper()
	response := runTool(h, "polradar_measure", args)
	var wire struct {
		Result struct {
			IsError bool   `json:"isError"`
			Data    output `json:"structuredContent"`
		}
	}
	if response.Code != http.StatusOK || json.Unmarshal(response.Body.Bytes(), &wire) != nil || wire.Result.IsError || wire.Result.Data.Commit != args.ExpectedRevision {
		t.Fatalf("MCP measure read failed for %+v: %s", args, response.Body)
	}
	return wire.Result.Data
}
