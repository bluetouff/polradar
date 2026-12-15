package main

import (
	"encoding/json"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"
)

const docComparisonQuestion = "Compare les documents doc-a et doc-b sur « Seuil de revenu »."

func documentDivergenceFixture() *snapshot {
	refs := []reference{
		passageFixture("doc-a", "Garantie de revenu", "Seuil de revenu", "100", "Revenu individuel net"),
		passageFixture("doc-b", "Garantie de revenu", "Seuil de revenu", "120", "Revenu individuel net"),
	}
	refs[1].Fragment, refs[1].Locator = "page=4", "Seuil indiqué page 4"
	for i := range refs {
		refs[i].Fact.Unit = "euros par mois"
		refs[i].Fact.Period = "2026"
		refs[i].Fact.Condition = "Pour les personnes inscrites"
	}
	fixture := passageSnapshot(passageMeasure("garantie-exemple", refs...))
	fixture.DocumentAuthors = map[string]documentAuthor{}
	for _, id := range []string{"doc-a", "doc-b"} {
		doc := fixture.bySource[id]
		doc.Kind = "campagne"
		doc.Published = new("2026-11-20")
		fixture.bySource[id] = doc
		fixture.DocumentAuthors[id] = documentAuthor{Author: passageCandidate.Name, Locator: "Signature de la première page"}
	}
	return fixture
}

func callDocumentDivergences(t *testing.T, c *snapshot, args answerArgs, want string) documentaryAnswer {
	t.Helper()
	got, handled := c.answerDocumentDivergences(args, normalize(args.Question))
	if !handled || got.Reason != want {
		t.Fatalf("Motif attendu %q : réponse %+v, prise en charge %t", want, got, handled)
	}
	return got
}

func TestAnswerDocumentDivergencesKeepsBothComparableProofs(t *testing.T) {
	c := documentDivergenceFixture()
	got := callDocumentDivergences(t, c, answerArgs{Question: docComparisonQuestion}, "valeurs_documentaires_incompatibles")
	if got.State != "ambigu" || got.Intent != "source" || len(got.Results) != 2 {
		t.Fatalf("État d’incompatibilité documentaire : %+v", got)
	}
	got.bindFactCitations()
	for i, want := range []struct{ value, addr, locator string }{
		{"100", "https://preuves.example/doc-a#page=1", "Passage vérifié"},
		{"120", "https://preuves.example/doc-b#page=4", "Seuil indiqué page 4"},
	} {
		item := got.Results[i]
		if len(item.Facts) != 1 || len(item.Sources) != 1 {
			t.Fatalf("Preuve secondaire ou manquante : %+v", item)
		}
		fact := item.Facts[0]
		if fact.Value != want.value || fact.SourcePassage != want.locator || fact.URLSource != want.addr ||
			fact.SourceStatus != "" || item.Author != passageCandidate.Name || fact.Period != "2026" || fact.Basis != "Revenu individuel net" {
			t.Fatalf("Valeur ou citation différente : %+v", item)
		}
	}
	c.Measures[0].SourceRefs[1].Fact.Value = "100.00"
	concordant := callDocumentDivergences(t, c, answerArgs{Question: docComparisonQuestion}, "valeurs_documentaires_concordantes")
	if concordant.State != "documente" {
		t.Fatalf("Deux formats décimaux équivalents : %+v", concordant)
	}
}

func TestAnswerDocumentDivergencesSeparatesKnownContexts(t *testing.T) {
	for _, tt := range []struct {
		name string
		edit func(*snapshot)
	}{
		{"la période", func(c *snapshot) { c.Measures[0].SourceRefs[1].Fact.Period = "2027" }},
		{"l’unité", func(c *snapshot) { c.Measures[0].SourceRefs[1].Fact.Unit = "euros par an" }},
		{"la base de calcul ou la population", func(c *snapshot) { c.Measures[0].SourceRefs[1].Fact.Basis = "Revenu du foyer" }},
		{"la condition", func(c *snapshot) { c.Measures[0].SourceRefs[1].Fact.Condition = "Pour les personnes exclues" }},
		{"la nature de la source", func(c *snapshot) {
			doc := c.bySource["doc-b"]
			doc.Kind = "institution"
			c.bySource[doc.ID] = doc
		}},
		{"l’auteur attesté du document", func(c *snapshot) {
			c.DocumentAuthors["doc-b"] = documentAuthor{Author: "Collectif exemple", Locator: "Signature du collectif"}
		}},
		{"la date de publication", func(c *snapshot) {
			doc := c.bySource["doc-b"]
			doc.Published = new("2026-11-21")
			c.bySource[doc.ID] = doc
		}},
		{"l’édition de la fiche", func(c *snapshot) {
			first, second := c.Measures[0], c.Measures[0]
			first.SourceRefs, second.SourceRefs = first.SourceRefs[:1], second.SourceRefs[1:]
			second.Scope, second.Edition = "parti", "Programme collectif suivant"
			second.DisplayAuthor = "Collectif exemple"
			second.ID = "garantie-collective"
			c.Measures = []measure{first, second}
		}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			c := documentDivergenceFixture()
			tt.edit(c)
			got := callDocumentDivergences(t, c, answerArgs{Question: docComparisonQuestion}, "contextes_documentaires_distincts")
			if got.State != "partiel" || !strings.Contains(got.Explanation, tt.name) || len(got.Results) != 2 {
				t.Fatalf("Deux périmètres documentaires différents : %+v", got)
			}
		})
	}
}

