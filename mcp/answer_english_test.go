package main

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestEnglishAliasesPreserveDocumentaryKeys(t *testing.T) {
	for question, want := range map[string]string{
		`cyber security and backdoors`:                                     `cybersécurité et porte dérobée`,
		`NIS 2 encryption and cybersecurity`:                               `NIS 2 chiffrement et cybersécurité`,
		`encryption-key "encryption" «cybersecurity»`:                      `encryption-key "encryption" «cybersecurity»`,
		`Compare documents source-one and source-two on "public services"`: `compare les documents source-one et source-two sur "public services"`,
		`What changed as of April 1st, 2026?`:                              `qu’est-ce qui a changé au 1 avril 2026?`,
		`What changed as of 1 April 2026?`:                                 `qu’est-ce qui a changé au 1 avril 2026?`,
		`Dates of fieldwork on 2026-04-01`:                                 `Dates de fieldwork sur 2026-04-01`,
	} {
		if got := englishQuestion(question); got != want {
			t.Errorf("%q: %q, want %q", question, got, want)
		}
	}
}

func TestEnglishPresentationForDocumentaryConflict(t *testing.T) {
	for _, reason := range []string{"valeurs_documentaires_incompatibles", "passages_contradictoires"} {
		got := englishPresentation("source", "ambigu", reason)
		if !strings.Contains(got.Guidance, "Check both sources") {
			t.Errorf("the guidance for %s does not point to the source passages: %s", reason, got.Guidance)
		}
	}
}

func TestEnglishAnswerTransportsAndBatch(t *testing.T) {
	h := handler(&store{root: constrainedAnswerFixture(t)}, openUsage(t.TempDir(), time.Now()))
	args := answerArgs{Language: "en", Requests: []answerRequest{
		{ID: "version-citee", Question: "What is in mesure-exemple?", Constraints: &answerConstraints{Version: new(1)}},
		{ID: "sondage", Question: "Quel score dans le sondage Ifop ?", Language: "fr", Constraints: &answerConstraints{Type: "sondage", Year: "2025", Candidates: []string{"exemple"}}},
	}}
	raw, _ := json.Marshal(args)
	response := call(h, http.MethodPost, answerPath, string(raw), nil)
	rpc := runTool(h, answerTool, args)
	var rest output
	var tool struct {
		Result struct {
			IsError bool   `json:"isError"`
			Data    output `json:"structuredContent"`
		}
	}
	if response.Code != 200 || rpc.Code != 200 || json.Unmarshal(response.Body.Bytes(), &rest) != nil ||
		json.Unmarshal(rpc.Body.Bytes(), &tool) != nil || tool.Result.IsError || !reflect.DeepEqual(rest, tool.Result.Data) {
		t.Fatalf("REST and MCP differ: %s / %s", response.Body, rpc.Body)
	}
	for path, want := range map[string]string{
		"/presentation/language": "en", "/presentation/title": "Evidence dossier", "/volets/0/presentation/language": "en",
		"/resultats/0/versionId": "mesure-exemple-v1", "/resultats/0/titre": "Améliorer le service public",
		"/resultats/1/id": "test-sondage-1",
	} {
		if got, _ := answerAt(rest.Data, path); got != want {
			t.Errorf("%s: %v, want %v", path, got, want)
		}
	}
	if _, ok := answerAt(rest.Data, "/volets/1/presentation"); ok {
		t.Fatal("an explicitly French part returned English guidance")
	}
	if code := call(h, http.MethodPost, answerPath, `{"language":"es","question":"Pensions"}`, nil).Code; code != http.StatusBadRequest {
		t.Errorf("unknown language got %d", code)
	}
}

