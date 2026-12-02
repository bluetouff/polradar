package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"slices"
	"strconv"
	"strings"
	"testing"
	"unicode/utf8"
)

type publishedMeasureCard struct {
	ID              string `json:"id"`
	Title           string `json:"titre"`
	Author          string `json:"auteur"`
	Candidate       string `json:"candidatureAssociee"`
	CandidateStatus string `json:"statutCandidature"`
	WithdrawnOn     string `json:"dateRetrait"`
	Scope           string `json:"statut"`
	URL             string `json:"url"`
	VersionURL      string `json:"urlVersion"`
}

type publishedMeasureDetail struct {
	publishedMeasureCard
	Revision    int     `json:"revision"`
	Requested   *string `json:"versionDemandee"`
	Status      string  `json:"statutCandidatureActuel"`
	Edition     string  `json:"edition"`
	Description string  `json:"description"`
	Sources     []struct {
		answerSource
		Fact *answerFact `json:"fait"`
	} `json:"sources"`
	Versions []struct {
		ID     string `json:"id"`
		Number int    `json:"numero"`
		URL    string `json:"url"`
	} `json:"versions"`
}

func callPublishedMeasure(h http.Handler, revision, tool string, args, target any) (bool, error) {
	reply := runTool(h, tool, args)
	if reply.Code != http.StatusOK {
		return false, fmt.Errorf("HTTP %d", reply.Code)
	}
	var rpc struct {
		Error  json.RawMessage
		Result struct {
			IsError           bool
			StructuredContent struct {
				Commit   string          `json:"revisionDuSite"`
				Contract int             `json:"versionContrat"`
				Empty    bool            `json:"sansResultat"`
				Data     json.RawMessage `json:"donnees"`
			}
		}
	}
	if err := json.Unmarshal(reply.Body.Bytes(), &rpc); err != nil {
		return false, err
	}
	if rpc.Result.IsError || len(rpc.Error) != 0 {
		return false, errors.New("erreur MCP")
	}
	value := rpc.Result.StructuredContent
	if value.Commit != revision || value.Contract != dataMajor {
		return false, errors.New("édition ou version de contrat incohérente")
	}
	return value.Empty, json.Unmarshal(value.Data, target)
}

func publishedMeasureQuery(text string) string {
	if utf8.RuneCountInString(text) <= maxSearchQueryLength {
		return text
	}
	var query []rune
	for _, word := range strings.Fields(text) {
		next := []rune(word)
		size := len(query) + len(next)
		if len(query) != 0 {
			size++
		}
		if size > maxSearchQueryLength {
			break
		}
		if len(query) != 0 {
			query = append(query, ' ')
		}
		query = append(query, next...)
	}
	return string(query)
}

type publishedMeasureRank struct{ first, ten, twentyFive int }

func (r *publishedMeasureRank) add(rank int) {
	if rank == 1 {
		r.first++
	}
	if rank > 0 && rank <= 10 {
		r.ten++
	}
	if rank > 0 && rank <= 25 {
		r.twentyFive++
	}
}

