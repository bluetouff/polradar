package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
)

const corpusExport = "api/corpus.json"
const corpusPartsManifest = "api/corpus-parts.json"
const corpusTransportVersion = 1
const reassembledCorpusLimit = 64 << 20

func readCatalog(root, revision, checksum string, result *catalog) error {
	path := filepath.Join(root, corpusExport)
	size, err := publishedCatalogSize(root, revision, checksum)
	if err != nil {
		return err
	}
	if size == 0 {
		return readData(path, corpusLimit, result)
	}
	return streamCatalog(path, checksum, size, result)
}

func publishedCatalogSize(root, revision, checksum string) (int64, error) {
	index := filepath.Join(root, corpusPartsManifest)
	if _, err := os.Lstat(index); errors.Is(err, os.ErrNotExist) {
		if checksum != "" {
			return catalogFileSize(filepath.Join(root, corpusExport), corpusLimit)
		}
		return 0, nil
	} else if err != nil {
		return 0, invalidCorpus
	}
	var manifest struct {
		Version      int    `json:"version"`
		SourceCommit string `json:"sourceCommit"`
		SHA256       string `json:"sha256"`
		Bytes        int64  `json:"bytes"`
	}
	if err := readData(index, 32<<10, &manifest); err != nil ||
		manifest.Version != corpusTransportVersion || manifest.SourceCommit != revision || manifest.SHA256 != checksum ||
		manifest.Bytes <= 0 || manifest.Bytes > reassembledCorpusLimit {
		return 0, invalidCorpus
	}
	return manifest.Bytes, nil
}

// The build already records the digest of the final public catalogue, before
// its distribution manifest and byte partitions are written by the packager.
func readBuildCatalog(root, _ string, checksum string, result *catalog) error {
	return readHashedCatalog(filepath.Join(root, corpusExport), checksum, reassembledCorpusLimit, result)
}

func readHashedCatalog(path, checksum string, limit int64, result *catalog) error {
	size, err := catalogFileSize(path, limit)
	if err != nil {
		return err
	}
	return streamCatalog(path, checksum, size, result)
}

func catalogFileSize(path string, limit int64) (int64, error) {
	stat, err := os.Lstat(path)
	if err != nil || !stat.Mode().IsRegular() || stat.Size() <= 0 || stat.Size() > limit {
		return 0, invalidCorpus
	}
	return stat.Size(), nil
}

// Verify the edition without materializing another catalogue while the
// current one still serves requests.
func verifyCatalog(root, revision, checksum string) error {
	size, err := publishedCatalogSize(root, revision, checksum)
	if err != nil || size == 0 {
		return invalidCorpus
	}
	file, err := openJSONInput(filepath.Join(root, corpusExport), size)
	if err != nil {
		return err
	}
	defer file.Close()
	hash := sha256.New()
	if read, err := io.Copy(hash, io.LimitReader(file, size+1)); err != nil || read != size ||
		hex.EncodeToString(hash.Sum(nil)) != checksum {
		return invalidCorpus
	}
	return nil
}

func streamCatalog(path, checksum string, size int64, result *catalog) error {
	file, err := os.Open(path)
	if err != nil {
		return invalidCorpus
	}
	defer file.Close()
	if stat, err := file.Stat(); err != nil || !stat.Mode().IsRegular() || stat.Size() != size {
		return invalidCorpus
	}
	hash := sha256.New()
	decoder := json.NewDecoder(io.TeeReader(io.LimitReader(file, size+1), hash))
	decoder.UseNumber()
	if err := decodeCatalog(decoder, result); err != nil || hex.EncodeToString(hash.Sum(nil)) != checksum {
		return invalidCorpus
	}
	return nil
}

func decodeCatalog(decoder *json.Decoder, result *catalog) error {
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
		switch key {
		case "meta":
			err = decoder.Decode(&result.Meta)
		case "candidates":
			result.Candidates, err = decodeCorpusArray[candidate](decoder)
		case "themes":
			result.Themes, err = decodeCorpusArray[theme](decoder)
		case "searchThemes":
			result.SearchThemes, err = decodeCorpusArray[theme](decoder)
		case "sources":
			result.Sources, err = decodeCorpusArray[source](decoder)
		case "documentAuthors":
			err = decoder.Decode(&result.DocumentAuthors)
		case "measures":
			result.Measures, err = decodeCorpusArray[measure](decoder)
		case "versions":
			result.Versions, err = decodeCorpusArray[edition](decoder)
		case "polls":
			result.Polls, err = decodeCorpusArray[record](decoder)
		default:
			err = skipCorpusField(decoder)
		}
		if err != nil {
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

func decodeCorpusArray[T any](decoder *json.Decoder) ([]T, error) {
	opening, err := decoder.Token()
	if err != nil || opening == nil {
		return nil, err
	}
	if opening != json.Delim('[') {
		return nil, invalidCorpus
	}
	items := []T{}
	for decoder.More() {
		var item T
		if err := decoder.Decode(&item); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	if token, err := decoder.Token(); err != nil || token != json.Delim(']') {
		return nil, invalidCorpus
	}
	return items, nil
}

func skipCorpusField(decoder *json.Decoder) error {
	token, err := decoder.Token()
	if _, container := token.(json.Delim); err != nil || !container {
		return err
	}
	depth := 1
	for depth != 0 {
		token, err := decoder.Token()
		if err != nil {
			return err
		}
		switch token {
		case json.Delim('['), json.Delim('{'):
			depth++
		case json.Delim(']'), json.Delim('}'):
			depth--
		}
	}
	return nil
}
