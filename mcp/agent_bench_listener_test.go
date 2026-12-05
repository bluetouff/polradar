//go:build agentbenchmark

package main

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"path/filepath"
	"testing"
	"time"
)

// TestAgentBenchmarkListener provides a temporary endpoint for an independent
// process. The Unix socket and fixed-host proxy model the production boundary.
// It binds to loopback only and never runs in the ordinary test suite.
func TestAgentBenchmarkListener(t *testing.T) {
	data := publishedStore(t)
	corpus, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if !commitID.MatchString(serviceCommit) {
		t.Fatal("L’empreinte du service de recette doit être fournie à l’édition de liens.")
	}
	socket := filepath.Join(t.TempDir(), "mcp.sock")
	backend, err := net.Listen("unix", socket)
	if err != nil {
		t.Fatal(err)
	}
	defer backend.Close()
	service := benchHTTPServer(handler(data, openUsage(t.TempDir(), time.Now())))
	defer service.Close()
	go func() {
		if err := service.Serve(backend); err != nil && !errors.Is(err, http.ErrServerClosed) {
			t.Error(err)
		}
	}()
	proxy := &httputil.ReverseProxy{
		Rewrite: func(req *httputil.ProxyRequest) {
			req.SetURL(&url.URL{Scheme: "http", Host: "polradar.fr"})
			req.Out.Host = "polradar.fr"
			req.Out.Header.Set("X-Polradar-Client", "127.0.0.1")
		},
		Transport: &http.Transport{
			DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
				return (&net.Dialer{Timeout: 5 * time.Second}).DialContext(ctx, "unix", socket)
			},
		},
	}
	public, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer public.Close()
	t.Logf("MCP_READY http://%s/api/mcp %s %s", public.Addr(), corpus.commit, serviceCommit)
	server := benchHTTPServer(proxy)
	defer server.Close()
	if err := server.Serve(public); err != nil && !errors.Is(err, http.ErrServerClosed) {
		t.Fatal(err)
	}
}

func benchHTTPServer(handler http.Handler) *http.Server {
	return &http.Server{Handler: handler, ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout: 10 * time.Second, WriteTimeout: 15 * time.Second,
		IdleTimeout: 15 * time.Second, MaxHeaderBytes: 16 << 10}
}