func TestPublishedEnglishDocumentaryQuestions(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct{ en, fr, intent string }{
		{"What is the legal retirement age under current law?", "Quel est l’âge légal de départ à la retraite selon le droit en vigueur ?", "juridique"},
		{"What is the latest OpinionWay poll?", "Quel est le dernier sondage OpinionWay ?", "sondage"},
		{"What does Gabriel Attal propose on pensions?", "Que propose Gabriel Attal sur les retraites ?", "proposition"},
		{"Compare Édouard Philippe and Gabriel Attal on pensions?", "Compare Édouard Philippe et Gabriel Attal sur les retraites ?", "comparaison"},
		{"Compare Gabriel Attal and David Lisnard on payroll CSG.", "Compare Gabriel Attal et David Lisnard sur la CSG des salaires.", "comparaison"},
		{"Compare documents lci-restos-debat-16-novembre and attal-programme-droit-au-brut.", "Compare les documents lci-restos-debat-16-novembre et attal-programme-droit-au-brut.", "source"},
	} {
		t.Run(test.intent, func(t *testing.T) {
			from, empty, err := c.answer(answerArgs{Question: test.fr})
			broad := strings.Contains(test.fr, "sur les retraites") && test.intent == "comparaison"
			if err != nil || (empty && c.commit != answerLegacyCommit && !broad) {
				t.Fatalf("French baseline unavailable: %v", err)
			}
			frEmpty := empty
			value, empty, err := c.answer(answerArgs{Question: test.en, Language: "en"})
			if err != nil || empty != frEmpty {
				t.Fatalf("English availability differs from French: %v", err)
			}
			fr, en := from.(documentaryAnswer), value.(documentaryAnswer)
			if (c.commit != answerLegacyCommit && en.Intent != test.intent) || fr.Intent != en.Intent || fr.State != en.State || en.Presentation == nil || en.Presentation.Language != "en" ||
				!reflect.DeepEqual(fr.Results, en.Results) || !reflect.DeepEqual(fr.Leads, en.Leads) {
				t.Fatalf("mismatched documentary evidence: %s (%s, %d) / %s (%s, %d)", fr.Intent, fr.State, len(fr.Results), en.Intent, en.State, len(en.Results))
			}
			if broad && c.commit != answerLegacyCommit && (!empty || en.State != "ambigu" || len(en.Links) < 2) {
				t.Fatal("an ambiguous comparison must present choices without claiming documentary evidence")
			}
		})
	}
	value, empty, err := c.answer(answerArgs{Question: "Who will win the presidential election?", Language: "en"})
	if err != nil || !empty || !strings.Contains(value.(documentaryAnswer).Presentation.Guidance, "do not support") {
		t.Fatalf("expected the same refusal to predict a winner: %v", err)
	}
	value, empty, err = c.answer(answerArgs{Question: "What is the latest OpinionWay poll?"})
	if err != nil || empty || value.(documentaryAnswer).Presentation == nil {
		t.Fatalf("common English question not recognised: %v", err)
	}
}

func TestPublishedEnglishPensionEvidence(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.contract.major("presentations-en") != dataMajor {
		t.Skip("edition predates English evidence")
	}
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	fr := answerArgsThroughTransports(t, h, answerArgs{Question: "Quel âge de départ à la retraite proposent Marine Le Pen et Gabriel Attal ?", ExpectedRevision: c.commit})
	en := answerArgsThroughTransports(t, h, answerArgs{
		Question: "What retirement age do Marine Le Pen and Gabriel Attal propose?",
		Language: "en", ExpectedRevision: c.commit,
	})
	for _, key := range []string{"etat", "intention", "motif", "couverture", "resultats", "indicateurs"} {
		a, _ := answerAt(fr.Data, "/"+key)
		b, _ := answerAt(en.Data, "/"+key)
		if a == nil || !reflect.DeepEqual(a, b) {
			t.Errorf("evidence differs on %s: %v / %v", key, a, b)
		}
	}
	expectComparisonFields(t, en.Data, map[string]any{
		"/presentation/title":                                  "Retirement age and contribution rules",
		"/presentation/comparison/1/url":                       site + englishRetirementPage + "#revision=" + c.commit,
		"/presentation/indicators/0/numerator":                 float64(5),
		"/presentation/indicators/1/numerator":                 float64(2),
		"/presentation/indicators/1/denominator":               float64(5),
		"/presentation/indicators/1/conditions/1/state":        "M",
		"/presentation/indicators/1/conditions/0/sources/0/id": "attal-index-retraite-duree-cotisation",
		"/presentation/indicators/1/conditions/4/id":           "calendrier",
	})
	items, _ := answerAt(en.Data, "/presentation/items")
	translations, ok := items.([]any)
	if !ok {
		t.Fatal("response has no versioned translations")
	}
	seen := map[string]any{}
	for _, entry := range translations {
		if version, ok := answerAt(entry, "/versionId"); ok {
			review, _ := answerAt(entry, "/review")
			seen[version.(string)] = review
		}
	}
	for _, version := range []string{"lepen-retraites-age-carriere-v2", "attal-retraites-1-v2"} {
		if seen[version] != "editorial" {
			t.Errorf("missing reviewed translation for %s: %v", version, seen)
		}
	}

}

