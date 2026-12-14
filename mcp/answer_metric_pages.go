package main

import (
	_ "embed"
	"encoding/json"
	"strconv"
	"strings"
)

// Reviewed PDF locations for metrics whose source reference covers several
// pages. These annotations identify the passage, never the numerical answer.
// The digest records the reviewed PDF. No external fetch at query time.
//
//go:embed metric-source-pages.json
var metricPagesJSON []byte

type metricPage struct {
	Revision, Page                            int
	Metric, Source, Document, Locator, SHA256 string
}

var metricPages = func() map[string]metricPage {
	var pages map[string]metricPage
	if err := json.Unmarshal(metricPagesJSON, &pages); err != nil {
		panic("invalid metric source pages")
	}
	return pages
}()

func (p metricPage) match(revision int, key string, source answerSource) (answerSource, bool) {
	if p.Page < 1 || p.Page > 9999 || p.Revision != revision || key == "" || key != p.Metric ||
		source.ID != p.Source || source.Passage != p.Locator || !strings.HasSuffix(strings.ToLower(p.Document), ".pdf") ||
		strings.ContainsAny(p.Document, "?#") {
		return answerSource{}, false
	}
	target := p.Document + "#page=" + strconv.Itoa(p.Page)
	if source.URL != p.Document && source.URL != target {
		return answerSource{}, false
	}
	source.URL = target
	return source, true
}
