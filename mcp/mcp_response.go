package main

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"io"
	"mime"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"
)

// Opt in only on an explicit gzip offer. Prefer identity on ambiguous or
// malformed preferences. Clients without compression keep the original JSON.
var encodingQuality = regexp.MustCompile(`^(?:0(?:\.[0-9]{0,3})?|1(?:\.0{0,3})?)$`)

func acceptsGzip(values []string) bool {
	gz, identity := -1.0, -1.0
	for _, line := range values {
		for part := range strings.SplitSeq(line, ",") {
			token, _, _ := strings.Cut(part, ";")
			name := strings.ToLower(strings.TrimSpace(token))
			if name != "gzip" && name != "identity" {
				continue
			}
			_, params, err := mime.ParseMediaType(part)
			if err != nil || len(params) > 1 {
				return false
			}
			q := 1.0
			if len(params) == 1 {
				if !encodingQuality.MatchString(params["q"]) {
					return false
				}
				q, _ = strconv.ParseFloat(params["q"], 64)
			}
			weight := &gz
			if name == "identity" {
				weight = &identity
			}
			if *weight >= 0 {
				return false
			}
			*weight = q
		}
	}
	return gz > 0 && gz >= identity
}

var jsonCompressors = sync.Pool{New: func() any {
	writer, _ := gzip.NewWriterLevel(io.Discard, gzip.BestSpeed)
	return writer
}}

const minGzipSize = 2048

type mcpResponseWriter struct {
	http.ResponseWriter
	accept  []string
	started bool
}

func (w *mcpResponseWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }

func (w *mcpResponseWriter) WriteHeader(code int) {
	w.started = true
	w.ResponseWriter.WriteHeader(code)
}

// The SDK emits a complete JSON document in one Write in JSONResponse
// mode. Keep the text and structured representations byte-for-byte, and
// give the proxy the exact encoded size. Never buffer event streams.
func (w *mcpResponseWriter) Write(p []byte) (int, error) {
	h := w.Header()
	started := w.started
	w.started = true
	if started || h.Get("Content-Type") != "application/json" || len(p) < minGzipSize || len(p) > 3*maxOutput || !json.Valid(p) {
		return w.ResponseWriter.Write(p)
	}
	return writeJSONPayload(w.ResponseWriter, w.accept, p)
}

// writeJSONPayload takes a complete, size-checked JSON response. Compress
// only after enforcing the original output limit, including for REST.
func writeJSONPayload(w http.ResponseWriter, accept []string, p []byte) (int, error) {
	h := w.Header()
	if len(p) < minGzipSize || h.Get("Content-Encoding") != "" || h.Get("Content-Length") != "" || h.Get("Transfer-Encoding") != "" {
		return w.Write(p)
	}
	h.Add("Vary", "Accept-Encoding")
	wire := p
	if acceptsGzip(accept) {
		var buf bytes.Buffer
		z := jsonCompressors.Get().(*gzip.Writer)
		z.Reset(&buf)
		_, err := z.Write(p)
		closed := z.Close()
		z.Reset(io.Discard)
		jsonCompressors.Put(z)
		if err == nil && closed == nil && buf.Len() < len(p) {
			wire = buf.Bytes()
			h.Set("Content-Encoding", "gzip")
		}
	}
	h.Set("Content-Length", strconv.Itoa(len(wire)))
	n, err := w.Write(wire)
	if err != nil {
		return 0, err
	}
	if n != len(wire) {
		return 0, io.ErrShortWrite
	}
	return len(p), nil
}
