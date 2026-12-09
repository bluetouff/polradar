package main

import "encoding/json"

// Keep the full edition in polradar_donnees. The answer surfaces only the
// two facets that directly answer the question on retirement conditions.
type answerIndicator struct {
	ID      string   `json:"id"`
	Author  string   `json:"auteur"`
	URL     string   `json:"url"`
	Summary string   `json:"resume"`
	Limits  string   `json:"limites"`
	Method  record   `json:"methode"`
	Version string   `json:"versionId"`
	Terms   []record `json:"conditions"`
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
			var method record
			var facets []record
			href := answerPageURL(indicator.str("url"))
			if json.Unmarshal(indicator["method"], &method) != nil ||
				json.Unmarshal(indicator["repers"], &facets) != nil || href == "" {
				return invalidCorpus
			}
			readout := answerIndicator{
				ID: indicator.str("id"), Author: item.Author, URL: href,
				Summary: indicator.str("summary"), Limits: indicator.str("limits"),
				Method: method, Version: refs.str("version"),
			}
			for _, facet := range facets {
				if key := facet.str("id"); key == "age" || key == "duree" {
					readout.Terms = append(readout.Terms, facet)
				}
			}
			result.Indicators = append(result.Indicators, readout)
		}
	}
	return nil
}
