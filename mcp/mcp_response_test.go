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
				head.Get("Content-Length") != strconv.Itoa(r.Body.Len()) {
				t.Fatalf("unexpected encoding, status or length: %d %v", r.Code, head)
			}
			checkJSONBody(t, r, original.Body.Bytes(), tc.compress)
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

func TestRESTAnswerEncoding(t *testing.T) {
	h := handler(&store{root: constrainedAnswerFixture(t)}, openUsage(t.TempDir(), time.Now()))
	const query = `{"question":"service public","mode":"recherche"}`
	post := func(body, offer string) *httptest.ResponseRecorder {
		return call(h, http.MethodPost, answerPath, body, map[string]string{"Accept-Encoding": offer, "Origin": site})
	}
	original := post(query, "")
	if original.Code != 200 || original.Body.Len() < 2048 || original.Header().Get("Content-Encoding") != "" {
		t.Fatalf("expected a full answer, got HTTP %d (%d bytes)", original.Code, original.Body.Len())
	}
	for _, offer := range []string{"gzip, deflate", "identity", "gzip;q=0", "gzip;q=bad", "gzip;q=0.1, identity;q=1"} {
		t.Run(offer, func(t *testing.T) {
			r := post(query, offer)
			head := r.Result().Header
			if r.Code != 200 || head.Get("Content-Type") != "application/json; charset=utf-8" ||
				head.Get("Cache-Control") != "no-store" || head.Get("Referrer-Policy") != "no-referrer" ||
				head.Get("Access-Control-Allow-Origin") != "" || head.Get("X-Content-Type-Options") != "nosniff" ||
				head.Get("Vary") != "Accept-Encoding" || head.Get("Content-Length") != strconv.Itoa(r.Body.Len()) {
				t.Fatalf("unexpected answer status or headers: %d %v", r.Code, head)
			}
			checkJSONBody(t, r, original.Body.Bytes(), offer == "gzip, deflate")
		})
	}
	bad := post(`{"question":null}`, "gzip")
	if bad.Code != 400 || bad.Header().Get("Content-Encoding") != "" || !bytes.Equal(bad.Body.Bytes(), post(`{"question":null}`, "").Body.Bytes()) {
		t.Fatal("invalid request must retain its error response")
	}
}

func checkJSONBody(t *testing.T, r *httptest.ResponseRecorder, original []byte, compressed bool) {
	t.Helper()
	data := r.Body.Bytes()
	encoding := r.Result().Header.Get("Content-Encoding")
	if compressed {
		if encoding != "gzip" || len(data) >= len(original) {
			t.Fatal("expected a smaller gzip response")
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
	} else if encoding != "" {
		t.Fatal("unexpected encoding")
	}
	if !bytes.Equal(data, original) {
		t.Fatal("JSON response changed")
	}
}

func TestJSONPayloadPreservesExistingFraming(t *testing.T) {
	body := []byte(`{"result":"` + strings.Repeat("x", 4096) + `"}`)
	for name, value := range map[string]string{
		"Content-Encoding":  "br",
		"Content-Length":    strconv.Itoa(len(body)),
		"Transfer-Encoding": "chunked",
	} {
		w := httptest.NewRecorder()
		w.Header().Set(name, value)
		n, err := writeJSONPayload(w, []string{"gzip"}, body)
		if err != nil || n != len(body) || !bytes.Equal(body, w.Body.Bytes()) ||
			w.Header().Get(name) != value || w.Header().Get("Vary") != "" {
			t.Fatalf("changed response with %s", name)
		}
	}
}
