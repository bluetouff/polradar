package main

import (
	"encoding/json"
	"strings"
)

// Keep the full edition in polradar_donnees. The answer surfaces only the
// two facets that directly answer the question on retirement conditions.
type answerIndicator struct {
	ID      string                     `json:"id"`
	Author  string                     `json:"auteur"`
	URL     string                     `json:"url"`
	Summary string                     `json:"resume"`
	Limits  string                     `json:"limites"`
	Method  answerIndicatorMethod      `json:"methode"`
	Version string                     `json:"versionId"`
	Terms   []answerIndicatorCondition `json:"conditions"`
}

type answerIndicatorMethod struct {
	ID      string `json:"id"`
	Version int    `json:"version"`
	URL     string `json:"url"`
}

type answerIndicatorCondition struct {
	ID      string                  `json:"id"`
	Label   string                  `json:"label"`
	Text    string                  `json:"text"`
	State   string                  `json:"state"`
	Sources []answerIndicatorSource `json:"sources"`
}

type answerIndicatorSource struct {
	ID            string `json:"id"`
	URL           string `json:"url"`
	Passage       string `json:"passage"`
	Qualification string `json:"qualification"`
	Version       string `json:"version"`
}

// The published schema of polradar_answer closes the indicator object.
// Keep review details in the existing limits field, including for readers
// using a cached schema. The structured edition remains in polradar_donnees.
func indicatorLimits(indicator record) (string, error) {
	var dates, review record
	if raw := indicator["dates"]; raw != nil && json.Unmarshal(raw, &dates) != nil {
		return "", invalidCorpus
	}
	if raw := indicator["review"]; raw != nil && json.Unmarshal(raw, &review) != nil {
		return "", invalidCorpus
	}
	var notes []string
	for _, text := range []string{review.str("message"), indicator.str("caveat"), indicator.str("limits")} {
		if text = strings.TrimSpace(text); text != "" {
			notes = append(notes, text)
		}
	}
	if day := dates.str("reviewedOn"); day != "" {
		notes = append(notes, "Revue du "+day+".")
	}
	return strings.Join(uniqueAnswerEntries(notes), "\n"), nil
}

func (c *snapshot) attachComparisonIndicators(result *documentaryAnswer) error {
	const collection = "indicateurs-documentaires"
	data, err := c.publishedCollection(collection, collections[collection], publicCollectionLimit)
	if err != nil {
		return err
	}
	for _, item := range result.Results {
		for _, indicator := range data.rows {
			var refs record
			if json.Unmarshal(indicator["references"], &refs) != nil {
				return invalidCorpus
			}
			if refs.str("version") == "" || refs.str("author") != item.Author {
				continue
			}
			cited := refs.str("version") == item.Version
			for _, extra := range item.Comparison.Supplements {
				cited = cited || refs.str("version") == extra.Version
			}
			if !cited {
				continue
			}
			limits, err := indicatorLimits(indicator)
			if err != nil {
				return err
			}
			var method answerIndicatorMethod
			var facets []answerIndicatorCondition
			href := answerPageURL(indicator.str("url"))
			if json.Unmarshal(indicator["method"], &method) != nil ||
				json.Unmarshal(indicator["repers"], &facets) != nil || href == "" {
				return invalidCorpus
			}
			readout := answerIndicator{
				ID: indicator.str("id"), Author: item.Author, URL: href,
				Summary: indicator.str("summary"), Limits: limits,
				Method: method, Version: refs.str("version"),
			}
			for _, facet := range facets {
				if facet.ID == "age" || facet.ID == "duree" {
					readout.Terms = append(readout.Terms, facet)
				}
			}
			result.Indicators = append(result.Indicators, readout)
		}
	}
	return nil
}
