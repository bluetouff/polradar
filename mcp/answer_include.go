package main

import (
	"context"
	"errors"
	"slices"
)

var answerInclusions = []string{"funding", "currentLaw"}

func validAnswerInclude(a answerArgs) bool {
	if len(a.Include) == 0 || len(a.Include) > len(answerInclusions) || a.Offset != 0 || a.Cursor != "" || a.Requests != nil {
		return false
	}
	for i, key := range a.Include {
		if !slices.Contains(answerInclusions, key) || slices.Contains(a.Include[:i], key) {
			return false
		}
	}
	return true
}

func (c *snapshot) answerIncluded(ctx context.Context, args answerArgs, primary documentaryAnswer) (any, bool, error) {
	if primary.Intent == "dossier" {
		return nil, false, errFilter
	}
	result := newDocumentaryAnswer("dossier")
	result.Coverage.Limit = answerBundleItems
	result.Constraints = primary.Constraints
	result.appendBundlePart(bundleClause{kind: primary.Intent}, primary)
	result.Parts[0].ID = "document"
	result.Parts[0].HistoryAt, result.Parts[0].HistoryVersions = primary.HistoryAt, primary.HistoryVersions
	for _, key := range args.Include {
		if err := ctx.Err(); err != nil {
			return nil, false, err
		}
		kind := "financement"
		if key == "currentLaw" {
			kind = "juridique"
		}
		part := newDocumentaryAnswer(kind)
		if len(primary.Results) == 0 {
			part.describe("partiel", "document_non_rattache", "Aucune pièce trouvée ne permet de rattacher ce volet à la demande.")
		} else if key == "funding" {
			if err := c.bundleFunding(&part, bundleClause{}, primary.Results); err != nil {
				if !errors.Is(err, invalidCorpus) {
					return nil, false, err
				}
				part.describe("partiel", "collection_indisponible", "Le registre budgétaire est temporairement indisponible.")
			}
		} else {
			if err := c.includeCurrentLaw(&part, args, primary); err != nil {
				if !errors.Is(err, invalidCorpus) {
					return nil, false, err
				}
				part.describe("partiel", "collection_indisponible", "Les dossiers de droit en vigueur sont temporairement indisponibles.")
			}
		}
		result.appendBundlePart(bundleClause{kind: part.Intent}, part)
		result.Parts[len(result.Parts)-1].ID = kind
	}
	result.finishBundle()
	if args.Language == "en" {
		for i := range result.Parts {
			part := &result.Parts[i]
			part.Presentation = englishPresentation(part.Kind, part.State, part.Reason)
		}
	}
	return finalizeAnswer(result, args.Format)
}

func (c *snapshot) includeCurrentLaw(result *documentaryAnswer, args answerArgs, primary documentaryAnswer) error {
	if !validAnswerDates(args.Question) || len(answerDates(args.Question)) > 0 {
		result.describe("partiel", "date_droit_non_documentee", "Le dossier relie le texte actuel. Il ne reconstitue pas le droit applicable à la date demandée.")
		return nil
	}
	ids := []string{bundleQuestionID(primary.Coverage.URL)}
	for _, item := range primary.Results {
		ids = append(ids, bundleQuestionID(item.URL))
	}
	ids = uniqueAnswerEntries(slices.DeleteFunc(ids, func(id string) bool { return id == "" }))
	if len(ids) == 1 {
		if found, err := c.answerLinkedLaw(result, ids[0]); found || err != nil {
			return err
		}
	}
	result.describe("partiel", "droit_non_rattache", "Indiquez une question documentée pour consulter les textes qui lui sont reliés.")
	return nil
}