func TestPublishedEnglishNuclearScope(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.contract.major("presentations-en") != dataMajor {
		t.Skip("edition predates English evidence")
	}
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	for _, pair := range [][2]string{
		{"What do candidates propose on nuclear policy?", "Que proposent les candidats sur le nucléaire ?"},
		{"What are the proposals on nuclear power?", "Quelles propositions sur l’électricité nucléaire ?"},
		{"What are the proposals on nuclear deterrence?", "Quelles propositions sur la dissuasion nucléaire ?"},
	} {
		en := answerArgsThroughTransports(t, h, answerArgs{Question: pair[0], Language: "en", ExpectedRevision: c.commit})
		fr := answerThroughTransports(t, h, pair[1], c.commit)
		want, _ := answerAt(fr.Data, "/resultats")
		got, _ := answerAt(en.Data, "/resultats")
		if want == nil || !reflect.DeepEqual(want, got) {
			t.Errorf("nuclear evidence differs for %q", pair[0])
		}
		if strings.Contains(pair[0], "nuclear policy") {
			expectComparisonFields(t, en.Data, map[string]any{
				"/presentation/clarifications/0/label": "Nuclear power",
				"/presentation/clarifications/1/label": "Nuclear deterrence",
			})
		} else if _, ok := answerAt(en.Data, "/presentation/clarifications"); ok {
			t.Errorf("scoped English question requested clarification: %s", pair[0])
		}
	}
	r := answerArgsThroughTransports(t, h, answerArgs{
		Question: "Find bouamrane-nucleaire-geothermie-sortie-fossiles",
		Language: "en", ExpectedRevision: c.commit,
	})
	row, _ := answerAt(r.Data, "/resultats/0")
	checkAuditNuclearWithdrawal(t, row)
	expectComparisonFields(t, r.Data, map[string]any{
		"/presentation/items/0/review": "editorial",
		"/presentation/items/0/title":  "Combine nuclear power and geothermal energy with a fossil-fuel phase-out",
	})
}

func TestEnglishEditionRejectsUnboundTranslation(t *testing.T) {
	presentation := englishPresentation("proposition", "documente", "")
	edition := englishEdition{policies: map[string]englishItemPresentation{
		"policy-v1": {ID: "policy", Version: "policy-v1", Title: "Earlier translation"},
	}}
	edition.attachItems(presentation, []answerItem{
		{ID: "policy", Version: "policy-v2"},
		{ID: "other", Version: "policy-v1"},
	})
	if len(presentation.Items) != 0 {
		t.Fatal("translation was attached to a different record or version")
	}
	edition.attachItems(presentation, []answerItem{
		{ID: "policy", Version: "policy-v1"},
		{ID: "policy", Version: "policy-v1"},
	})
	if len(presentation.Items) != 1 || presentation.Items[0].Title != "Earlier translation" {
		t.Fatalf("valid version did not resolve exactly once: %v", presentation.Items)
	}
}

func TestPublishedEnglishStatutoryPensionAge(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.contract.major("presentations-en") != dataMajor {
		t.Skip("edition predates English evidence")
	}
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	r := answerArgsThroughTransports(t, h, answerArgs{Question: "What is the legal retirement age under current law?", Language: "en", ExpectedRevision: c.commit})
	expectComparisonFields(t, r.Data, map[string]any{
		"/presentation/items/0/id":    "retraite-regime-general-1",
		"/presentation/items/0/title": "Statutory retirement age by year of birth",
		"/presentation/items/0/url":   site + englishRetirementPage + "#current-law",
		"/resultats/0/sources/0/id":   "assurance-retraite-age",
	})
	fr := answerThroughTransports(t, h, "Quel est l’âge légal de départ à la retraite selon le droit en vigueur ?", c.commit)
	got, _ := answerAt(r.Data, "/resultats")
	want, _ := answerAt(fr.Data, "/resultats")
	if !reflect.DeepEqual(got, want) {
		t.Fatal("English law presentation changed the canonical results")
	}
}

