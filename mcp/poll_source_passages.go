package main

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"net/url"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"unicode"
)

//go:embed poll-source-passages.json
var embeddedPollSourcePassages []byte

var pollSourcePassages = mustPollSourcePassages(embeddedPollSourcePassages)

var (
	pollPassageNumber = regexp.MustCompile(`^[1-9][0-9]{3,5}[a-z]?$`)
	pollPassageID     = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)
	pollPassageSHA    = regexp.MustCompile(`^[a-f0-9]{64}$`)
	pollNoticeFile    = regexp.MustCompile(`^/files/notices/[0-9]{4}/[a-z]+/([1-9][0-9]{3,5}[a-z]?)-[A-Za-z0-9._-]+\.pdf$`)
	pollNoticePath    = regexp.MustCompile(`^/(?:notices/)?medias/fichiers/add/[1-9][0-9]*$`)
)

type pollPassageEntry struct {
	Notice, SourceID, SHA256, Field, Value, ScenarioID, URL string
	Page, ScenarioNumber                                    int
}

type pollPassageKey struct {
	document                 pollPassageDocument
	field, value, scenarioID string
}

type pollPassageDocument struct{ notice, sourceID, sha256 string }

type pollPassageLocation struct {
	page, scenarioNumber int
}

type pollPassageRegistry struct {
	locations map[pollPassageKey]pollPassageLocation
	urls      map[pollPassageDocument]string
	labels    map[pollPassageDocument][]string
}

func mustPollSourcePassages(data []byte) *pollPassageRegistry {
	pages, err := decodePollSourcePassages(data)
	if err != nil {
		panic(err)
	}
	return pages
}

func decodePollSourcePassages(data []byte) (*pollPassageRegistry, error) {
	var registry struct {
		Version  int
		Passages []pollPassageEntry
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&registry); err != nil || registry.Version != 1 || registry.Passages == nil {
		return nil, fmt.Errorf("registre des passages de sondage invalide")
	}
	if _, err := decoder.Token(); err != io.EOF {
		return nil, fmt.Errorf("contenu après le registre des passages de sondage")
	}
	index := &pollPassageRegistry{
		locations: make(map[pollPassageKey]pollPassageLocation, len(registry.Passages)),
		urls:      make(map[pollPassageDocument]string),
		labels:    make(map[pollPassageDocument][]string),
	}
	for i, row := range registry.Passages {
		if !pollPassageNumber.MatchString(row.Notice) || !pollPassageID.MatchString(row.SourceID) ||
			!pollPassageSHA.MatchString(row.SHA256) || row.Page < 1 || row.Page > 1000 || !validPollPassageValue(row) {
			return nil, fmt.Errorf("entrée %d du registre des passages de sondage invalide", i+1)
		}
		document := pollPassageDocument{row.Notice, row.SourceID, row.SHA256}
		key := pollPassageKey{document, row.Field, row.Value, row.ScenarioID}
		if _, ok := index.locations[key]; ok {
			return nil, fmt.Errorf("entrée %d du registre des passages de sondage dupliquée", i+1)
		}
		if row.URL != "" {
			if verifiedPollNoticeNumber(row.URL) != row.Notice {
				return nil, fmt.Errorf("URL officielle invalide à l’entrée %d du registre des passages de sondage", i+1)
			}
			if before := index.urls[document]; before != "" && before != row.URL {
				return nil, fmt.Errorf("URL officielles contradictoires à l’entrée %d du registre des passages de sondage", i+1)
			}
			index.urls[document] = row.URL
		}
		if row.Field == "noticeLabel" {
			label := normalizePollNoticeLabel(row.Value)
			index.labels[document] = append(index.labels[document], label)
		}
		index.locations[key] = pollPassageLocation{row.Page, row.ScenarioNumber}
	}
	return index, nil
}

func validPollPassageValue(row pollPassageEntry) bool {
	if row.Field == "usefulSample" {
		if !pollPassageID.MatchString(row.ScenarioID) || row.ScenarioNumber < 0 || row.ScenarioNumber > 99 {
			return false
		}
	} else if row.ScenarioID != "" || row.ScenarioNumber != 0 {
		return false
	}
	switch row.Field {
	case "sampleSize", "registeredSample", "usefulSample":
		value, err := strconv.ParseInt(row.Value, 10, 64)
		return err == nil && value > 0 && strconv.FormatInt(value, 10) == row.Value
	case "fieldworkStart", "fieldworkEnd":
		return dayOK(row.Value)
	case "commissioner", "noticeLabel":
		return row.Value != "" && len(row.Value) <= 160 && strings.TrimSpace(row.Value) == row.Value && !strings.ContainsFunc(row.Value, unicode.IsControl)
	default:
		return false
	}
}

type pollNoticeAudit struct {
	number, sha256, url string
}

type pollNoticeCatalogue struct {
	audits    map[string]pollNoticeAudit
	scenarios map[string]map[string]bool
	studies   []opinionStudy
}

type publishedPollNotice struct {
	DownloadID          string `json:"downloadId"`
	Number, URL, Status string
	Audit               struct {
		Number, SHA256, Checked string
		EvidencePages           []int
		OutsideSeries           bool
	}
	Scenarios []struct{ ID string }
}

