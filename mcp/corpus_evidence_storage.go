package main

import (
	"bytes"
	"encoding/json"
	"slices"
)

// The current card and the historical versions repeat whole passages. Share
// identical immutable values within this snapshot, including each
// citation’s field scope. Different locators or structured facts remain distinct.
func shareVersionEvidence(version, current *measure) {
	if version.Title == current.Title {
		version.Title = current.Title
	}
	if version.Description == current.Description {
		version.Description = current.Description
	}
	if slices.EqualFunc(version.SourceRefs, current.SourceRefs, sameReference) {
		version.SourceRefs = current.SourceRefs
	}
	sameDocumentValues := func(a, b []json.RawMessage) bool {
		return (a == nil) == (b == nil) && slices.EqualFunc(a, b, func(x, y json.RawMessage) bool {
			return bytes.Equal(x, y)
		})
	}
	if sameDocumentValues(version.Metrics, current.Metrics) {
		version.Metrics = current.Metrics
	}
	if sameDocumentValues(version.Amounts, current.Amounts) {
		version.Amounts = current.Amounts
	}
}

func sameReference(a, b reference) bool {
	return a.SourceID == b.SourceID && a.Locator == b.Locator && a.Fragment == b.Fragment &&
		slices.Equal(a.Fields, b.Fields) && (a.Fact == nil && b.Fact == nil ||
		a.Fact != nil && b.Fact != nil && *a.Fact == *b.Fact)
}
