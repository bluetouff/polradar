package main

import (
	"context"
	"errors"
	"time"
)

const answerBatchTimeout = 8 * time.Second

type answerRequest struct {
	ID          string             `json:"id" jsonschema:"Identifiant unique du volet dans cette requête."`
	Question    string             `json:"question" jsonschema:"Question autonome, sans renvoi à un autre volet."`
	Mode        string             `json:"mode,omitempty" jsonschema:"Utilisez recherche pour retrouver des pièces ou ouvrir un identifiant exact."`
	Constraints *answerConstraints `json:"constraints,omitempty"`
	Language    string             `json:"language,omitempty" jsonschema:"en or fr. If omitted, use the batch language."`
}

func (a *answerRequest) UnmarshalJSON(body []byte) error {
	return decodeAnswerObject(body, false, map[string]any{
		"id": &a.ID, "question": &a.Question, "mode": &a.Mode, "constraints": &a.Constraints, "language": &a.Language,
	})
}

func validateAnswerBatch(a answerArgs) error {
	if len(a.Requests) < 2 || len(a.Requests) > answerBundleParts ||
		a.Question != "" || a.Mode != "" || a.Offset != 0 || a.Constraints != nil || a.Cursor != "" ||
		a.Format != "" && a.Format != "court" && a.Format != "dossier" ||
		a.ExpectedRevision != "" && !commitID.MatchString(a.ExpectedRevision) {
		return errFilter
	}
	seen := make(map[string]bool, len(a.Requests))
	for _, part := range a.Requests {
		if len(part.ID) > 40 || !answerConstraintID.MatchString(part.ID) || seen[part.ID] {
			return errFilter
		}
		seen[part.ID] = true
		if err := validateAnswerArgs(answerArgs{Question: part.Question, Mode: part.Mode, Constraints: part.Constraints, Language: part.Language}); err != nil {
			return err
		}
	}
	return nil
}

func (c *snapshot) answerBatch(ctx context.Context, args answerArgs) (any, bool, error) {
	budget, cancel := context.WithTimeout(ctx, answerBatchTimeout)
	defer cancel()
	result := newDocumentaryAnswer("dossier")
	result.Coverage.Limit = answerBundleItems
	for _, request := range args.Requests {
		language := request.Language
		if language == "" {
			language = args.Language
		}
		value, _, err := c.answerContext(budget, answerArgs{
			Question: request.Question, Mode: request.Mode, Constraints: request.Constraints,
			ExpectedRevision: args.ExpectedRevision, Format: args.Format, Language: language,
		})
		if ctx.Err() != nil {
			return nil, false, ctx.Err()
		}
		if errors.Is(err, errRevision) {
			return nil, false, err
		}
		part, ok := value.(documentaryAnswer)
		if !ok {
			part = newDocumentaryAnswer("inconnue")
			switch {
			case errors.Is(err, errFilter):
				part.describe("partiel", "parametre_invalide", "Corrigez la question ou les contraintes de ce volet.")
			case errors.Is(err, context.DeadlineExceeded):
				part.describe("partiel", "delai_depasse", "Réessayez ce volet séparément.")
			default:
				part.describe("partiel", "collection_indisponible", "Les pièces de ce volet sont temporairement indisponibles.")
			}
		}
		if len(part.Results) > answerLimit {
			part.Results = part.Results[:answerLimit]
			part.describe("partiel", "liste_bornee", "Interrogez ce volet séparément pour consulter les autres pièces.")
		}
		result.appendBundlePart(bundleClause{kind: part.Intent}, part)
		volet := &result.Parts[len(result.Parts)-1]
		volet.ID, volet.Constraints = request.ID, part.Constraints
		volet.HistoryAt, volet.HistoryVersions = part.HistoryAt, part.HistoryVersions
		if part.Presentation != nil {
			volet.Presentation = part.Presentation
			volet.Presentation.retainItems(part.Results)
		} else if language == "en" {
			volet.Presentation = englishPresentation(volet.Kind, volet.State, volet.Reason)
		}
	}
	result.finishBundle()
	// The underlying answers have already bound their sources and facts.
	// Cap the supplementary text across all parts as well as within each part.
	if args.Format == "court" {
		result = compactDocumentaryAnswer(result)
	} else {
		boundAnswerPassages(&result, answerSupplementBytes, answerSupplementTotalBytes)
	}
	return result, len(result.Results) == 0, nil
}
