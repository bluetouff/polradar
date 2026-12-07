package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestOpinionCatalogueLoadsDifferentEvidenceDocuments(t *testing.T) {
	const rootPDF = "https://www.commission-des-sondages.fr/files/notices/2026/decembre/10412-enquete.pdf"
	const directPDF = "https://institut.example/etudes/rapport.pdf"
	const resultPDF = "https://institut.example/etudes/resultats.pdf"
	notice, direct, audited := opinionSourcesFixture(t, rootPDF, directPDF, resultPDF)
	root := t.TempDir()
	if err := os.Mkdir(filepath.Join(root, "api"), 0700); err != nil {
		t.Fatal(err)
	}
	revision := strings.Repeat("a", 40)
	body, err := json.Marshal(map[string]any{
		"version": 1, "sourceCommit": revision, "notices": []publishedPollNotice{audited},
		"specialStudies": []publishedOpinionStudy{notice, direct},
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "api", "notices-sondages.json"), body, 0600); err != nil {
		t.Fatal(err)
	}
	catalogue := readPollNoticeCatalogue(root, revision)
	if catalogue == nil || len(catalogue.studies) != 2 {
		t.Fatal("les deux enquêtes vérifiées doivent être chargées")
	}
	a, b := catalogue.studies[0], catalogue.studies[1]
	if a.ID != "notice-1234" || a.URL != site+"/sondages/enquetes/#notice-1234" || a.Number != "10412" ||
		a.Tables[0].SourceURL != resultPDF+"#page=9" || a.Tables[0].Page != 9 ||
		a.Tables[0].QuestionURL != rootPDF+"#page=4" || a.Tables[0].MethodURL != rootPDF+"#page=2" {
		t.Fatalf("preuves de la notice mal séparées : %#v", a)
	}
	if b.URL != site+"/sondages/enquetes/#enquete-institut" || b.Published != "2026-12-03" ||
		b.Tables[0].SourceID != "enquete-institut-page-3" || b.Tables[0].SourceURL != directPDF+"#page=3" ||
		b.Tables[0].Base != "Adultes interrogés" || b.Tables[0].Results[0].Percentage != "45.50" {
		t.Fatalf("preuve du rapport d’institut mal chargée : %#v", b)
	}
}

func TestOpinionCatalogueLoadsLegacyOfficialLinks(t *testing.T) {
	const pdf = "https://www.commission-des-sondages.fr/files/notices/2026/decembre/10412-enquete.pdf"
	const legacyPDF = "https://www.commission-des-sondages.fr/notices/files/notices/2026/decembre/10412-enquete.pdf"
	const institutePDF = "https://institut.example/etudes/resultats.pdf"
	notice, _, audited := opinionSourcesFixture(t, legacyPDF, institutePDF, institutePDF)
	notice.URL = audited.URL
	rows := []publishedOpinionStudy{notice}
	audits := []publishedPollNotice{audited}
	studies := opinionFixtureRows(t, rows, audits)
	if len(studies) != 1 || studies[0].Tables[0].QuestionURL != pdf+"#page=4" || studies[0].Tables[0].MethodURL != pdf+"#page=2" {
		t.Fatalf("les liens historiques n’ont pas été reconnus : %#v", studies)
	}
	rows[0].URL = strings.Replace(notice.URL, "1234", "1235", 1)
	if studies := opinionFixtureRows(t, rows, audits); len(studies) != 0 {
		t.Fatalf("une autre notice a été admise pour le même identifiant : %#v", studies)
	}
}

func TestOpinionCatalogueRejectsUnprovenOrConflictingRows(t *testing.T) {
	const rootPDF = "https://www.commission-des-sondages.fr/files/notices/2026/decembre/10412-enquete.pdf"
	const directPDF = "https://institut.example/etudes/rapport.pdf"
	for _, test := range []struct {
		name   string
		change func(*publishedOpinionStudy, *publishedOpinionStudy, *publishedPollNotice)
	}{
		{"empreinte discordante", func(row, _ *publishedOpinionStudy, _ *publishedPollNotice) { row.SHA256 = strings.Repeat("b", 64) }},
		{"notice non validée", func(_, _ *publishedOpinionStudy, n *publishedPollNotice) { n.Audit.OutsideSeries = false }},
		{"numéro du PDF discordant", func(row, _ *publishedOpinionStudy, _ *publishedPollNotice) {
			row.PDFURL = strings.Replace(row.PDFURL, "10412", "10413", 1)
		}},
		{"question non relue", func(row, _ *publishedOpinionStudy, _ *publishedPollNotice) { row.Tables[0].QuestionPage = 7 }},
		{"nombre textuel", func(row, _ *publishedOpinionStudy, _ *publishedPollNotice) {
			row.Tables[0].Results[0].Percentage = json.RawMessage(`"45"`)
		}},
		{"terrain inversé", func(row, _ *publishedOpinionStudy, _ *publishedPollNotice) { row.FieldworkEnd = "2026-11-30" }},
		{"rapport non prouvé", func(row, _ *publishedOpinionStudy, _ *publishedPollNotice) {
			row.Publication.PDFURL = "https://0x7f.0x0.0x0.0x1/resultats.pdf"
		}},
		{"PDF avec un fragment", func(row, _ *publishedOpinionStudy, _ *publishedPollNotice) { row.PDFURL += "#page=45" }},
	} {
		t.Run(test.name, func(t *testing.T) {
			notice, direct, audited := opinionSourcesFixture(t, rootPDF, directPDF, directPDF)
			test.change(&notice, &direct, &audited)
			if studies := opinionFixtureRows(t, []publishedOpinionStudy{notice, direct}, []publishedPollNotice{audited}); len(studies) != 1 || studies[0].ID != direct.ID {
				t.Fatalf("la donnée invalide a été admise ou a masqué l’autre rapport : %#v", studies)
			}
		})
	}
	notice, direct, audited := opinionSourcesFixture(t, rootPDF, directPDF, directPDF)
	if studies := opinionFixtureRows(t, []publishedOpinionStudy{notice, direct, direct}, []publishedPollNotice{audited, audited}); len(studies) != 0 {
		t.Fatalf("une preuve ambiguë a été admise : %#v", studies)
	}
}

