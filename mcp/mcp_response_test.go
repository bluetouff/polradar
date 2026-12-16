package main

import (
	"bytes"
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestMCPResponseEncoding(t *testing.T) {
	h := handler(&store{root: fixture(t)}, openUsage(t.TempDir(), time.Now()))
	list := func(enc string) *httptest.ResponseRecorder {
		return call(h, "POST", endpoint, `{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}`, map[string]string{"Accept-Encoding": enc})
	}
	original := list("")
	if original.Code != http.StatusOK || original.Header().Get("Content-Encoding") != "" || original.Body.Len() < 2048 {
		t.Fatal("expected a full JSON catalogue")
	}
	for _, tc := range []struct {
		offer    string
		compress bool
	}{
		{"br, gzip, deflate", true},
		{"GZip; q=1.000", true},
		{"gzip;q=0.5, identity;q=0", true},
		{"gzip;q=0", false},
		{"gzip;q=0.000", false},
		{"identity;q=1, gzip;q=0.2", false},
		{"gzip;q=0, gzip", false},
		{"gzip;q=1.1", false},
		{"gzip;q=bogus", false},
		{"identity", false},
		{"br, *", false},
	} {
		t.Run(tc.offer, func(t *testing.T) {
			r := list(tc.offer)
			head := r.Result().Header
			if r.Code != 200 || head.Get("Content-Type") != "application/json" || head.Get("Vary") != "Accept-Encoding" ||
				head.Get("Content-Length") != strconv.Itoa(r.Body.Len()) || (head.Get("Content-Encoding") == "gzip") != tc.compress {
				t.Fatalf("unexpected encoding, status or length: %d %v", r.Code, head)
			}
			data := r.Body.Bytes()
			if tc.compress {
				if len(data) >= original.Body.Len() {
					t.Fatal("no size reduction")
				}
				z, err := gzip.NewReader(bytes.NewReader(data))
				if err != nil {
					t.Fatal(err)
				}
				data, err = io.ReadAll(z)
				if err != nil {
					t.Fatal(err)
				}
				if err := z.Close(); err != nil {
					t.Fatal(err)
				}
			}
			if !bytes.Equal(data, original.Body.Bytes()) {
				t.Fatal("JSON-RPC response changed")
			}
		})
	}
}

func TestMCPResponsePassthrough(t *testing.T) {
	full := []byte(`{"result":"` + strings.Repeat("x", 4096) + `"}`)
	for _, tc := range []struct {
		media  string
		status int
		parts  [][]byte
	}{
		{"text/event-stream", 0, [][]byte{full, full}},
		{"application/json", 400, [][]byte{full}},
		{"application/json", 0, [][]byte{full[:3500], full[3500:]}},
		{"application/json", 0, [][]byte{[]byte(`{"ok":true}`)}},
	} {
		raw := httptest.NewRecorder()
		w := &mcpResponseWriter{ResponseWriter: raw, accept: []string{"gzip"}}
		w.Header().Set("Content-Type", tc.media)
		if tc.status != 0 {
			w.WriteHeader(tc.status)
		}
		for _, part := range tc.parts {
			if n, err := w.Write(part); err != nil || n != len(part) {
				t.Fatal(n, err)
			}
		}
		if w.Header().Get("Content-Encoding") != "" || w.Header().Get("Content-Length") != "" ||
			!bytes.Equal(raw.Body.Bytes(), bytes.Join(tc.parts, nil)) || tc.status != 0 && raw.Code != tc.status {
			t.Fatal("modified non-eligible response")
		}
	}
}
