package main

import (
	"encoding/json"
	"net/url"
	"path"
	"slices"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

type opinionStudy struct {
	ID, URL, Title, Institute, Commissioner, FieldworkStart, FieldworkEnd string
	Population, Method, Scope, Published, Number                          string
	Tables                                                                []opinionTable
}

type opinionTable struct {
	Title, Question, Base, Note, SourceID, SourceURL, QuestionURL, MethodURL string
	Page                                                                     int
	Results                                                                  []opinionResult
}

type opinionResult struct {
	Label      string
	Percentage json.Number
}

type publishedOpinionStudy struct {
	ID, Number, SHA256, Category, URL, PDFURL                    string
	DownloadID                                                   string `json:"downloadId"`
	Title, Institute, Commissioner, FieldworkStart, FieldworkEnd string
	Population, Method, Scope                                    string
	MethodPage                                                   int
	Publication                                                  *struct{ Label, URL, PDFURL, Date string }
	Tables                                                       []publishedOpinionTable
}

type publishedOpinionTable struct {
	Title, Question, Base, Note    string
	Page, QuestionPage, ResultPage int
	Results                        []struct {
		Label      string
		Percentage json.RawMessage
	}
}

func readOpinionStudies(raw json.RawMessage, notices []publishedPollNotice) []opinionStudy {
	var rows []json.RawMessage
	if json.Unmarshal(raw, &rows) != nil || len(rows) > 300 {
		return nil
	}
	byDownload := make(map[string]publishedPollNotice)
	for _, notice := range notices {
		if notice.Status == "hors_series" {
			// A repeated download cannot establish a unique audit.
			if _, found := byDownload[notice.DownloadID]; found {
				byDownload[notice.DownloadID] = publishedPollNotice{}
			} else {
				byDownload[notice.DownloadID] = notice
			}
		}
	}
	var studies []opinionStudy
	byID, byNumber := make(map[string]int), make(map[string]int)
	for _, rawRow := range rows {
		var row publishedOpinionStudy
		if json.Unmarshal(rawRow, &row) != nil || row.Category != "opinion" {
			continue
		}
		if study, ok := row.validated(byDownload[row.DownloadID]); ok {
			studies = append(studies, study)
			byID[study.ID]++
			byNumber[study.Number]++
		}
	}
	return slices.DeleteFunc(studies, func(study opinionStudy) bool {
		return byID[study.ID] != 1 || (study.Number != "" && byNumber[study.Number] != 1)
	})
}

func (row publishedOpinionStudy) validated(notice publishedPollNotice) (opinionStudy, bool) {
	study := opinionStudy{
		ID:             row.ID,
		Title:          row.Title,
		Institute:      row.Institute,
		Commissioner:   row.Commissioner,
		FieldworkStart: row.FieldworkStart,
		FieldworkEnd:   row.FieldworkEnd,
		Population:     row.Population,
		Method:         row.Method,
		Scope:          row.Scope,
		Number:         row.Number,
	}
	if !pollPassageSHA.MatchString(row.SHA256) || !validOpinionPDF(row.PDFURL) ||
		!validOpinionPage(row.MethodPage) || !dayOK(row.FieldworkStart) || !dayOK(row.FieldworkEnd) ||
		row.FieldworkStart > row.FieldworkEnd || len(row.Tables) == 0 || len(row.Tables) > 100 {
		return opinionStudy{}, false
	}
	for _, label := range []string{row.Title, row.Institute, row.Commissioner, row.Population, row.Method, row.Scope} {
		if !validOpinionLabel(label) {
			return opinionStudy{}, false
		}
	}
	var resultReport string
	if publication := row.Publication; publication != nil {
		if !validOpinionLabel(publication.Label) || publicOpinionURL(publication.URL) == nil ||
			(publication.Date != "" && (!dayOK(publication.Date) || publication.Date < row.FieldworkEnd)) {
			return opinionStudy{}, false
		}
		study.Published, resultReport = publication.Date, publication.PDFURL
	}

	sourceID := row.ID
	if row.DownloadID != "" || row.Number != "" {
		row.PDFURL = canonicalOpinionNoticePDF(row.PDFURL)
		if !row.matchesAudit(notice) || (row.ID != "" && row.ID != "notice-"+row.DownloadID) {
			return opinionStudy{}, false
		}
		study.ID = "notice-" + row.DownloadID
		sourceID = "notice-commission-" + row.Number
	} else if row.URL != row.PDFURL || study.Published == "" || resultReport != "" || strings.HasPrefix(row.ID, "notice-") {
		return opinionStudy{}, false
	}
	if len(study.ID) > 128 || !pollPassageID.MatchString(study.ID) {
		return opinionStudy{}, false
	}
	study.URL = site + "/sondages/enquetes/#" + study.ID
	titles := make(map[string]bool, len(row.Tables))
	hasResultReport := false
	for _, table := range row.Tables {
		if titles[table.Title] || (row.DownloadID != "" &&
			(!slices.Contains(notice.Audit.EvidencePages, table.Page) ||
				(table.QuestionPage != 0 && !slices.Contains(notice.Audit.EvidencePages, table.QuestionPage)))) {
			return opinionStudy{}, false
		}
		titles[table.Title] = true
		documented, ok := table.validated(sourceID, row.PDFURL, resultReport, row.MethodPage)
		if !ok {
			return opinionStudy{}, false
		}
		hasResultReport = hasResultReport || table.ResultPage != 0
		study.Tables = append(study.Tables, documented)
	}
	if hasResultReport != (resultReport != "") {
		return opinionStudy{}, false
	}
	return study, true
}

func (row publishedOpinionStudy) matchesAudit(notice publishedPollNotice) bool {
	downloadPage := officialPollNoticeURL(notice.URL)
	return notice.DownloadID != "" && notice.DownloadID == row.DownloadID &&
		downloadPage != nil && pollNoticePath.MatchString(downloadPage.Path) && path.Base(downloadPage.Path) == row.DownloadID &&
		(row.URL == notice.URL || row.URL == "https://www.commission-des-sondages.fr/medias/fichiers/open/"+row.DownloadID) &&
		pollPassageNumber.MatchString(row.Number) && row.Number == notice.Number && row.Number == notice.Audit.Number &&
		verifiedPollNoticeNumber(row.PDFURL) == row.Number && row.SHA256 == notice.Audit.SHA256 &&
		notice.Audit.OutsideSeries && dayOK(notice.Audit.Checked) &&
		slices.Contains(notice.Audit.EvidencePages, row.MethodPage)
}

func canonicalOpinionNoticePDF(raw string) string {
	u := officialPollNoticeURL(raw)
	if u == nil {
		return ""
	}
	// Older editions preserved the register's /notices prefix in PDF links.
	u.Path = strings.TrimPrefix(u.Path, "/notices")
	if !pollNoticeFile.MatchString(u.Path) {
		return ""
	}
	return u.String()
}

func (row publishedOpinionTable) validated(sourceID, noticePDF, resultPDF string, methodPage int) (opinionTable, bool) {
	if !validOpinionLabel(row.Title) || !validOpinionLabel(row.Question) || !validOpinionLabel(row.Base) ||
		(row.Note != "" && !validOpinionLabel(row.Note)) || !validOpinionPage(row.Page) ||
		(row.QuestionPage != 0 && !validOpinionPage(row.QuestionPage)) ||
		len(row.Results) < 2 || len(row.Results) > 40 {
		return opinionTable{}, false
	}
	questionPage := row.QuestionPage
	if questionPage == 0 {
		questionPage = row.Page
	}
	page, pdf := row.Page, noticePDF
	if row.ResultPage != 0 {
		if !validOpinionPage(row.ResultPage) || !validOpinionPDF(resultPDF) {
			return opinionTable{}, false
		}
		page, pdf, sourceID = row.ResultPage, resultPDF, sourceID+"-rapport"
	}
	table := opinionTable{
		Title:       row.Title,
		Question:    row.Question,
		Base:        row.Base,
		Note:        row.Note,
		SourceID:    sourceID + "-page-" + strconv.Itoa(page),
		SourceURL:   opinionPDFPage(pdf, page),
		QuestionURL: opinionPDFPage(noticePDF, questionPage),
		MethodURL:   opinionPDFPage(noticePDF, methodPage),
		Page:        page,
		Results:     make([]opinionResult, 0, len(row.Results)),
	}
	labels := make(map[string]bool, len(row.Results))
	for _, result := range row.Results {
		numeric := string(result.Percentage)
		value := json.Number(numeric)
		number, err := value.Float64()
		if !validOpinionLabel(result.Label) || labels[result.Label] || len(numeric) > 32 ||
			!answerNumberParts.MatchString(numeric) || err != nil || number < 0 || number > 100 {
			return opinionTable{}, false
		}
		labels[result.Label] = true
		table.Results = append(table.Results, opinionResult{Label: result.Label, Percentage: value})
	}
	return table, true
}

func validOpinionPage(page int) bool {
	return page > 0 && page <= 1000
}

func validOpinionLabel(label string) bool {
	return label != "" && utf8.RuneCountInString(label) <= 350 && strings.TrimSpace(label) == label &&
		!strings.ContainsFunc(label, unicode.IsControl)
}

func publicOpinionURL(raw string) *url.URL {
	if len(raw) > 1500 || answerDocumentURL(raw) == "" || strings.ContainsFunc(raw, func(r rune) bool {
		return r <= ' ' || r == 127 || r == '\\'
	}) {
		return nil
	}
	u, err := url.Parse(raw)
	if err != nil {
		return nil
	}
	host := strings.TrimSuffix(strings.ToLower(u.Hostname()), ".")
	_, suffix, dotted := strings.Cut(path.Ext(host), ".")
	// A browser can interpret numeric and hexadecimal host suffixes as IPv4.
	if u.Host != u.Hostname() || !dotted || strings.Contains(host, ":") ||
		suffix == "" || suffix[0] < 'a' || suffix[0] > 'z' || suffix == "local" ||
		suffix == "internal" || suffix == "localhost" {
		return nil
	}
	return u
}

func validOpinionPDF(raw string) bool {
	u := publicOpinionURL(raw)
	return u != nil && strings.EqualFold(path.Ext(u.Path), ".pdf") && u.RawQuery == "" &&
		!u.ForceQuery && !strings.Contains(raw, "#")
}

func opinionPDFPage(pdf string, page int) string {
	return pdf + "#page=" + strconv.Itoa(page)
}