func TestAnswerDocumentDivergencesRequiresComparableEvidence(t *testing.T) {
	for _, tt := range []struct {
		name, reason string
		edit         func(*snapshot)
	}{
		{"période absente", "comparabilite_documentaire_non_etablie", func(c *snapshot) { c.Measures[0].SourceRefs[1].Fact.Period = "" }},
		{"signature absente", "comparabilite_documentaire_non_etablie", func(c *snapshot) { delete(c.DocumentAuthors, "doc-b") }},
		{"valeur qualitative", "qualification_documentaire_a_verifier", func(c *snapshot) { c.Measures[0].SourceRefs[1].Fact.Value = "au plus 120" }},
		{"même URL source", "origine_documentaire_commune", func(c *snapshot) {
			doc := c.bySource["doc-b"]
			doc.URL = c.bySource["doc-a"].URL
			c.bySource[doc.ID] = doc
		}},
		{"repère absent", "faits_documentaires_non_apparies", func(c *snapshot) { c.Measures[0].SourceRefs[1].Locator = "" }},
	} {
		t.Run(tt.name, func(t *testing.T) {
			c := documentDivergenceFixture()
			tt.edit(c)
			got := callDocumentDivergences(t, c, answerArgs{Question: docComparisonQuestion}, tt.reason)
			if got.State != "partiel" || len(got.Results) != 2 {
				t.Fatalf("Documents retenus avec information manquante : %+v", got)
			}
		})
	}
	c := documentDivergenceFixture()
	for _, tt := range []struct{ question, reason string }{
		{"Compare les documents doc-a et doc-inconnu.", "document_de_comparaison_absent"},
		{"Compare les documents doc-a et doc-b et doc-c.", "documents_de_comparaison_a_preciser"},
		{"Compare les documents doc-a et doc-a.", "documents_de_comparaison_a_preciser"},
		{"Compare les documents doc-a et doc-b sur un objet différent.", "faits_documentaires_non_apparies"},
	} {
		callDocumentDivergences(t, c, answerArgs{Question: tt.question}, tt.reason)
	}
	callDocumentDivergences(t, c, answerArgs{Question: docComparisonQuestion, Constraints: &answerConstraints{Year: "2027"}}, "contraintes_comparaison_documentaire")
	for _, q := range []string{"Compare deux sondages sur le premier tour.", "Quels documents citent un régime de retraite ?", "Compare les versions 1 et 2 de la fiche garantie-exemple."} {
		if _, handled := c.answerDocumentDivergences(answerArgs{Question: q}, normalize(q)); handled {
			t.Fatalf("Autre parcours intercepté : %s", q)
		}
	}
}

func TestPublishedAnswerDocumentDivergences(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	const left, right = "lci-restos-debat-16-novembre", "attal-programme-droit-au-brut"
	if c.bySource[left].ID == "" || c.bySource[right].ID == "" {
		t.Skip("édition de compatibilité antérieure aux deux documents")
	}
	args := answerArgs{Question: "Les documents « " + left + " » et « " + right + " » se contredisent-ils ?", ExpectedRevision: c.commit}
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	body, err := json.Marshal(args)
	if err != nil {
		t.Fatal(err)
	}
	rest := call(h, http.MethodPost, answerPath, string(body), nil)
	mcp := runTool(h, answerTool, args)
	var httpAnswer struct {
		Data documentaryAnswer `json:"donnees"`
	}
	var rpc struct {
		Result struct {
			IsError           bool `json:"isError"`
			StructuredContent struct {
				Data documentaryAnswer `json:"donnees"`
			} `json:"structuredContent"`
		} `json:"result"`
	}
	if err := json.Unmarshal(rest.Body.Bytes(), &httpAnswer); err != nil || rest.Code != http.StatusOK ||
		json.Unmarshal(mcp.Body.Bytes(), &rpc) != nil || rpc.Result.IsError || !reflect.DeepEqual(httpAnswer.Data, rpc.Result.StructuredContent.Data) {
		t.Fatalf("Comparaison HTTP et MCP différente : %s / %s", rest.Body, mcp.Body)
	}
	got := httpAnswer.Data
	if got.Reason != "contextes_documentaires_distincts" || got.State != "partiel" || len(got.Results) != 2 {
		t.Fatalf("Périmètre des deux annonces sur la CSG : %+v", got)
	}
	// The pinned compatibility edition still describes the median-wage example.
	value, label := "270", "maximal"
	if c.commit == answerLegacyCommit {
		value, label = "250", "médian"
	}
	for i, want := range []struct{ id, value, label string }{{left, "270", "maximal"}, {right, value, label}} {
		item := got.Results[i]
		if len(item.Facts) != 1 || len(item.Sources) != 1 || item.Facts[0].Value != want.value ||
			!strings.Contains(item.Facts[0].Label, want.label) || item.Facts[0].SourcePassage == "" ||
			item.Sources[0].ID != want.id || item.Facts[0].URLSource != item.Sources[0].URL {
			t.Fatalf("Fait ou source mal attribué : %+v", item)
		}
	}
	if c.commit != answerLegacyCommit {
		if !strings.Contains(got.Results[0].Facts[0].SourcePassage, "20 h 30") ||
			!strings.Contains(got.Results[1].Facts[0].Condition, "3 000 premiers euros") {
			t.Fatal("Le débat et la tranche de salaire du programme doivent rester distincts")
		}
	}
}