func TestEnglishNaturalPolicyPhrases(t *testing.T) {
	for input, want := range map[string]string{
		"Pension reform":                     "réforme des retraites",
		"PENSION   REFORM":                   "réforme des retraites",
		"French pension reforms":             "réforme des retraites",
		"retirement reforms in France":       "réforme des retraites",
		"reforms to France’s pension system": "réforme des retraites",
		"cost of living":                     "pouvoir d’achat",
		"dock dues on imports":               "octroi de mer sur importations",
		"public land":                        "terrains publics",
		"EU standards":                       "normes européennes",
		"European rules":                     "normes européennes",
		"outermost regions":                  "régions ultrapériphériques",
		"minimum wage":                       "SMIC",
		"inheritance tax":                    "droits de succession",
		"health care reform":                 "réforme de la santé",
		"antisocial behaviour":               "incivilités",
		"anti social behavior":               "incivilités",
		"loss of citizenship":                "déchéance de nationalité",
		"revocation of French nationality":   "déchéance de nationalité",
	} {
		if got := englishQuestion(input); got != want || !isEnglishQuestion(input) {
			t.Errorf("%q mapped to %q, want %q and recognised as English", input, got, want)
		}
	}
	for _, query := range []string{
		"réforme des retraites", "Retrouve « pension reform »", "Contexte https://example.org/pension-reform",
		"Retrouve « loss of citizenship »", "antisocial behaviours", "Retrouve « dock dues on imports »", "« public land »",
	} {
		if isEnglishQuestion(query) || englishQuestion(query) != query {
			t.Errorf("changed an original or literal term: %q", query)
		}
	}
}

func TestEnglishCatalogueTranslationFollowsThePublicIdentifier(t *testing.T) {
	const id = "policy"
	const version = "policy-v2"
	presentation := englishPresentation("recherche", "documente", "")
	edition := englishEdition{policies: map[string]englishItemPresentation{
		version: {ID: id, Version: version, Title: "Reviewed title", Review: "editorial"},
	}}
	base := answerItem{ID: id, Version: version, URL: measureURL(id, 2)}
	catalogue := base
	catalogue.ID = "mesure-" + id
	unrelated := catalogue
	unrelated.URL = measureURL("other", 2)
	edition.attachItems(presentation, []answerItem{unrelated})
	if len(presentation.Items) != 0 {
		t.Fatal("a record with another fiche link received the translation")
	}
	edition.attachItems(presentation, []answerItem{base, catalogue, catalogue})
	if len(presentation.Items) != 2 || presentation.Items[0].ID != id ||
		presentation.Items[1].ID != catalogue.ID || presentation.Items[1].Version != version ||
		edition.policies[version].ID != id {
		t.Fatalf("bound records did not keep their respective IDs: %+v", presentation.Items)
	}
	presentation.retainItems([]answerItem{catalogue})
	if len(presentation.Items) != 1 || presentation.Items[0].ID != catalogue.ID {
		t.Fatalf("the catalogue record lost its translation: %+v", presentation.Items)
	}
}