func TestPublishedOpinionCatalogue(t *testing.T) {
	root := publishedStore(t).root
	var exported struct {
		SourceCommit   string
		SpecialStudies []struct {
			ID, Number, Category, PDFURL string
			DownloadID                   string `json:"downloadId"`
			Tables                       []publishedOpinionTable
		}
	}
	if err := readData(filepath.Join(root, "api", "notices-sondages.json"), answerCollectionLimit, &exported); err != nil {
		if errors.Is(err, os.ErrNotExist) {
			t.Skip("catalogue des notices absent de l’édition de compatibilité")
		}
		t.Fatal(err)
	}
	catalogue := readPollNoticeCatalogue(root, exported.SourceCommit)
	if catalogue == nil {
		t.Fatal("catalogue de l’édition illisible")
	}
	want := make(map[string]int)
	for _, row := range exported.SpecialStudies {
		if row.Category == "opinion" {
			id := row.ID
			if row.DownloadID != "" {
				id = "notice-" + row.DownloadID
			}
			// The catalogue and filename disagree for this archived notice.
			if id == "notice-2186" && row.Number == "10185" && verifiedPollNoticeNumber(canonicalOpinionNoticePDF(row.PDFURL)) == "10187" {
				t.Log("notice 10185 écartée, numéro 10187 dans l’URL du PDF")
				continue
			}
			want[id] = len(row.Tables)
		}
	}
	if len(catalogue.studies) != len(want) {
		t.Errorf("enquêtes : %d chargées, %d publiées", len(catalogue.studies), len(want))
	}
	for _, study := range catalogue.studies {
		if len(study.Tables) != want[study.ID] {
			t.Errorf("%s : %d tables chargées, %d publiées", study.ID, len(study.Tables), want[study.ID])
		}
		delete(want, study.ID)
	}
	for id := range want {
		t.Errorf("enquête absente du chargeur : %s", id)
	}
}

func opinionFixtureRows(t *testing.T, rows []publishedOpinionStudy, notices []publishedPollNotice) []opinionStudy {
	t.Helper()
	raw, err := json.Marshal(rows)
	if err != nil {
		t.Fatal(err)
	}
	return readOpinionStudies(raw, notices)
}

func opinionSourcesFixture(t *testing.T, noticePDF, directPDF, resultPDF string) (publishedOpinionStudy, publishedOpinionStudy, publishedPollNotice) {
	t.Helper()
	hash := strings.Repeat("a", 64)
	direct := publishedOpinionStudy{
		ID: "enquete-institut", Category: "opinion", Title: "Enquête d’exemple", Institute: "Institut", Commissioner: "Magazine",
		FieldworkStart: "2026-12-01", FieldworkEnd: "2026-12-02", Population: "Adultes interrogés",
		Method: "Questionnaire en ligne", Scope: "Opinion", MethodPage: 2, URL: directPDF, PDFURL: directPDF, SHA256: hash,
		Publication: &struct{ Label, URL, PDFURL, Date string }{Label: "Magazine", URL: "https://magazine.example/enquete", Date: "2026-12-03"},
	}
	const tableJSON = `[{"title":"Opinion","question":"Êtes-vous favorable ?","base":"Adultes interrogés","page":3,
		"results":[{"label":"Oui","percentage":45.50},{"label":"Non","percentage":54.5}]}]`
	notice := direct
	for _, study := range []*publishedOpinionStudy{&notice, &direct} {
		if err := json.Unmarshal([]byte(tableJSON), &study.Tables); err != nil {
			t.Fatal(err)
		}
	}
	notice.ID, notice.DownloadID, notice.Number = "", "1234", "10412"
	notice.URL, notice.PDFURL = "https://www.commission-des-sondages.fr/medias/fichiers/open/1234", noticePDF
	publication := *direct.Publication
	publication.PDFURL = resultPDF
	notice.Publication = &publication
	notice.Tables[0].QuestionPage, notice.Tables[0].ResultPage = 4, 9
	audited := publishedPollNotice{
		DownloadID: notice.DownloadID, Number: notice.Number, Status: "hors_series",
		URL: "https://www.commission-des-sondages.fr/notices/medias/fichiers/add/1234",
	}
	audited.Audit.Number, audited.Audit.SHA256, audited.Audit.Checked = notice.Number, hash, "2026-12-04"
	audited.Audit.EvidencePages, audited.Audit.OutsideSeries = []int{2, 3, 4}, true
	return notice, direct, audited
}