func readPollNoticeCatalogue(root, revision string) *pollNoticeCatalogue {
	var catalogue struct {
		Version        int    `json:"version"`
		SourceCommit   string `json:"sourceCommit"`
		Notices        []publishedPollNotice
		SpecialStudies json.RawMessage
	}
	if readData(filepath.Join(root, "api", "notices-sondages.json"), answerCollectionLimit, &catalogue) != nil ||
		catalogue.Version != dataMajor || catalogue.SourceCommit != revision {
		return nil
	}
	index := &pollNoticeCatalogue{
		audits:    make(map[string]pollNoticeAudit),
		scenarios: make(map[string]map[string]bool),
		studies:   readOpinionStudies(catalogue.SpecialStudies, catalogue.Notices),
	}
	for _, notice := range catalogue.Notices {
		if !pollPassageNumber.MatchString(notice.Number) || !validPollNoticeDownload(notice.URL) {
			continue
		}
		ids := index.scenarios[notice.Number]
		if ids == nil {
			ids = make(map[string]bool)
			index.scenarios[notice.Number] = ids
		}
		audit := pollNoticeAudit{number: notice.Number, url: notice.URL}
		if notice.Audit.Number == notice.Number && pollPassageSHA.MatchString(notice.Audit.SHA256) {
			audit.sha256 = notice.Audit.SHA256
		}
		for _, scenario := range notice.Scenarios {
			if !pollPassageID.MatchString(scenario.ID) {
				continue
			}
			ids[scenario.ID] = true
			if before, ok := index.audits[scenario.ID]; ok && before != audit {
				// Catalogue disagreement is never resolved by choosing the last row.
				index.audits[scenario.ID] = pollNoticeAudit{}
			} else {
				index.audits[scenario.ID] = audit
			}
		}
	}
	return index
}

func officialPollNoticeURL(raw string) *url.URL {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.Host != "www.commission-des-sondages.fr" ||
		u.User != nil || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || u.RawPath != "" {
		return nil
	}
	return u
}

func validPollNoticeDownload(raw string) bool {
	u := officialPollNoticeURL(raw)
	return u != nil && pollNoticePath.MatchString(u.Path)
}

func verifiedPollNoticeNumber(raw string) string {
	u := officialPollNoticeURL(raw)
	if u != nil {
		if parts := pollNoticeFile.FindStringSubmatch(u.Path); parts != nil {
			return parts[1]
		}
	}
	return ""
}

func (audit pollNoticeAudit) matchesSource(raw string) bool {
	if raw == audit.url {
		return true
	}
	u := officialPollNoticeURL(raw)
	if u == nil {
		return false
	}
	match := pollNoticeFile.FindStringSubmatch(strings.TrimPrefix(u.Path, "/notices"))
	return match != nil && match[1] == audit.number
}

func (c *snapshot) pollPassageDocument(row record) pollPassageDocument {
	if c.pollNotices == nil || c.pollPassages == nil {
		return pollPassageDocument{}
	}
	audit := c.pollNotices.audits[row.str("id")]
	sourceID := row.str("noticeSource")
	if audit.sha256 == "" || !audit.matchesSource(c.bySource[sourceID].URL) {
		return pollPassageDocument{}
	}
	return pollPassageDocument{audit.number, sourceID, audit.sha256}
}

func (c *snapshot) pollPassageLocation(row record, field, value string) pollPassageLocation {
	doc := c.pollPassageDocument(row)
	if doc.notice == "" {
		return pollPassageLocation{}
	}
	key := pollPassageKey{doc, field, value, ""}
	if field == "usefulSample" {
		key.scenarioID = row.str("id")
	}
	return c.pollPassages.locations[key]
}

func (c *snapshot) pollNoticeCitation(row record, ref reference) answerSource {
	source := c.answerCitation(ref)
	if doc := c.pollPassageDocument(row); doc.sourceID != "" && doc.sourceID == ref.SourceID {
		if canonical := c.pollPassages.urls[doc]; canonical != "" {
			source.URL = canonical
			if ref.Fragment != "" {
				source.URL += "#" + ref.Fragment
			}
		}
	}
	return source
}

func (c *snapshot) pollPassageSource(row record, field, value string) answerSource {
	location := c.pollPassageLocation(row, field, value)
	if location.page == 0 {
		return answerSource{}
	}
	number := strconv.Itoa(location.page)
	source := c.pollNoticeCitation(row, reference{SourceID: row.str("noticeSource"), Locator: "Page " + number + " de la notice", Fragment: "page=" + number})
	if source.ID != "" && source.URL != "" && source.Document != "" {
		source.ID += ":page-" + number
		return source
	}
	return answerSource{}
}

func (c *snapshot) appendPollFact(item *answerItem, row record, field, documentID string, fact answerFact) bool {
	if documentID == "" || len(item.Facts) == answerFactLimit {
		return false
	}
	fact.SourceID = documentID
	if source := c.pollPassageSource(row, field, fact.Value); source.ID != "" {
		if id := item.retainPollCitation(source); id != "" {
			fact.SourceID, fact.URLSource = id, source.URL
		}
	}
	item.Facts = append(item.Facts, fact)
	return true
}

func (item *answerItem) retainPollCitation(source answerSource) string {
	for _, existing := range item.Sources {
		if existing.URL == source.URL {
			return existing.ID
		}
	}
	if len(item.Sources) == answerSourceLimit {
		return ""
	}
	item.addSource(source)
	return source.ID
}