func TestPublishedEnglishPensionReformQueries(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.contract.major("presentations-en") != dataMajor {
		t.Skip("edition predates English evidence")
	}
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	for _, mode := range []string{"", "recherche"} {
		t.Run("mode="+mode, func(t *testing.T) {
			baseline := answerArgsThroughTransports(t, h, answerArgs{Question: "réforme des retraites", Mode: mode, ExpectedRevision: c.commit})
			want, _ := answerAt(baseline.Data, "/resultats")
			if len(want.([]any)) == 0 {
				t.Fatal("the French documentary baseline has no results")
			}
			for _, q := range []string{"pension reform", "retirement reforms in France", "France’s pension reform"} {
				answer := answerArgsThroughTransports(t, h, answerArgs{Question: q, Mode: mode, ExpectedRevision: c.commit})
				got, _ := answerAt(answer.Data, "/resultats")
				if !reflect.DeepEqual(got, want) {
					t.Errorf("different canonical results for %q", q)
				}
				expectComparisonFields(t, answer.Data, map[string]any{"/presentation/language": "en"})
			}
		})
	}
	search := answerArgsThroughTransports(t, h, answerArgs{Question: "pension reform", Language: "en", Mode: "recherche", ExpectedRevision: c.commit})
	evidence, _ := answerAt(search.Data, "/resultats")
	presented, _ := answerAt(search.Data, "/presentation/items")
	bound := false
	for _, item := range evidence.([]any) {
		id, _ := answerAt(item, "/id")
		version, _ := answerAt(item, "/versionId")
		if !strings.HasPrefix(id.(string), "mesure-") {
			continue
		}
		for _, translation := range presented.([]any) {
			key, _ := answerAt(translation, "/id")
			revision, _ := answerAt(translation, "/versionId")
			if id == key && version == revision {
				bound = true
			}
		}
	}
	if !bound {
		t.Fatal("none of the indexed policy results received its versioned translation")
	}
}

func TestPublishedEnglishPolicyQuestionDiscovery(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	edition, err := c.englishEdition()
	if err != nil {
		t.Fatal(err)
	}
	if len(edition.questions) == 0 {
		t.Skip("edition predates the English question directory")
	}
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	const id = "logement-regulation-loyers"
	const title = "Should rents be capped, and under what conditions?"
	fr := answerArgsThroughTransports(t, h, answerArgs{Question: "question-" + id, Mode: "recherche", ExpectedRevision: c.commit})
	en := answerArgsThroughTransports(t, h, answerArgs{Question: title, Mode: "recherche", Language: "en", ExpectedRevision: c.commit})
	original, _ := answerAt(fr.Data, "/resultats")
	localized, _ := answerAt(en.Data, "/resultats")
	if original == nil || !reflect.DeepEqual(original, localized) {
		t.Fatal("the translated question did not resolve to the original documentary record")
	}
	expectComparisonFields(t, en.Data, map[string]any{
		"/presentation/items/0/title": title,
		"/presentation/items/0/url":   site + "/en/questions/" + id + "/",
		"/resultats/0/url":            site + "/questions/" + id + "/",
	})
	compare := answerArgsThroughTransports(t, h, answerArgs{
		Question: "What retirement age do Marine Le Pen and Gabriel Attal propose?",
		Language: "en", ExpectedRevision: c.commit,
	})
	expectComparisonFields(t, compare.Data, map[string]any{
		"/presentation/dossier/url": site + "/en/questions/retraites-conditions-depart/",
	})
}

