package main

import (
	"encoding/json"
	"net/url"
	"os"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
)

type documentaryQuestion struct {
	Famille      string
	Question     string
	Outil        string
	Arguments    map[string]any
	Attendus     map[string]any
	Champs       []string
	Sources      []string
	Vide         bool
	Erreur       bool
	Identifiants []string
}

// Versions can cite the same score page through a verified PDF URL.
const documentaryPollPage = "/resultats/0/sources/0/url"

func bindDocumentaryPollPage(c *snapshot, q *documentaryQuestion) {
	archived, ok := q.Attendus[documentaryPollPage].(string)
	if !ok || q.Outil != answerTool || q.Attendus["/intention"] != "sondage" {
		return
	}
	for _, row := range c.Polls {
		id, sourceID := row.str("id"), row.str("noticeSource")
		if !slices.Contains(q.Identifiants, id) || !slices.Contains(q.Identifiants, sourceID) {
			continue
		}
		page, err := strconv.Atoi(string(row["noticePage"]))
		if err != nil || page < 1 {
			continue
		}
		fragment := "#page=" + strconv.Itoa(page)
		if archived != c.bySource[sourceID].URL+fragment {
			continue
		}
		document := c.pollPassageDocument(row)
		if document.notice == "" {
			continue
		}
		if canonical := c.pollPassages.urls[document]; canonical != "" {
			q.Attendus[documentaryPollPage] = canonical + fragment
			for i, citation := range q.Sources {
				if citation == archived {
					q.Sources[i] = canonical + fragment
				}
			}
			return
		}
	}
}

func keepLegacyDocumentaryNotice(q *documentaryQuestion) {
	if q.Outil != "polradar_donnees" || q.Arguments["collection"] != "sondages" {
		return
	}
	archived := map[string]string{
		"https://www.commission-des-sondages.fr/files/notices/2026/juillet/10225-pres-iv-1er-tour-verian-lhemicycle-10-juillet.pdf": "https://www.commission-des-sondages.fr/notices/medias/fichiers/add/2230",
		"https://www.commission-des-sondages.fr/files/notices/2026/septembre/10250-pres-iv-ipsos-bva-le-parisien-5-septembre.pdf":   "https://www.commission-des-sondages.fr/notices/medias/fichiers/add/2262",
		"https://www.commission-des-sondages.fr/files/notices/2026/octobre/10333-pres-iv-opinionway-cnews-22-octobre.pdf":           "https://www.commission-des-sondages.fr/notices/medias/fichiers/add/2352",
		"https://www.commission-des-sondages.fr/files/notices/2026/octobre/10323-pres-iv-yougov-le-huffpost-18-octobre.pdf":         "https://www.commission-des-sondages.fr/notices/medias/fichiers/add/2346",
	}
	for _, path := range []string{"/source/url", "/publications/0/notice"} {
		value, _ := q.Attendus[path].(string)
		document, _, _ := strings.Cut(value, "#")
		legacy, found := archived[document]
		if !found {
			continue
		}
		legacy += strings.TrimPrefix(value, document)
		q.Attendus[path] = legacy
		for i, citation := range q.Sources {
			if citation == value {
				q.Sources[i] = legacy
			}
		}
	}
}

func TestDocumentaryPollPageKeepsTheArchivedContract(t *testing.T) {
	const canonical = "https://www.commission-des-sondages.fr/files/notices/2026/novembre/12345-pres-iv-exemple.pdf"
	const sourceID = "notice-essai"
	const scenario = "essai-scenario-a"
	digest := strings.Repeat("a", 64)
	c := &snapshot{
		catalog: catalog{Polls: []record{{
			"id": json.RawMessage(`"essai-scenario-a"`), "noticeSource": json.RawMessage(`"notice-essai"`), "noticePage": json.RawMessage(`12`),
		}}},
		bySource: map[string]source{sourceID: {ID: sourceID, URL: pollProofURL}},
		pollNotices: &pollNoticeCatalogue{audits: map[string]pollNoticeAudit{
			scenario: {number: "12345", sha256: digest, url: pollProofURL},
		}},
		pollPassages: &pollPassageRegistry{urls: map[pollPassageDocument]string{
			{notice: "12345", sourceID: sourceID, sha256: digest}: canonical,
		}},
	}
	check := func(page, source string) {
		t.Helper()
		archived := pollProofURL + "#page=" + page
		q := documentaryQuestion{
			Outil: answerTool, Attendus: map[string]any{"/intention": "sondage", documentaryPollPage: archived},
			Sources: []string{archived}, Identifiants: []string{scenario, sourceID},
		}
		bindDocumentaryPollPage(c, &q)
		if want := source + "#page=" + page; q.Attendus[documentaryPollPage] != want || q.Sources[0] != want {
			t.Fatalf("adresse exacte attendue %s, obtenue %v", want, q.Attendus[documentaryPollPage])
		}
	}
	check("12", canonical)
	check("13", pollProofURL)
	c.pollNotices.audits[scenario] = pollNoticeAudit{number: "12345", sha256: strings.Repeat("b", 64), url: pollProofURL}
	check("12", pollProofURL)
	c.pollNotices.audits[scenario] = pollNoticeAudit{number: "12345", sha256: digest, url: pollProofURL}
	c.pollPassages = nil
	check("12", pollProofURL)
}

