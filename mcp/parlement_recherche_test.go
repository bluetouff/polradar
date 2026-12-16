package main

import (
	"encoding/json"
	"net/url"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
	"unicode/utf8"
)

func TestSenateVoteCoverageBeforeFullSession(t *testing.T) {
	index := &actIndex{Actes: []actRow{
		{Institution: "senat", Nature: "vote", Date: "2026-12-15"},
		{Institution: "senat", Nature: "depot", Date: "2026-12-16"},
		{Institution: "assemblee", Nature: "vote", Date: "2026-12-16"},
	}, SessionsSenat: []string{"2022"}}
	for day, want := range map[string]string{
		"2026-12-15": "couverture-partielle", "2026-12-16": "periode-hors-registre", "2023-04-06": "session-examinee",
	} {
		got := actCoverage(index, dataArgs{Debut: day, Fin: day, Institution: "senat", Nature: "vote"})
		if got != want {
			t.Errorf("%s : %s, attendu %s", day, got, want)
		}
	}
}

func TestPublishedActSearchRESTAndMCP(t *testing.T) {
	data := publishedStore(t)
	root := data.root
	if _, err := os.Stat(filepath.Join(root, "api", "parlement", "recherche.json")); os.IsNotExist(err) {
		t.Skip("édition précédente du registre")
	}
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	get := func(a dataArgs) map[string]any {
		t.Helper()
		a.Collection = "parlement"
		v, _, e := c.publicData(a)
		if e != nil {
			t.Fatal(e)
		}
		return decoded(t, v)
	}
	for _, test := range []struct {
		a dataArgs
		q url.Values
	}{
		{dataArgs{Query: "CETA", Institution: "parlement-europeen", Position: "contre", Candidat: "melenchon"}, url.Values{"query": {"CETA"}, "institution": {"parlement-europeen"}, "position": {"contre"}, "candidat": {"melenchon"}}},
		{dataArgs{Nature: "cosignature", Candidat: "retailleau"}, url.Values{"nature": {"cosignature"}, "candidat": {"retailleau"}}},
		{dataArgs{Debut: "2026-11-04", Fin: "2026-11-04", Institution: "assemblee"}, url.Values{"debut": {"2026-11-04"}, "fin": {"2026-11-04"}, "institution": {"assemblee"}}},
	} {
		want := get(test.a)
		value, _, err := c.resource("donnees/parlement", test.q)
		if err != nil || !reflect.DeepEqual(want, decoded(t, value)) {
			t.Fatalf("désaccord transport : %v", err)
		}
	}
	j := get(dataArgs{Query: "CETA", Institution: "parlement-europeen", Position: "contre", Candidat: "melenchon"})
	pubs := j["publications"].([]any)
	b := pubs[0].(map[string]any)
	if len(pubs) != 1 || b["id"] != "pe8-20170215-ceta" || len(b["mentions"].([]any)) != 3 || b["source"] == "" {
		t.Fatal("CETA", b)
	}
	// A senator's vote and another senator's signature must never be combined.
	test := actRow{Institution: "senat", Nature: "depot", Mentions: [][3]string{{"a", "primo-signataire", "signature"}, {"b", "coauteur", "signature"}}}
	if matchAct(&test, dataArgs{Candidat: "a", Nature: "cosignature"}, nil) || !matchAct(&test, dataArgs{Candidat: "b", Nature: "cosignature"}, nil) {
		t.Fatal("rôle attribué à une autre personne")
	}
	distinct := actRow{Nature: "vote", Mentions: [][3]string{{"a", "contre", "vote"}, {"b", "pour", "vote"}, {"a", "pour", "note"}}}
	if matchAct(&distinct, dataArgs{Candidat: "a", Position: "pour"}, nil) {
		t.Fatal("intention confondue avec un vote")
	}
	for _, d := range []struct{ day, coverage string }{{"2024-03-13", "seance-examinee"}, {"2017-02-15", "scrutin-isole"}, {"2020-06-01", "periode-hors-registre"}} {
		out := get(dataArgs{Debut: d.day, Fin: d.day, Institution: "parlement-europeen", Candidat: "durif"})
		if out["total"] != 0.0 || out["couverture"] != d.coverage {
			t.Fatal(out)
		}
	}
	x, e := c.actIndex()
	if e != nil {
		t.Fatal(e)
	}
	minimum := 8207
	if c.commit == answerLegacyCommit {
		minimum = 8203
	}
	if len(x.Actes) < minimum {
		t.Fatalf("couverture de l’index : %d actes, minimum %d", len(x.Actes), minimum)
	}
	all := get(dataArgs{Recherche: true})
	wantTotal := float64(len(x.Actes))
	if all["total"] != wantTotal || len(all["publications"].([]any)) != publicationPageSize {
		t.Fatalf("borne ou décompte : obtenu %v, attendu %v", all["total"], wantTotal)
	}
	bytes, _ := json.Marshal(all)
	t.Logf("Première page publique : %d octets, %d résultats", len(bytes), len(all["publications"].([]any)))
	size, err := os.Stat(filepath.Join(root, "api", "parlement", "recherche.json"))
	if err != nil || size.Size() > 6<<20 {
		t.Fatal("taille", err)
	}
	t.Logf("Index statique : %d octets, %d actes", size.Size(), len(x.Actes))
	if get(dataArgs{Recherche: true, Offset: 100000})["offset"] != float64(len(x.Actes)) {
		t.Fatal("offset hors borne")
	}
	if get(dataArgs{ID: "VTANR5L17V489"})["publication"].(map[string]any)["totaux"].(map[string]any)["contre"] != 162.0 {
		t.Fatal("scrutin XVIIe historique")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	mcpList := func(params map[string]any) map[string]any {
		t.Helper()
		res := runTool(h, "polradar_donnees", params)
		var response struct {
			Result struct {
				IsError           bool
				StructuredContent output
			}
		}
		if res.Code != 200 || json.Unmarshal(res.Body.Bytes(), &response) != nil ||
			response.Result.IsError || response.Result.StructuredContent.Commit != c.commit {
			t.Fatalf("MCP : %d, %s", res.Code, res.Body.String())
		}
		return decoded(t, response.Result.StructuredContent.Data)
	}
	const translatedTitle = "Full text of the bill to strengthen the resilience of critical infrastructure and improve cybersecurity (first reading)."
	for _, row := range x.Actes {
		if row.TitreEn != translatedTitle {
			continue
		}
		const query = "resilience of critical infrastructure"
		want := get(dataArgs{Query: query, Institution: "assemblee", ExpectedRevision: c.commit})
		value, _, err := c.resource("donnees/parlement", url.Values{"query": {query}, "institution": {"assemblee"}})
		if err != nil || !reflect.DeepEqual(want, decoded(t, value)) ||
			!reflect.DeepEqual(want, mcpList(map[string]any{"collection": "parlement", "query": query, "institution": "assemblee", "expectedRevision": c.commit})) {
			t.Fatalf("désaccord entre REST et MCP sur un intitulé anglais : %v", err)
		}
		found := false
		for _, raw := range want["publications"].([]any) {
			result := raw.(map[string]any)
			if result["id"] == row.ID && result["titreEn"] == row.TitreEn && result["titre"] == row.Titre {
				found = true
				break
			}
		}
		if !found || get(dataArgs{ID: row.ID})["publication"].(map[string]any)["objetEn"] != row.TitreEn {
			t.Fatal("désaccord entre l’index anglais et le relevé de scrutin")
		}
		t.Logf("Intitulé anglais et relevé concordants pour %s", row.ID)
		break
	}

	digital := get(dataArgs{Theme: "numerique"})
	pageTwo := get(dataArgs{Theme: "numerique", Offset: publicationPageSize, ExpectedRevision: c.commit})
	if digital["suivant"] != float64(publicationPageSize) || pageTwo["offset"] != digital["suivant"] ||
		pageTwo["suivant"] != float64(2*publicationPageSize) ||
		digital["publications"].([]any)[0].(map[string]any)["id"] == pageTwo["publications"].([]any)[0].(map[string]any)["id"] {
		t.Fatal("pagination du registre numérique")
	}
	if !reflect.DeepEqual(pageTwo, mcpList(map[string]any{
		"collection": "parlement", "theme": "numerique", "offset": publicationPageSize, "expectedRevision": c.commit,
	})) {
		t.Fatal("pagination différente entre accès direct et MCP")
	}
	if last := get(dataArgs{Theme: "numerique", Offset: maxPageOffset}); last["suivant"] != nil ||
		last["offset"] != last["total"] || len(last["publications"].([]any)) != 0 {
		t.Fatal("dernière page du registre numérique")
	}

	french := "Je cherche le vote sur la résilience des infrastructures critiques et le renforcement de la cybersécurité, examiné à l’Assemblée nationale en première lecture."
	if len(french) <= maxSearchQueryLength || utf8.RuneCountInString(french) > maxSearchQueryLength {
		t.Fatal("la recette doit distinguer longueur encodée et nombre de caractères")
	}
	want := get(dataArgs{Query: french})
	value, _, e := c.resource("donnees/parlement", url.Values{"query": {french}})
	if e != nil || !reflect.DeepEqual(want, decoded(t, value)) ||
		!reflect.DeepEqual(want, mcpList(map[string]any{"collection": "parlement", "query": french})) {
		t.Fatalf("désaccord pour une requête en français : %v", e)
	}
	for _, args := range []dataArgs{{Institution: "x"}, {Debut: "2025-02-30"}, {Debut: "2025-02-02", Fin: "2025-01-01"}, {Position: "absent"}, {Recherche: true, ID: "id"}, {Recherche: true, Candidat: "inconnu"}} {
		args.Collection = "parlement"
		if _, _, e := c.publicData(args); e == nil {
			t.Fatal("filtre invalide", args)
		}
	}
	if _, _, e := c.publicData(dataArgs{Collection: "parlement", Query: strings.Repeat("é", maxSearchQueryLength+1)}); e != errFilter {
		t.Fatalf("borne de requête : %v", e)
	}
}
