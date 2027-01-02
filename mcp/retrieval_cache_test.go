package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestRetrievalIndexRetiresAfterValidRelease(t *testing.T) {
	first, second := fixture(t), fixture(t)
	secondCorpus := filepath.Join(second, corpusExport)
	valid, err := os.ReadFile(secondCorpus)
	if err != nil {
		t.Fatal(err)
	}
	valid = bytes.ReplaceAll(valid, []byte("https://example.org/programme"), []byte("https://example.org/nouvelle-edition"))
	if err := os.WriteFile(secondCorpus, []byte("{}"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(second, "build.json"), []byte(`{"sourceCommit":"`+strings.Repeat("b", 40)+`"}`), 0600); err != nil {
		t.Fatal(err)
	}
	link := filepath.Join(t.TempDir(), "site")
	if err := os.Symlink(first, link); err != nil {
		t.Fatal(err)
	}
	s := store{root: link}
	old, err := s.load()
	if err != nil {
		t.Fatal(err)
	}
	query := []retrievalQuery{{topic: "étude de cas service public", people: []candidate{old.people["exemple"]}}}
	if _, err := old.retrieval.find(old, nil); err != nil {
		t.Fatal(err)
	}
	acquired := make(chan struct{})
	resume := make(chan struct{}, 1)
	defer close(resume)
	results := make(chan []answerItem, 1)
	// Pause a reader after ranking, while it owns the search lock.
	for i := range old.retrieval.index.items {
		entry := &old.retrieval.index.items[i]
		if entry.item.ID == "mesure" {
			item := entry.item
			entry.expand = func([]candidate, bool) []answerItem {
				close(acquired)
				<-resume
				return []answerItem{item}
			}
			break
		}
	}
	go func() {
		items, err := old.retrieval.find(old, query)
		if err != nil {
			t.Error(err)
		}
		results <- items
	}()
	select {
	case <-acquired:
	case <-time.After(3 * time.Second):
		t.Fatal("le lecteur n’a pas atteint le rendu de la pièce")
	}
	incoming := link + "-next"
	if err := os.Symlink(second, incoming); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(incoming, link); err != nil {
		t.Fatal(err)
	}
	type loaded struct {
		value *snapshot
		err   error
	}
	load := func() <-chan loaded {
		done := make(chan loaded, 1)
		go func() {
			value, err := s.load()
			done <- loaded{value, err}
		}()
		return done
	}
	select {
	case invalid := <-load():
		if invalid.err == nil || invalid.value != nil || s.current != old {
			t.Fatal("un corpus invalide ne doit pas évincer l’édition servie")
		}
	case <-time.After(3 * time.Second):
		t.Fatal("la vérification du corpus invalide ne doit pas attendre le lecteur")
	}
	if err := os.WriteFile(secondCorpus, valid, 0600); err != nil {
		t.Fatal(err)
	}
	validLoad := load()
	awaitRetrieval(t, old.retrieval.stopped, "retrait de l’index")
	select {
	case <-validLoad:
		t.Fatal("la bascule doit attendre le lecteur en cours")
	default:
	}
	if value, empty, err := old.answer(answerArgs{Question: "mesure", Mode: "recherche"}); !errors.Is(err, errRevision) || value != nil || empty {
		t.Fatalf("une recherche suspendue avant accès doit recevoir un conflit, résultat=%v, vide=%t, erreur=%v", value, empty, err)
	}
	resume <- struct{}{}
	next := awaitRetrieval(t, validLoad, "publication après le lecteur")
	if next.err != nil || next.value == nil || next.value == old {
		t.Fatalf("nouvelle édition non installée : %v", next.err)
	}
	old.retrieval.mu.Lock()
	retired := old.retrieval.retired && old.retrieval.index == nil
	old.retrieval.mu.Unlock()
	if after, err := old.retrieval.find(old, query); !retired || !errors.Is(err, errRevision) || len(after) != 0 {
		t.Fatalf("un ancien lecteur doit recevoir un conflit de révision : données=%d, erreur=%v", len(after), err)
	}
	if matches := <-results; len(matches) == 0 || matches[0].Sources[0].URL != "https://example.org/programme#section" {
		t.Fatalf("la recherche en cours doit conserver son édition : %+v", matches)
	}
	if matches, err := next.value.retrieval.find(next.value, query); err != nil || len(matches) == 0 || matches[0].Sources[0].URL != "https://example.org/nouvelle-edition#section" {
		t.Fatalf("la nouvelle édition doit utiliser son propre index : %+v", matches)
	}
}

func awaitRetrieval[T any](t *testing.T, events <-chan T, description string) T {
	t.Helper()
	select {
	case event := <-events:
		return event
	case <-time.After(3 * time.Second):
		t.Fatalf("attente dépassée : %s", description)
		var zero T
		return zero
	}
}

func switchRetrievalRelease(t *testing.T, link, edition string) {
	t.Helper()
	incoming := link + "-next"
	if err := os.Symlink(edition, incoming); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(incoming, link); err != nil {
		t.Fatal(err)
	}
}

func retrievalReleaseFixture(t *testing.T, revision byte, document string) string {
	t.Helper()
	root := fixture(t)
	if err := os.WriteFile(filepath.Join(root, "build.json"), []byte(`{"sourceCommit":"`+strings.Repeat(string(revision), 40)+`"}`), 0600); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, corpusExport)
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, bytes.ReplaceAll(data, []byte("/programme"), []byte("/"+document)), 0600); err != nil {
		t.Fatal(err)
	}
	return root
}