func TestEnglishStoryPublication(t *testing.T) {
	var briefs []englishStory
	c := &snapshot{root: fixture(t), commit: strings.Repeat("a", 40)}
	read := func(entries ...englishStory) (englishEdition, error) {
		t.Helper()
		rows, err := json.Marshal(entries)
		if err != nil {
			t.Fatal(err)
		}
		news, err := json.Marshal(briefs)
		if err != nil {
			t.Fatal(err)
		}
		payload := []byte(fmt.Sprintf(`{"version":1,"language":"en","sourceCommit":%q,"explainers":%s,"briefs":%s,
    "policies":[{"id":"policy","versionId":"policy-v1","title":"Title","summary":"Summary","review":"editorial"}],
    "retirement":[{"id":"age","versionId":"age-v1","url":"/en/","conditions":[{}],"method":{"url":"/en/method/#pension-criteria"}}]}`, c.commit, rows, news))
		writeCorpusFixtureFile(t, c.root, englishEditionPath, payload)
		c.englishDigest = fmt.Sprintf("%x", sha256.Sum256(payload))
		return c.readEnglishEdition()
	}
	e := englishStory{ID: "test", Title: "Test", Description: "Explainer", URL: "/en/explainers/test/", OriginalURL: "/dossiers/test/", OriginalVersion: strings.Repeat("a", 64)}
	if edition, err := read(e); err != nil || edition.stories[e.publicID()] != e {
		t.Fatal("valid explainer missing", err)
	}
	if _, err := read(e, e); err != invalidCorpus {
		t.Fatal("duplicate explainer accepted")
	}
	for _, change := range []func(*englishStory){
		func(x *englishStory) { x.URL = "https://example.org/en/explainers/test/" },
		func(x *englishStory) { x.OriginalURL = "/dossiers/other/" },
		func(x *englishStory) { x.OriginalVersion = strings.Repeat("g", 64) },
		func(x *englishStory) { x.OriginalVersion = "" },
		func(x *englishStory) { x.Description = " " },
		func(x *englishStory) { x.SearchTerms = strings.Repeat("x", (32<<10)+1) },
		func(x *englishStory) { x.ID = ".."; x.URL = "/en/explainers/../"; x.OriginalURL = "/dossiers/../" },
	} {
		bad := e
		change(&bad)
		if _, err := read(bad); err != invalidCorpus {
			t.Errorf("accepted invalid explainer: %+v", bad)
		}
	}
	// Two different publications can share a slug.
	news := englishStory{ID: e.ID, Title: "Canal works", Description: "Repair schedule", URL: "/en/briefs/test/", OriginalURL: "/breves/test/", Coverage: "full"}
	partial := news
	partial.Coverage = "summary"
	briefs = []englishStory{partial}
	if ed, err := read(e); err != nil || len(ed.stories) != 1 || ed.stories[e.publicID()] != e {
		t.Fatal("partial brief indexed", err)
	}
	briefs = []englishStory{news}
	ed, err := read(e)
	if err != nil || len(ed.stories) != 2 || ed.stories[news.publicID()] != news || ed.stories[e.publicID()] != e {
		t.Fatal("translation collision", err)
	}
	briefs = append(briefs, news)
	if _, err := read(e); err != invalidCorpus {
		t.Fatal("duplicate brief accepted")
	}
	for _, change := range []func(*englishStory){
		func(x *englishStory) { x.URL = "/en/explainers/test/" },
		func(x *englishStory) { x.OriginalURL = "/breves/other/" },
		func(x *englishStory) { x.Coverage = "unknown" },
		func(x *englishStory) { x.Title = " " },
	} {
		bad := news
		change(&bad)
		briefs = []englishStory{bad}
		if _, err := read(e); err != invalidCorpus {
			t.Errorf("accepted invalid brief: %+v", bad)
		}
	}

}

func TestEnglishExplainerRequiresCanonicalIdentity(t *testing.T) {
	e := englishStory{ID: "test", Title: "Test", Description: "Explainer", URL: "/en/explainers/test/", OriginalURL: "/dossiers/test/"}
	edition := englishEdition{stories: map[string]englishStory{e.publicID(): e}}
	p := englishPresentation("recherche", "documente", "")
	url := site + e.OriginalURL
	edition.attachItems(p, []answerItem{
		{ID: "dossier-test", Status: "dossier", URL: site + "/dossiers/other/"},
		{ID: "dossier-test", Status: "dossier", Version: "v1", URL: url},
		{ID: "dossier-test", Status: "source", URL: url},
		{ID: "source-test", Status: "dossier", URL: url},
	})
	if len(p.Items) != 0 {
		t.Fatal("wrong record was translated")
	}
	item := answerItem{ID: "dossier-test", Status: "dossier", URL: url}
	edition.attachItems(p, []answerItem{item, item})
	if len(p.Items) != 1 || p.Items[0].URL != site+e.URL || p.Items[0].Summary != e.Description {
		t.Fatal(p.Items)
	}
}