func answerAt(value any, path string) (any, bool) {
	for _, s := range strings.Split(strings.TrimPrefix(path, "/"), "/") {
		if obj, ok := value.(map[string]any); ok {
			candidate, present := obj[s]
			if !present {
				return nil, false
			}
			value = candidate
			continue
		}
		arr, ok := value.([]any)
		n, e := strconv.Atoi(s)
		if !ok || e != nil || n < 0 || n >= len(arr) {
			return nil, false
		}
		value = arr[n]
	}
	return value, true
}

// This run invokes the actual MCP protocol handler in memory. The public HTTP
// gateway's concurrency/rate policy is tested separately without public traffic.
func TestPublishedBancDocumentaire(t *testing.T) {
	data := publishedStore(t)
	c, e := data.load()
	if e != nil {
		t.Fatal(e)
	}
	if want := os.Getenv("POLRADAR_TEST_COMMIT"); want != "" && c.commit != want {
		t.Fatalf("Révision inattendue %s", c.commit)
	}
	if c.contract.major("parlement") != dataMajor {
		t.Skip("banc de référence v1.3")
	}
	raw, e := os.ReadFile("testdata/questions-documentaires.json")
	if e != nil {
		t.Fatal(e)
	}
	var suite struct {
		Version   int
		Questions []documentaryQuestion
	}
	if json.Unmarshal(raw, &suite) != nil || suite.Version != 1 || len(suite.Questions) < 150 {
		t.Fatal("banc incomplet")
	}
	h := protocol(data, openUsage(t.TempDir(), time.Now()))
	answerAvailable := c.commit != answerLegacyCommit
	unique := map[string]bool{}
	calls := map[string]bool{}
	families := map[string]int{}
	tools := map[string]bool{}
	passed, exactSources, emptyAnswers, expectedErrors := 0, 0, 0, 0
	durations := make([]time.Duration, 0, len(suite.Questions))
	sizes := make([]int, 0, len(suite.Questions))
	started := time.Now()
	for _, q := range suite.Questions {
		if unique[q.Question] || len(q.Question) < 12 || q.Famille == "" || len(q.Sources) == 0 || len(q.Identifiants) == 0 || (!q.Erreur && len(q.Attendus) == 0) {
			t.Fatal("annotation incomplète", q.Question)
		}
		unique[q.Question] = true
		if c.commit == answerLegacyCommit && slices.Contains(radarNames, q.Outil) {
			continue
		}
		if q.Outil == answerTool && !answerAvailable {
			continue
		}
		if q.Outil == scenarioTool && c.contract.major("scenarios-economiques") == 0 {
			continue
		}
		// The compatibility archive predates the documentary credits for these measures.
		if c.commit == answerLegacyCommit && q.Outil == "polradar_measure" {
			switch q.Arguments["id"] {
			case "lalanne-fiscalite-taxes-carburants":
				q.Attendus["/auteur"] = "Francis Lalanne"
			case "tondelier-sante-ordonnance-verte":
				q.Attendus["/auteur"] = "Marine Tondelier"
			}
		}
		// The pinned edition predates Billetdoux’s timestamped campaign citations.
		if c.commit == answerLegacyCommit && q.Outil == "polradar_comparer" && q.Arguments["question"] == "fiscalite-transmission-patrimoine" {
			const path = "/resultats/0/reponse/positions/0/versionId"
			if q.Attendus[path] == "billetdoux-heritage-bareme-v2" {
				q.Attendus[path] = "billetdoux-heritage-bareme-v1"
			}
		}
		// The pinned edition predates the added recording of Arthaud's SMIC proposal.
		if c.commit == answerLegacyCommit && q.Outil == "polradar_comparer" && q.Arguments["question"] == "travail-salaire-minimum" {
			const path = "/resultats/0/reponse/positions/0/versionId"
			if q.Attendus[path] == "arthaud-travail-smic-v2" {
				q.Attendus[path] = "arthaud-travail-smic-v1"
			}
		}
		if c.contract.major("indicateurs-documentaires") == 0 && q.Outil == "polradar_comparer" && q.Arguments["question"] == "retraites-conditions-depart" {
			const path = "/resultats/0/reponse/positions/0/versionId"
			if q.Attendus[path] == "attal-retraites-1-v2" {
				q.Attendus[path] = "attal-retraites-1-v1"
			}
		}
		// The pinned edition predates Glucksmann's personal proposal on Parcoursup.
		if c.commit == answerLegacyCommit && q.Outil == "polradar_comparer" && q.Arguments["question"] == "education-acces-etudes" {
			const current = "/resultats/1/reponse/positions/2/"
			const previous = "/resultats/1/reponse/positions/1/"
			if q.Attendus[current+"versionId"] == "ps-education-parcoursup-v1" {
				for _, field := range []string{"versionId", "author", "sources/0/url"} {
					q.Attendus[previous+field] = q.Attendus[current+field]
					delete(q.Attendus, current+field)
				}
				q.Champs = slices.DeleteFunc(q.Champs, func(path string) bool { return strings.HasPrefix(path, current) })
			}
		}
		// The pinned archive exported the documentary date in evenement, including for announcements.
		if c.commit == answerLegacyCommit && q.Outil == "polradar_donnees" && q.Arguments["collection"] == "breves" {
			if date, found := q.Attendus["/publication/dateDocumentaire"]; found {
				q.Attendus["/publication/evenement"] = date
				delete(q.Attendus, "/publication/dateDocumentaire")
				delete(q.Attendus, "/publication/typeDateDocumentaire")
			}
		}
		collection, _ := q.Arguments["collection"].(string)
		if (collection == "senat" || collection == "parlement-europeen") && c.contract.major(collection) != dataMajor {
			continue
		}
		if c.commit == answerLegacyCommit {
			keepLegacyDocumentaryNotice(&q)
			// That immutable edition predates the watch register. The tools
			// must still answer explicitly without fetching a newer edition.
			if slices.Contains(watchNames, q.Outil) {
				q.Vide = true
				q.Attendus = map[string]any{"/etat": "lecture-indisponible", "/resultats": []any{}}
			}
		}
		bindDocumentaryPollPage(c, &q)
		args, e := json.Marshal(q.Arguments)
		if e != nil {
			t.Fatal("arguments de référence", q.Question)
		}
		calls[q.Outil+" "+string(args)] = true
		families[q.Famille]++
		tools[q.Outil] = true
		for _, s := range q.Sources {
			u, er := url.Parse(s)
			if er != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.Port() != "" {
				t.Fatal("référence", q.Question)
			}
		}
		for _, want := range q.Attendus {
			if s, ok := want.(string); ok && slices.Contains(q.Sources, s) {
				exactSources++
				break
			}
		}
		if q.Vide {
			emptyAnswers++
		}
		if q.Erreur {
			expectedErrors++
		}
		ok := t.Run(q.Famille+"/"+q.Question, func(t *testing.T) {
			start := time.Now()
			res := runTool(h, q.Outil, q.Arguments)
			durations = append(durations, time.Since(start))
			sizes = append(sizes, res.Body.Len())
			var resp struct {
				Result struct {
					IsError           bool
					StructuredContent output
				}
				Error json.RawMessage
			}
			if res.Code != 200 || json.Unmarshal(res.Body.Bytes(), &resp) != nil {
				t.Fatal("transport", res.Code)
			}
			if resp.Result.IsError || resp.Error != nil {
				if !q.Erreur {
					t.Fatal("erreur d’outil")
				}
				return
			}
			if q.Erreur {
				t.Fatal("entrée invalide acceptée")
			}
			out := resp.Result.StructuredContent
			if out.Commit != c.commit || out.Contract != dataMajor || out.Empty != q.Vide || out.Updated == "" || out.Updated != c.Meta.Updated {
				t.Fatal("enveloppe ou révision")
			}
			for _, path := range q.Champs {
				if _, present := answerAt(out.Data, path); !present {
					t.Error("champ indispensable absent", path)
				}
			}
			for path, want := range q.Attendus {
				got, present := answerAt(out.Data, path)
				if !present || !reflect.DeepEqual(got, want) {
					t.Errorf("%s : obtenu %v, attendu %v", path, got, want)
				}
			}
		})
		if ok {
			passed++
		}
	}
	if len(families) < 14 || len(calls) < 100 {
		t.Errorf("couverture insuffisante de %d familles et %d appels distincts", len(families), len(calls))
	}
	for _, name := range toolNames {
		if c.commit == answerLegacyCommit && slices.Contains(radarNames, name) {
			continue
		}
		if name == answerTool && !answerAvailable || name == scenarioTool && c.contract.major("scenarios-economiques") == 0 {
			continue
		}
		if !tools[name] {
			t.Error("outil sans question de référence", name)
		}
	}
	if len(durations) == 0 {
		t.Fatal("aucune question exécutée")
	}
	total := time.Since(started)
	slices.Sort(durations)
	slices.Sort(sizes)
	p50 := durations[(len(durations)-1)/2]
	p95 := durations[(95*len(durations)+99)/100-1]
	t.Logf("%d/%d questions conformes sur %s, %d appels distincts, %d familles, %d outils", passed, len(durations), c.commit, len(calls), len(families), len(tools))
	t.Logf("%d questions vérifient une adresse de source exacte, %d résultats vides et %d erreurs attendus", exactSources, emptyAnswers, expectedErrors)
	t.Logf("Latence par appel hors réseau : p50 %s, p95 %s. Lot complet : %s", p50.Round(time.Microsecond), p95.Round(time.Microsecond), total.Round(time.Millisecond))
	t.Logf("Taille de la réponse JSON-RPC : p50 %d octets, p95 %d octets", sizes[(len(sizes)-1)/2], sizes[(95*len(sizes)+99)/100-1])
}