func TestRetrievalRotationCancelsWaitersAndReopensRollback(t *testing.T) {
	initial, next := fixture(t), retrievalReleaseFixture(t, 'b', "nouvelle-edition")
	link := filepath.Join(t.TempDir(), "site")
	switchRetrievalRelease(t, link, initial)
	s := &store{root: link}
	old, err := s.load()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := old.retrieval.find(old, nil); err != nil {
		t.Fatal(err)
	}

	service, stop := context.WithCancel(t.Context())
	defer stop()
	resume := make(chan struct{})
	defer func() {
		select {
		case <-resume:
		default:
			close(resume)
		}
	}()
	readers := make(chan error, 2)
	indexes := make(chan *retrievalIndex, 2)
	for range 2 {
		go func() {
			readers <- old.retrieval.withIndex(service, old, func(index *retrievalIndex) {
				indexes <- index
				<-resume
			})
		}()
	}
	if a, b := awaitRetrieval(t, indexes, "premier lecteur"), awaitRetrieval(t, indexes, "deuxième lecteur"); a == nil || a != b {
		t.Fatal("les deux lecteurs doivent partager le même index")
	}
	queued := make(chan error, 1)
	request, cancel := context.WithCancel(t.Context())
	defer cancel()
	go func() {
		queued <- old.retrieval.withIndex(request, old, func(*retrievalIndex) {
			t.Error("le troisième lecteur ne doit pas dépasser le budget")
		})
	}()
	cancel()
	if err := awaitRetrieval(t, queued, "annulation de la requête en attente"); !errors.Is(err, context.Canceled) {
		t.Fatalf("annulation attendue : %v", err)
	}

	switchRetrievalRelease(t, link, next)
	rotating := make(chan error, 1)
	go func() {
		_, err := s.loadContext(service)
		rotating <- err
	}()
	awaitRetrieval(t, old.retrieval.stopped, "fermeture de l’admission sur l’ancienne édition")
	late := make(chan error, 1)
	go func() {
		late <- old.retrieval.withIndex(t.Context(), old, func(*retrievalIndex) {
			t.Error("callback exécuté pour une édition retirée")
		})
	}()
	if err := awaitRetrieval(t, late, "refus d’un lecteur tardif"); !errors.Is(err, errRevision) {
		t.Fatalf("un conflit doit être renvoyé même si les deux lecteurs occupent encore le budget : %v", err)
	}
	waiting := make(chan error, 1)
	go func() {
		_, err := s.loadContext(service)
		waiting <- err
	}()
	stop()
	if err := awaitRetrieval(t, rotating, "arrêt du service pendant la bascule"); !errors.Is(err, context.Canceled) {
		t.Fatalf("la publication doit cesser d’attendre les lecteurs à l’arrêt : %v", err)
	}
	if err := awaitRetrieval(t, waiting, "sortie d’une acquisition mise en attente"); !errors.Is(err, context.Canceled) {
		t.Fatalf("une acquisition en attente doit suivre l’arrêt : %v", err)
	}
	if s.current != old || !old.retrieval.isRetired() {
		t.Fatal("une rotation interrompue ne doit pas publier la nouvelle édition")
	}
	close(resume)
	for range 2 {
		if err := awaitRetrieval(t, readers, "sortie d’un lecteur arrêté"); !errors.Is(err, context.Canceled) {
			t.Fatalf("une requête arrêtée ne doit pas produire de réponse : %v", err)
		}
	}

	switchRetrievalRelease(t, link, initial)
	restored, err := s.load()
	if err != nil || restored == old || restored.commit != old.commit {
		t.Fatalf("le retour arrière doit reconstruire l’instantané, erreur=%v", err)
	}
	result, empty, err := restored.answer(answerArgs{Question: "mesure", Mode: "recherche"})
	if err != nil || empty || result == nil {
		t.Fatalf("la recherche doit reprendre sur l’édition restaurée, erreur=%v", err)
	}
}

