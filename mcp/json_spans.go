package main

import (
	"encoding/json"
	"io"
	"os"
)

// The release files are immutable. Index byte ranges once and decode only
// the records selected by the request, without a second copy of the export.
type jsonSpan struct {
	offset int64
	size   int
}

func decodeJSONSpan(decoder *json.Decoder, record *json.RawMessage) (jsonSpan, error) {
	if err := decoder.Decode(record); err != nil {
		return jsonSpan{}, err
	}
	return jsonSpan{decoder.InputOffset() - int64(len(*record)), len(*record)}, nil
}

func (span jsonSpan) read(file io.ReaderAt, value any) error {
	raw := make([]byte, span.size)
	if _, err := file.ReadAt(raw, span.offset); err != nil || json.Unmarshal(raw, value) != nil {
		return invalidCorpus
	}
	return nil
}

func openJSONInput(path string, limit int64) (*os.File, error) {
	if info, err := os.Lstat(path); err != nil || !info.Mode().IsRegular() || info.Size() > limit {
		return nil, invalidCorpus
	}
	file, err := os.Open(path)
	if err != nil {
		return nil, invalidCorpus
	}
	if info, err := file.Stat(); err != nil || !info.Mode().IsRegular() || info.Size() > limit {
		file.Close()
		return nil, invalidCorpus
	}
	return file, nil
}

func decodeJSONObject(decoder *json.Decoder, field func(string) error) error {
	if token, err := decoder.Token(); err != nil || token != json.Delim('{') {
		return invalidCorpus
	}
	seen := map[string]bool{}
	for decoder.More() {
		token, err := decoder.Token()
		key, ok := token.(string)
		if err != nil || !ok || seen[key] {
			return invalidCorpus
		}
		seen[key] = true
		if err := field(key); err != nil {
			return invalidCorpus
		}
	}
	if token, err := decoder.Token(); err != nil || token != json.Delim('}') {
		return invalidCorpus
	}
	if _, err := decoder.Token(); err != io.EOF {
		return invalidCorpus
	}
	return nil
}
