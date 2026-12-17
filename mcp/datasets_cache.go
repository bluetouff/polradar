package main

import (
	"encoding/json"
	"path/filepath"
	"slices"
	"strings"
	"sync"
)

const (
	publicCollectionLimit        = 10 << 20
	answerCollectionLimit        = 2 << 20
	cachedCollectionPayloadLimit = 1 << 20
	cachedCollectionRowLimit     = 4096
	// Share the original six collection allowances within a single release.
	cachedPublicationBudget = 6 * cachedCollectionPayloadLimit
)

// Each immutable release has a fixed list of indexed collections. Neither queries
// nor requested identifiers become cache keys.
type publicationCache struct {
	mu       sync.Mutex
	items    map[string]*publishedCollection
	retained int
}

type publishedCollection struct {
	rows               []record
	refs               map[string]source
	comparison         *pollComparisonMethod
	collected, checked string
	byID               map[string]int
	searchable         []string
	retained           int
}

func indexedCollection(name string) bool {
	switch name {
	case "sources", "graphiques", "debats", "consultations", "economie", "radar", "indicateurs-documentaires":
		return true
	default:
		return false
	}
}

func (c *snapshot) publishedCollection(name string, def collection, limit int64) (*publishedCollection, error) {
	if !indexedCollection(name) {
		return c.readPublishedCollection(name, def, limit, 0)
	}
	cache := &c.publications
	cache.mu.Lock()
	defer cache.mu.Unlock()
	if data := cache.items[name]; data != nil {
		return data, nil
	}
	// Shared entries must satisfy the stricter bound of answerRecords as well.
	budget := cachedCollectionPayloadLimit
	if name == "sources" || name == "radar" {
		budget = answerCollectionLimit
	}
	budget = min(budget, cachedPublicationBudget-cache.retained)
	data, err := c.readPublishedCollection(name, def, answerCollectionLimit, budget)
	if err != nil {
		if limit > answerCollectionLimit {
			return c.readPublishedCollection(name, def, limit, 0)
		}
		return nil, err
	}
	if data.byID != nil {
		if cache.items == nil {
			cache.items = make(map[string]*publishedCollection)
		}
		cache.items[name] = data
		cache.retained += data.retained
	}
	return data, nil
}

func (c *snapshot) readPublishedCollection(name string, def collection, limit int64, budget int) (*publishedCollection, error) {
	data := &publishedCollection{refs: c.bySource}
	if def.file == "" {
		data.rows = c.Polls
		return data, nil
	}
	var doc map[string]json.RawMessage
	if readData(filepath.Join(c.root, "api", def.file), limit, &doc) != nil ||
		json.Unmarshal(doc[def.key], &data.rows) != nil || data.rows == nil {
		return nil, invalidCorpus
	}
	if (name == "debats" || name == "consultations" || name == "simulation-budgetaire" || name == "radar" ||
		name == "indicateurs-documentaires") && record(doc).str("sourceCommit") != c.commit {
		return nil, invalidCorpus
	}
	if name == "indicateurs-documentaires" || name == "consultations" {
		var version int
		if json.Unmarshal(doc["version"], &version) != nil || version != dataMajor {
			return nil, invalidCorpus
		}
		for _, indicator := range data.rows {
			if indicator.str("sourceCommit") != c.commit || indicator.str("id") == "" {
				return nil, invalidCorpus
			}
		}
	}
	if name == "comparaisons-sondages" {
		var version, days int
		weighting := record(doc).str("weighting")
		if json.Unmarshal(doc["version"], &version) != nil || version != dataMajor ||
			record(doc).str("sourceCommit") != c.commit ||
			json.Unmarshal(doc["windowDays"], &days) != nil || days < 1 || days > 366 || weighting == "" {
			return nil, invalidCorpus
		}
		data.comparison = &pollComparisonMethod{days, weighting, site + "/api/" + def.file}
	}
	data.collected, data.checked = record(doc).str("collectedAt"), record(doc).str("checked")
	var sourceCount int
	if raw, ok := doc["sources"]; ok {
		var refs []source
		if json.Unmarshal(raw, &refs) != nil {
			return nil, invalidCorpus
		}
		data.refs = make(map[string]source, len(refs))
		for _, ref := range refs {
			data.refs[ref.ID] = ref
		}
		sourceCount = len(refs)
	}
	if budget <= 0 || len(data.rows) > cachedCollectionRowLimit || sourceCount > cachedCollectionRowLimit {
		return data, nil
	}
	var payload int
	for key, value := range doc {
		payload += len(key) + len(value)
	}
	if payload <= budget {
		data.retained = payload
		data.index(collectionSearchFields[name])
	}
	return data, nil
}

func (d *publishedCollection) index(searchFields []string) {
	d.byID = make(map[string]int, len(d.rows))
	d.searchable = make([]string, len(d.rows))
	for i, row := range d.rows {
		id := row.str("id")
		if _, exists := d.byID[id]; !exists {
			d.byID[id] = i
		}
		d.searchable[i] = searchablePublication(row, searchFields)
	}
}

func (d *publishedCollection) publication(id string) record {
	if d.byID != nil {
		i, ok := d.byID[id]
		if !ok {
			return nil
		}
		// Detail output owns its JSON buffers. The indexed records stay immutable.
		row := d.rows[i]
		result := make(record, len(row))
		for key, value := range row {
			result[key] = slices.Clone(value)
		}
		return result
	}
	for _, row := range d.rows {
		if row.str("id") == id {
			return row
		}
	}
	return nil
}

func searchablePublication(row record, fields []string) string {
	parts := make([]string, 0, len(fields))
	for _, field := range fields {
		value := row.str(field)
		if value == "" && (field == "question" || field == "position" || field == "impact" || field == "short" || field == "subject") {
			var labels struct{ Fr, En string }
			if json.Unmarshal(row[field], &labels) == nil {
				value = labels.Fr + " " + labels.En
			}
		}
		parts = append(parts, value)
	}
	return normalize(strings.Join(parts, " "))
}

func (d *publishedCollection) searchText(i int, fields []string) string {
	if d.searchable != nil {
		return d.searchable[i]
	}
	return searchablePublication(d.rows[i], fields)
}