func TestCatalogueRotationWaitsForPublishedDataReaders(t *testing.T) {
	initial, next := fixture(t), retrievalReleaseFixture(t, 'b', "nouvelle-edition")
	link := filepath.Join(t.TempDir(), "site")
	switchRetrievalRelease(t, link, initial)
	s := &store{root: link}
	contents, err := os.ReadFile(filepath.Join(next, corpusExport))
	if err != nil {
		t.Fatal(err)
	}
	marker := filepath.Join(next, "build.json")
	writeDigest := func(digest string) {
		t.Helper()
		raw := fmt.Sprintf(`{"sourceCommit":%q,"sha256":{%q:%q}}`, strings.Repeat("b", 40), corpusExport, digest)
		if err := os.WriteFile(marker, []byte(raw), 0600); err != nil {
			t.Fatal(err)
		}
	}
	func() {
		old, release, err := s.borrow(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		defer release()
		switchRetrievalRelease(t, link, next)
		writeDigest(strings.Repeat("0", 64))
		if _, err := s.load(); !errors.Is(err, invalidCorpus) || s.current != old {
			t.Fatalf("une édition dont l’empreinte manque doit être refusée : %v", err)
		}
		writeDigest(fmt.Sprintf("%x", sha256.Sum256(contents)))
		ctx, cancel := context.WithTimeout(t.Context(), 30*time.Millisecond)
		defer cancel()
		if _, err := s.loadContext(ctx); !errors.Is(err, context.DeadlineExceeded) || s.current != old || old.retrieval.isRetired() {
			t.Fatalf("l’édition en cours de lecture doit rester utilisable : %v", err)
		}
	}()
	restored, err := s.load()
	if err != nil || restored.commit != strings.Repeat("b", 40) {
		t.Fatalf("la nouvelle édition doit s’ouvrir à la fin de la lecture : %v", err)
	}
}

func TestCatalogueRotationCancelsObsoletePreloadAfterReadersDrain(t *testing.T) {
	initial, target := strings.Repeat("a", 40), strings.Repeat("b", 40)
	previous, next := compiledFixture(t, initial), retrievalReleaseFixture(t, 'b', "nouvelle-edition")
	link := filepath.Join(t.TempDir(), "site")
	switchRetrievalRelease(t, link, previous)
	lifetime, stop := context.WithCancel(t.Context())
	defer stop()
	started, cancelled := make(chan struct{}), make(chan struct{})
	s := &store{root: link, preloadContext: lifetime, onLoad: func(ctx context.Context, c *snapshot) {
		_ = c.retrieval.preload(ctx, c, func(*retrievalIndex) {
			close(started)
			<-ctx.Done()
			close(cancelled)
		})
	}}
	_, release, err := s.borrow(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	func() {
		defer release()
		awaitRetrieval(t, started, "préchargement commencé")
		switchRetrievalRelease(t, link, next)
		ctx, cancel := context.WithTimeout(t.Context(), 25*time.Millisecond)
		defer cancel()
		if _, err := s.loadContext(ctx); !errors.Is(err, context.DeadlineExceeded) {
			t.Fatalf("le lecteur actif doit garder l’édition : %v", err)
		}
		select {
		case <-cancelled:
			t.Fatal("le préchargement appartient encore à l’édition active")
		default:
		}
	}()
	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Second)
	defer cancel()
	live, err := s.loadContext(ctx)
	if err != nil || live.commit != target {
		t.Fatalf("le préchargement abandonné ne doit pas retarder la nouvelle édition : %v", err)
	}
	awaitRetrieval(t, cancelled, "préchargement annulé")
}

func TestCatalogueRotationReusesVerifiedBytesAndRefreshesEdition(t *testing.T) {
	previous, next := fixture(t), fixture(t)
	initial, target := strings.Repeat("a", 40), strings.Repeat("b", 40)
	corpus := filepath.Join(next, corpusExport)
	raw, err := os.ReadFile(corpus)
	if err != nil {
		t.Fatal(err)
	}
	put := func(root, path, value string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(root, path), []byte(value), 0600); err != nil {
			t.Fatal(err)
		}
	}
	markCorpusFixture(t, previous, initial, raw)
	markCorpusFixture(t, next, target, raw)
	put(next, "api/notices-sondages.json", fmt.Sprintf(`{"version":%d,"sourceCommit":%q,"notices":[]}`, dataMajor, target))
	put(next, "api/contrat-donnees.json", fmt.Sprintf(`{"version":%d,"collections":{"corpus":%d}}`, dataMajor, dataMajor))
	nextRoot, err := filepath.EvalSymlinks(next)
	if err != nil {
		t.Fatal(err)
	}
	link := filepath.Join(t.TempDir(), "site")
	switchRetrievalRelease(t, link, previous)
	s := &store{root: link}
	old, err := s.load()
	if err != nil || old.pollNotices != nil {
		t.Fatalf("lecture initiale : %v", err)
	}
	switchRetrievalRelease(t, link, next)
	manifest, err := os.ReadFile(filepath.Join(next, corpusPartsManifest))
	if err != nil {
		t.Fatal(err)
	}
	put(next, corpusPartsManifest, strings.Replace(string(manifest), target, initial, 1))
	if _, err := s.load(); !errors.Is(err, invalidCorpus) || s.current != old || old.retrieval.isRetired() {
		t.Fatalf("un manifeste d’une autre révision doit être refusé : %v", err)
	}
	put(next, corpusPartsManifest, string(manifest))
	put(next, corpusExport, strings.Replace(string(raw), "Service public", "Service mutéx", 1))
	if _, err := s.load(); !errors.Is(err, invalidCorpus) || s.current != old || old.retrieval.isRetired() {
		t.Fatalf("la copie corrompue ne doit pas obtenir le catalogue déjà chargé : %v", err)
	}
	put(next, corpusExport, string(raw))
	changed, err := s.load()
	if err != nil {
		t.Fatal(err)
	}
	if changed.commit != target || changed.root != nextRoot || changed.pollNotices == nil || changed.contract == old.contract || !old.retrieval.isRetired() {
		t.Fatal("le changement d’édition doit actualiser les données versionnées et retirer l’ancien index documentaire")
	}
	if &changed.Measures[0] != &old.Measures[0] || &changed.lexical[0] != &old.lexical[0] {
		t.Fatal("la bascule doit conserver le catalogue et l’index lexical vérifiés")
	}
	switchRetrievalRelease(t, link, previous)
	restored, err := s.load()
	if err != nil || restored.commit != initial || restored.pollNotices != nil || &restored.Measures[0] != &old.Measures[0] {
		t.Fatalf("le retour arrière doit rétablir les données de l’édition initiale : %v", err)
	}
}