func TestPublishedEnglishStoryLinksPreserveEvidence(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	edition, err := c.englishEdition()
	if err != nil {
		t.Fatal(err)
	}
	if len(edition.stories) == 0 {
		t.Skip("edition predates the English editorial directory")
	}
	for id, copy := range edition.stories {
		args := answerArgs{Question: id, Mode: "recherche", Language: "fr", ExpectedRevision: c.commit}
		original, empty, err := c.answer(args)
		if err != nil || empty {
			t.Fatalf("missing original for %s: %v", id, err)
		}
		args.Language = "en"
		translated, empty, err := c.answer(args)
		if err != nil || empty {
			t.Fatalf("missing English record for %s: %v", id, err)
		}
		fr, en := original.(documentaryAnswer), translated.(documentaryAnswer)
		if !reflect.DeepEqual(fr.Results, en.Results) || len(en.Results) == 0 || en.Results[0].URL != site+copy.OriginalURL {
			t.Fatalf("original evidence changed for %s", id)
		}
		if en.Presentation == nil || len(en.Presentation.Items) != 1 {
			t.Fatalf("expected one translation for %s", id)
		}
		item := en.Presentation.Items[0]
		if item.ID != en.Results[0].ID || !copy.matches(en.Results[0]) || item.URL != site+copy.URL || item.Title != copy.Title || item.Summary != copy.Description || item.Review != "editorial" {
			t.Fatalf("wrong translation for %s", id)
		}
	}
}

func TestEnglishDossierCopyRequiresCanonicalIdentity(t *testing.T) {
	const id = "test-question"
	dossier := englishQuestionPresentation{
		ID: id, Title: "Test question", URL: site + "/en/questions/" + id + "/",
		OriginalURL: site + "/questions/" + id + "/", Review: "editorial",
	}
	edition := englishEdition{questions: map[string]englishQuestionPresentation{id: dossier}}
	presentation := englishPresentation("recherche", "documente", "")
	edition.attachItems(presentation, []answerItem{
		{ID: "question:" + id, URL: site + "/questions/other/"},
		{ID: "source-" + id, URL: dossier.OriginalURL},
		{ID: "question:" + id, Version: "test-v1", URL: dossier.OriginalURL},
	})
	if len(presentation.Items) != 0 {
		t.Fatal("the question was presented for a different record or version")
	}
	edition.attachItems(presentation, []answerItem{{ID: "question:" + id, URL: dossier.OriginalURL}})
	if len(presentation.Items) != 1 || presentation.Items[0].URL != dossier.URL {
		t.Fatal("the exact original question was not presented")
	}
}

func TestPublishedEnglishSimulatorDiscovery(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.englishDigest == "" {
		t.Skip("edition predates English presentations")
	}
	publication, err := openJSONInput(filepath.Join(c.root, englishEditionPath), englishEditionLimit)
	if err != nil {
		t.Fatal(err)
	}
	defer publication.Close()
	var edition struct {
		Simulators []struct{ ID, OriginalURL string }
	}
	if err := json.NewDecoder(publication).Decode(&edition); err != nil {
		t.Fatal(err)
	}
	if len(edition.Simulators) < 2 {
		t.Skip("edition predates the English simulator directory")
	}
	originalURLs := make(map[string]string, len(edition.Simulators))
	for _, tool := range edition.Simulators {
		originalURLs[tool.ID] = site + tool.OriginalURL
	}
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	for _, test := range []struct{ question, id string }{
		{"rent increase", "outil-economie-simulateurs-loyers"},
		{"electricity taxes", "outil-economie-simulateurs-electricite"},
		{"childcare cost", "outil-economie-simulateurs-creche"},
		{"tax bracket freeze", "outil-economie-scenarios-impot-revenu"},
		{"csg cuts", "outil-economie-scenarios-csg"},
	} {
		t.Run(test.question, func(t *testing.T) {
			answer := answerArgsThroughTransports(t, h, answerArgs{
				Question: test.question, Language: "en", Mode: "recherche", ExpectedRevision: c.commit,
			})
			if answer.Empty {
				t.Fatal("expected the indexed calculator")
			}
			results, _ := answerAt(answer.Data, "/resultats")
			for _, row := range results.([]any) {
				id, _ := answerAt(row, "/id")
				if id == test.id {
					expectComparisonFields(t, row, map[string]any{
						"/statut": "simulateur",
						"/url":    originalURLs[test.id],
					})
					return
				}
			}
			t.Errorf("the results did not include %s", test.id)
		})
	}
}
