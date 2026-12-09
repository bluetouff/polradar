package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"reflect"
	"strings"
	"syscall"
	"testing"
	"time"
)

func TestAnswerCursorAcrossProcesses(t *testing.T) {
	const service = "cccccccccccccccccccccccccccccccccccccccc"
	args := flag.Args()
	if len(args) == 3 && args[0] == "recette-processus-mcp" {
		runCursorTestWorker(t, args[1], args[2], service)
		return
	}

	dir, err := os.MkdirTemp("", "pr-mcp-")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(dir)
	state := privateCursorState(t)
	link := filepath.Join(dir, "site")
	firstRoot := cursorTestFixture(t, 'a', "edition-initiale")
	switchRetrievalRelease(t, link, firstRoot)
	socket := filepath.Join(dir, "m.sock")
	listener, err := net.ListenUnix("unix", &net.UnixAddr{Name: socket, Net: "unix"})
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	file, err := listener.File()
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()

	transport := &http.Transport{
		DisableKeepAlives: true,
		DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
			return (&net.Dialer{}).DialContext(ctx, "unix", socket)
		},
	}
	defer transport.CloseIdleConnections()
	client := &http.Client{Transport: transport, Timeout: 5 * time.Second}
	query := answerArgs{Question: "salicorne", Mode: "recherche", Format: "court", Cursor: "debut"}
	start := func(stateDir string) func() {
		t.Helper()
		return startCursorTestWorker(t, file, link, stateDir)
	}
	call := func(query answerArgs) cursorTestResult {
		t.Helper()
		return callCursorTestWorker(t, client, query)
	}
	stop := start(state)
	first := call(query)
	if first.IsError || first.Data.Commit != strings.Repeat("a", 40) || first.Data.Service != service ||
		first.Data.Answer.Coverage.NextCursor == "" || first.Data.Answer.Coverage.Next == nil {
		t.Fatalf("première page sans révisions ou sans curseur : erreur=%t, corpus=%q, service=%q, résultats=%d",
			first.IsError, first.Data.Commit, first.Data.Service, len(first.Data.Answer.Results))
	}
	query.ExpectedRevision = first.Data.Commit
	paged := query
	paged.Cursor = first.Data.Answer.Coverage.NextCursor
	legacy := query
	legacy.Cursor, legacy.Offset = "", *first.Data.Answer.Coverage.Next
	before := call(legacy)
	if before.IsError || len(before.Data.Answer.Results) == 0 {
		t.Fatal("la pagination historique ne donne pas de page de référence")
	}
	stop()

	stop = start(state)
	after := call(paged)
	if after.IsError || !reflect.DeepEqual(before.Data, after.Data) {
		t.Fatal("la page suivante a changé après le redémarrage à révisions fixes")
	}

	next := cursorTestFixture(t, 'b', "edition-apres-rotation")
	switchRetrievalRelease(t, link, next)
	rotated := call(paged)
	failure := rotated.Meta["polradar.fr/erreur"]
	if !rotated.IsError || rotated.Data.Commit != "" || failure.Code != "revision_changee" ||
		failure.Revision != strings.Repeat("b", 40) {
		t.Fatal("la bascule n’a pas signalé la révision active séparément des résultats")
	}
	paged.ExpectedRevision = failure.Revision
	invalid := call(paged)
	if !invalid.IsError || invalid.Meta["polradar.fr/erreur"].Code != "curseur_invalide" {
		t.Fatal("le curseur de la première édition est resté utilisable dans une autre")
	}
	paged.Cursor = "debut"
	fresh := call(paged)
	raw, err := json.Marshal(fresh.Data.Answer)
	if err != nil || fresh.IsError || fresh.Data.Commit != failure.Revision ||
		!bytes.Contains(raw, []byte("/dossiers/edition-apres-rotation/")) ||
		bytes.Contains(raw, []byte("/dossiers/edition-initiale/")) {
		t.Fatal("la reprise n’a pas retrouvé les seules preuves de la nouvelle édition")
	}
	switchRetrievalRelease(t, link, firstRoot)
	paged = query
	paged.Cursor = first.Data.Answer.Coverage.NextCursor
	restored := call(paged)
	if restored.IsError || !reflect.DeepEqual(before.Data, restored.Data) {
		t.Fatal("le retour arrière n’a pas rétabli la lecture de la première édition")
	}
	stop()

	ephemeral := privateCursorState(t)
	if err := os.Chmod(ephemeral, 0750); err != nil {
		t.Fatal(err)
	}
	stop = start(ephemeral)
	paged.Cursor = call(query).Data.Answer.Coverage.NextCursor
	if paged.Cursor == "" || call(paged).IsError {
		t.Fatal("le curseur éphémère doit rester utilisable pendant le même processus")
	}
	stop()
	stop = start(ephemeral)
	expired := call(paged)
	if !expired.IsError || expired.Meta["polradar.fr/erreur"].Code != "curseur_invalide" {
		t.Fatal("le processus suivant a accepté un curseur dont la clé n’a pas été persistée")
	}
	stop()
}