func TestRetrievalRotationBoundsIndexesAndCursor(t *testing.T) {
	link := filepath.Join(t.TempDir(), "site")
	s := &store{root: link}
	activity := openUsage(t.TempDir(), time.Now())
	h := handler(s, activity)
	var previous *snapshot
	for _, revision := range []byte{'a', 'b', 'c', 'd'} {
		name := "edition-" + string(revision)
		switchRetrievalRelease(t, link, retrievalReleaseFixture(t, revision, name))
		args := answerArgs{Question: "mesure", Mode: "recherche", ExpectedRevision: strings.Repeat(string(revision), 40)}
		body, err := json.Marshal(args)
		if err != nil {
			t.Fatal(err)
		}
		wire := call(h, http.MethodPost, answerPath, string(body), nil)
		if wire.Code != http.StatusOK || !strings.Contains(wire.Body.String(), "https://example.org/"+name+"#section") {
			t.Fatalf("réponse d’une autre édition ou vide : %d %s", wire.Code, wire.Body.String())
		}
		var reply output
		if err := json.Unmarshal(wire.Body.Bytes(), &reply); err != nil || reply.Empty || reply.Commit != args.ExpectedRevision {
			t.Fatalf("enveloppe incohérente avec l’édition des pièces : %v", err)
		}
		if previous != nil {
			if previous.retrieval.index != nil || !previous.retrieval.isRetired() || s.current.retrieval.index == nil {
				t.Fatal("le budget doit conserver seulement l’index de l’édition active")
			}
			args.ExpectedRevision, args.Offset = previous.commit, 1
			body, _ := json.Marshal(args)
			wire := call(h, http.MethodPost, answerPath, string(body), nil)
			if wire.Code != http.StatusConflict || !strings.Contains(wire.Body.String(), "revision_changee") || strings.Contains(wire.Body.String(), "sansResultat") {
				t.Fatalf("ancien curseur REST présenté comme un résultat : %d %s", wire.Code, wire.Body.String())
			}
			mcp := runTool(h, answerTool, args)
			var rpc struct {
				Result struct {
					IsError           bool
					StructuredContent json.RawMessage
					Meta              map[string]toolFailureMetadata `json:"_meta"`
				}
			}
			if mcp.Code != http.StatusOK || json.Unmarshal(mcp.Body.Bytes(), &rpc) != nil || !rpc.Result.IsError || len(rpc.Result.StructuredContent) != 0 {
				t.Fatalf("ancien curseur MCP présenté comme un résultat : %d %s", mcp.Code, mcp.Body.String())
			}
			failure := rpc.Result.Meta["polradar.fr/erreur"]
			if failure.Code != "revision_changee" || failure.Action != "reprendre_recherche" || failure.Revision != reply.Commit {
				t.Fatalf("Indication de reprise incohérente avec l’édition active : %+v", failure)
			}
			args.ExpectedRevision, args.Offset = failure.Revision, 0
			restarted := runTool(h, answerTool, args)
			if restarted.Code != http.StatusOK || strings.Contains(restarted.Body.String(), `"isError":true`) ||
				!strings.Contains(restarted.Body.String(), "https://example.org/"+name+"#section") {
				t.Fatalf("Échec de reprise à la première page : %d %s", restarted.Code, restarted.Body.String())
			}
		}
		previous = s.current
	}

	broken := retrievalReleaseFixture(t, 'e', "edition-incomplete")
	marker := `{"sourceCommit":"` + strings.Repeat("e", 40) + `","sha256":{"api/recherche.json":"` + strings.Repeat("f", 64) + `"}}`
	if err := os.WriteFile(filepath.Join(broken, "build.json"), []byte(marker), 0600); err != nil {
		t.Fatal(err)
	}
	putCollectionFixture(t, broken, "recherche.json", []byte(`{}`))
	switchRetrievalRelease(t, link, broken)
	request := `{"question":"mesure","mode":"recherche"}`
	failure := call(h, http.MethodPost, answerPath, request, nil)
	if failure.Code != http.StatusServiceUnavailable || strings.Contains(failure.Body.String(), "sansResultat") ||
		previous.retrieval.index != nil || s.current.retrieval.index != nil {
		t.Fatalf("un index inutilisable doit signaler une indisponibilité, pas une absence : %d %s", failure.Code, failure.Body.String())
	}
	switchRetrievalRelease(t, link, previous.root)
	resumed := call(h, http.MethodPost, answerPath, request, nil)
	if resumed.Code != http.StatusOK || !strings.Contains(resumed.Body.String(), "https://example.org/edition-d#section") {
		t.Fatalf("le retour arrière ne reprend pas les pièces de son édition : %d %s", resumed.Code, resumed.Body.String())
	}
}