func TestPublishedMeasureCoverage(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if want := os.Getenv("POLRADAR_TEST_COMMIT"); want != "" && c.commit != want {
		t.Fatalf("édition %s, attendu %s", c.commit, want)
	}
	// Use the registered MCP transport and schemas in memory. Public HTTP
	// rate limits and usage accounting are exercised by their own tests.
	h := protocol(data, &usage{unavailable: true})
	var details, references, referenceCount, archiveChecks, withdrawn, withdrawnChecks int
	var filtered, unfiltered publishedMeasureRank
	byScope := map[string]int{}
	for _, m := range c.Measures {
		byScope[m.Scope]++
		person := c.people[m.Candidate]
		baseURL := site + "/mesures/" + m.ID + "/"
		versionURL := baseURL + "#version-" + strconv.Itoa(m.Revision)
		card := publishedMeasureCard{
			ID: m.ID, Title: m.Title, Author: m.DisplayAuthor, Candidate: m.Candidate,
			CandidateStatus: person.Status, WithdrawnOn: person.WithdrawnOn, Scope: m.Scope,
			URL: baseURL, VersionURL: versionURL,
		}
		versionedCard := card
		versionedCard.URL = versionURL
		var detail publishedMeasureDetail
		empty, err := callPublishedMeasure(h, c.commit, "polradar_measure",
			measureArgs{ID: m.ID, Version: m.Revision, ExpectedRevision: c.commit}, &detail)
		history := c.history[m.ID]
		if err != nil || empty || detail.publishedMeasureCard != versionedCard || detail.Status != person.Status ||
			detail.Edition != m.Edition || detail.Description != m.Description || detail.Revision != m.Revision ||
			len(history) == 0 || len(detail.Versions) != len(history) {
			t.Errorf("%s détail : fiche courante ou versions incohérentes (%v)", m.ID, err)
		} else {
			latest := detail.Versions[len(detail.Versions)-1]
			expected := history[len(history)-1]
			if detail.Requested == nil || *detail.Requested != expected.ID ||
				latest.ID != expected.ID || latest.Number != m.Revision || latest.URL != versionURL {
				t.Errorf("%s détail : identifiant ou lien de la version courante incorrect", m.ID)
			} else {
				details++
			}
		}
		referenceCount += len(m.SourceRefs)
		if len(detail.Sources) != len(m.SourceRefs) {
			t.Errorf("%s sources : %d / %d citations", m.ID, len(detail.Sources), len(m.SourceRefs))
		}
		for i, ref := range m.SourceRefs[:min(len(m.SourceRefs), len(detail.Sources))] {
			doc := c.bySource[ref.SourceID]
			link := doc.URL
			if ref.Fragment != "" {
				original, _, _ := strings.Cut(link, "#")
				link = original + "#" + ref.Fragment
			}
			got := detail.Sources[i]
			if got.ID != ref.SourceID || got.Document != doc.Title || got.URL != link ||
				answerDocumentURL(got.URL) == "" || got.Passage != ref.Locator || got.Consultation != doc.Checked {
				t.Errorf("%s source %d (%s) : document, URL ou passage incorrect", m.ID, i+1, ref.SourceID)
				continue
			}
			if ref.Fact == nil {
				if got.Fact != nil {
					t.Errorf("%s source %d : fait non prévu dans la fiche", m.ID, i+1)
					continue
				}
			} else if f := got.Fact; f == nil || f.SourceID != ref.SourceID || f.URLSource != link ||
				f.Label != ref.Fact.Label || f.Value != ref.Fact.Value || f.ValeurCitable != ref.Fact.Value || f.Basis != ref.Fact.Basis {
				t.Errorf("%s source %d : fait et citation associés incohérents", m.ID, i+1)
				continue
			}
			references++
		}

		search := searchArgs{
			Query: publishedMeasureQuery(m.Title), Candidate: m.Candidate,
			Limit: maxSearchLimit, ExpectedRevision: c.commit,
		}
		if m.Scope == "archive" {
			search.Scope = m.Scope
		}
		rank, first, err := publishedMeasureSearchRank(h, c.commit, search, card)
		if err != nil || rank == 0 {
			t.Errorf("%s recherche filtrée : absent du top %d pour %q, premier résultat %q (%v)",
				m.ID, search.Limit, search.Query, first, err)
		} else if rank > 1 {
			t.Logf("%s recherche filtrée : rang %d derrière %s", m.ID, rank, first)
		}
		filtered.add(rank)
		if m.Scope == "archive" {
			ordinary := search
			ordinary.Scope = ""
			if rank, _, err := publishedMeasureSearchRank(h, c.commit, ordinary, card); rank != 0 || err != nil {
				t.Errorf("%s archive : exclusion de la recherche ordinaire non vérifiée (%v)", m.ID, err)
			} else {
				archiveChecks++
			}
		}
		if person.WithdrawnOn != "" {
			withdrawn++
			active := search
			active.CandidateStatus = "actives"
			if rank, _, err := publishedMeasureSearchRank(h, c.commit, active, card); rank != 0 || err != nil {
				t.Errorf("%s retrait : exclusion du filtre des candidatures actives non vérifiée (%v)", m.ID, err)
			} else {
				withdrawnChecks++
			}
		}

		search.Candidate = ""
		search.Query = publishedMeasureQuery(person.Name + " " + m.Title)
		rank, first, err = publishedMeasureSearchRank(h, c.commit, search, card)
		if rank == 0 || err != nil {
			t.Errorf("%s recherche nom et titre : absent du top %d pour %q, premier résultat %q (%v)",
				m.ID, search.Limit, search.Query, first, err)
		} else if rank > 1 {
			t.Logf("%s recherche nom et titre : rang %d derrière %s", m.ID, rank, first)
		}
		unfiltered.add(rank)
	}
	t.Logf("%s : %d fiches (campagne %d, parti %d, orientation %d, archive %d)",
		c.commit, len(c.Measures), byScope["campagne"], byScope["parti"], byScope["orientation"], byScope["archive"])
	t.Logf("Détail versionné courant %d/%d, références %d/%d, archives exclues par défaut %d/%d",
		details, len(c.Measures), references, referenceCount, archiveChecks, byScope["archive"])
	t.Logf("Fiches de candidatures retirées exclues sous le filtre actives : %d/%d", withdrawnChecks, withdrawn)
	t.Logf("Candidature filtrée + titre : top 1 %d, top 10 %d, top 25 %d / %d",
		filtered.first, filtered.ten, filtered.twentyFive, len(c.Measures))
	t.Logf("Nom + titre dans la requête : top 1 %d, top 10 %d, top 25 %d / %d",
		unfiltered.first, unfiltered.ten, unfiltered.twentyFive, len(c.Measures))
}

func publishedMeasureSearchRank(h http.Handler, revision string, args searchArgs, expected publishedMeasureCard) (int, string, error) {
	var page struct {
		Rows []publishedMeasureCard `json:"resultats"`
	}
	_, err := callPublishedMeasure(h, revision, "polradar_search", args, &page)
	if err != nil {
		return 0, "", err
	}
	if args.Scope == "" && slices.ContainsFunc(page.Rows, func(row publishedMeasureCard) bool {
		return row.Scope == "archive"
	}) {
		return 0, "", errors.New("archive visible sans filtre")
	}
	if args.CandidateStatus == "actives" && slices.ContainsFunc(page.Rows, func(row publishedMeasureCard) bool {
		return row.WithdrawnOn != ""
	}) {
		return 0, "", errors.New("fiche de candidature retirée visible sous le filtre actives")
	}
	first := ""
	if len(page.Rows) != 0 {
		first = page.Rows[0].ID
	}
	for i, row := range page.Rows {
		if row.ID == expected.ID {
			if row != expected {
				return 0, first, errors.New("résultat, attribution ou lien de version incohérent")
			}
			return i + 1, first, nil
		}
	}
	return 0, first, nil
}
