package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

type shutdownTestListener struct {
	net.Listener
	closed chan struct{}
	once   sync.Once
}

func (l *shutdownTestListener) Close() error {
	err := l.Listener.Close()
	l.once.Do(func() { close(l.closed) })
	return err
}

func TestServiceShutdownDrainsActiveMCPCall(t *testing.T) {
	for _, tc := range []struct {
		name         string
		drainTimeout time.Duration
		finish       bool
	}{
		{"appel terminé dans le délai", 3 * time.Second, true},
		{"appel interrompu après le délai", 50 * time.Millisecond, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
			defer cancel()
			stopping, stop := context.WithCancel(ctx)
			defer stop()
			// Use a short path for the Unix socket, independent of the test name.
			dir, err := os.MkdirTemp("", "pr-shutdown-")
			if err != nil {
				t.Fatal(err)
			}
			defer os.RemoveAll(dir)
			socket := filepath.Join(dir, "mcp.sock")
			listen, err := net.Listen("unix", socket)
			if err != nil {
				t.Fatal(err)
			}
			ln := &shutdownTestListener{Listener: listen, closed: make(chan struct{})}
			defer ln.Close()
			transport := &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
				return (&net.Dialer{}).DialContext(ctx, "unix", socket)
			}}
			defer transport.CloseIdleConnections()
			client := &http.Client{Transport: transport}
			entered, finish, interrupted := make(chan struct{}), make(chan struct{}), make(chan struct{})
			activity := openUsage(t.TempDir(), time.Now())
			mcpHandler := handler(&store{root: fixture(t)}, activity)
			service := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				close(entered)
				select {
				case <-finish:
				case <-r.Context().Done():
				}
				if r.Context().Err() != nil {
					close(interrupted)
					return
				}
				mcpHandler.ServeHTTP(w, r)
			})
			served := make(chan error, 1)
			go func() { served <- serveUntilStopped(stopping, ln, service, activity, tc.drainTimeout) }()
			const request = `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"polradar_corpus","arguments":{},"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}}`
			req, err := http.NewRequestWithContext(ctx, http.MethodPost, "http://polradar.fr"+endpoint, strings.NewReader(request))
			if err != nil {
				t.Fatal(err)
			}
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("Accept", "application/json, text/event-stream")
			req.Header.Set("MCP-Protocol-Version", "2026-07-28")
			req.Header.Set("Mcp-Method", "tools/call")
			req.Header.Set("Mcp-Name", "polradar_corpus")
			answered := make(chan error, 1)
			go func() {
				res, err := client.Do(req)
				if err == nil {
					defer res.Body.Close()
					body, readErr := io.ReadAll(io.LimitReader(res.Body, maxOutput))
					var reply struct {
						Result struct {
							IsError           bool
							StructuredContent output
						}
					}
					if readErr != nil || res.StatusCode != http.StatusOK || json.Unmarshal(body, &reply) != nil || reply.Result.IsError || !commitID.MatchString(reply.Result.StructuredContent.Commit) {
						err = fmt.Errorf("réponse MCP incomplète (HTTP %d) : %s", res.StatusCode, body)
					}
				}
				answered <- err
			}()
			waitForShutdownTest(t, ctx, entered, "entrée de l’appel")
			stop()
			waitForShutdownTest(t, ctx, ln.closed, "fermeture de l’écoute")
			if tc.finish {
				close(finish)
			} else {
				waitForShutdownTest(t, ctx, interrupted, "annulation de l’appel")
			}
			if err := <-answered; (err == nil) != tc.finish {
				t.Fatalf("résultat client inattendu : %v", err)
			}
			if ctx.Err() != nil {
				t.Fatal("le test a atteint son propre délai avant l’arrêt du service")
			}
			if err := <-served; !errors.Is(err, http.ErrServerClosed) {
				t.Fatalf("arrêt du serveur inattendu : %v", err)
			}
		})
	}
}

func waitForShutdownTest(t *testing.T, ctx context.Context, signal <-chan struct{}, event string) {
	t.Helper()
	select {
	case <-signal:
	case <-ctx.Done():
		t.Fatalf("délai dépassé : %s", event)
	}
}