func cursorTestFixture(t *testing.T, revision byte, id string) string {
	t.Helper()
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
	url := site + "/dossiers/" + id + "/"
	catalogue := write(filepath.Join(root, publicSearchPath), fmt.Sprintf(
		`[{"id":%q,"type":"dossier","title":"Carnet de terrain","url":%q}]`, id, "/dossiers/"+id+"/"))
	var rows strings.Builder
	for i := 1; i <= 5; i++ {
		fmt.Fprintf(&rows, `{"parent":%q,"nature":"texte-editorial","texte":"La salicorne dans le secteur %d.","repere":"Section %d","url":%q,"document":"Carnet de terrain"}`+"\n",
			id, i, i, url+fmt.Sprintf("#s%d", i))
	}
	sha := fmt.Sprintf("%x", sha256.Sum256([]byte(rows.String())))
	write(filepath.Join(dir, sha+".txt"), rows.String())
	manifest := write(filepath.Join(dir, "catalogue.json"), fmt.Sprintf(`{"version":1,"passages":5,"lots":[%q]}`, sha))
	write(filepath.Join(root, "build.json"), fmt.Sprintf(`{"sourceCommit":%q,"sha256":{%q:%q},"passagesSHA256":%q}`,
		strings.Repeat(string(revision), 40), publicSearchPath, catalogue, manifest))
	return root
}

func runCursorTestWorker(t *testing.T, root, state, revision string) {
	t.Helper()
	file := os.NewFile(3, "recette-mcp")
	listener, err := net.FileListener(file)
	file.Close()
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	serviceCommit = revision
	key, _ := loadOrCreateAnswerCursorKey(state)
	data := &store{root: root, answerCursorSecret: key}
	activity := openUsage(state, time.Now())
	ctx, stop := signal.NotifyContext(t.Context(), syscall.SIGTERM)
	defer stop()
	if err := serveUntilStopped(ctx, listener, handler(data, activity), activity, 3*time.Second); !errors.Is(err, http.ErrServerClosed) {
		t.Fatalf("arrêt du processus de recette : %v", err)
	}
	_ = activity.checkpoint()
}

func startCursorTestWorker(t *testing.T, listener *os.File, root, state string) func() {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
	cmd := exec.CommandContext(ctx, os.Args[0], "-test.run=^TestAnswerCursorAcrossProcesses$", "--", "recette-processus-mcp", root, state)
	cmd.ExtraFiles = []*os.File{listener}
	cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
	if err := cmd.Start(); err != nil {
		cancel()
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() {
		done <- cmd.Wait()
		close(done)
	}()
	t.Cleanup(func() {
		cancel()
		<-done
	})
	return func() {
		t.Helper()
		if err := cmd.Process.Signal(syscall.SIGTERM); err != nil {
			t.Fatal(err)
		}
		if err := <-done; err != nil {
			t.Fatalf("arrêt par SIGTERM : %v", err)
		}
	}
}

type cursorTestResult struct {
	IsError bool                           `json:"isError"`
	Meta    map[string]toolFailureMetadata `json:"_meta"`
	Data    struct {
		Commit  string            `json:"revisionDuSite"`
		Service string            `json:"revisionDuService"`
		Answer  documentaryAnswer `json:"donnees"`
	} `json:"structuredContent"`
}

func callCursorTestWorker(t *testing.T, client *http.Client, args answerArgs) cursorTestResult {
	t.Helper()
	raw, err := json.Marshal(map[string]any{
		"jsonrpc": "2.0", "id": 1, "method": "tools/call",
		"params": map[string]any{"name": answerTool, "arguments": args},
	})
	if err != nil {
		t.Fatal(err)
	}
	request, err := http.NewRequestWithContext(t.Context(), http.MethodPost, "http://polradar.fr"+endpoint, bytes.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	request.Header.Set("Accept", "application/json, text/event-stream")
	request.Header.Set("Content-Type", "application/json")
	response, err := client.Do(request)
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	var wire struct{ Result *cursorTestResult }
	if err := json.NewDecoder(response.Body).Decode(&wire); err != nil || wire.Result == nil || response.StatusCode != http.StatusOK {
		t.Fatalf("appel du processus de recette : HTTP %d, décodage %v", response.StatusCode, err)
	}
	return *wire.Result
}
