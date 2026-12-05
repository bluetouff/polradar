package main

import (
	"context"
	"encoding/json"
	"errors"
	"regexp"
	"slices"
)

const dataBatchLimit = 8
const dataBatchPayloadLimit = maxOutput - (8 << 10)

var dataReadID = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._:-]*$`)
var dataEvidenceID = regexp.MustCompile(`^(?:affirmation|passage)-[a-f0-9]{32}$`)
var errReadEvidenceNotLocated = errors.New("Preuve non localisée sur cette version.")

type dataRead struct {
	Collection string `json:"collection" jsonschema:"Collection publique, ou catalogue, mesures, preuves."`
	ID         string `json:"id" jsonschema:"Identifiant public exact. Pour preuves, utiliser l’identifiant de la fiche porteuse."`
	Version    int    `json:"version,omitempty" jsonschema:"Numéro historique pour mesures ou preuves. Omettre pour la version courante."`
	EvidenceID string `json:"evidenceId,omitempty" jsonschema:"Pour preuves uniquement : identifiant affirmationId ou identifiant de passage déjà obtenu sur cette fiche et cette version."`
}

type dataReadResult struct {
	dataRead
	State       string `json:"etat"`
	Reason      string `json:"motif,omitempty"`
	Publication any    `json:"publication"`
}

func validateDataRead(r dataRead) bool {
	if r.ID == "" || len(r.ID) > collectionIDLimit(r.Collection) || !dataReadID.MatchString(r.ID) || r.Version < 0 || r.Version > answerConstraintVersionLimit {
		return false
	}
	if r.EvidenceID != "" && (r.Collection != "preuves" || !dataEvidenceID.MatchString(r.EvidenceID)) {
		return false
	}
	switch r.Collection {
	case "mesures", "preuves":
		return documentaryNodeID.MatchString(r.ID)
	case "catalogue":
		return r.Version == 0 && documentaryNodeID.MatchString(r.ID)
	}
	_, exists := collections[r.Collection]
	return exists && r.Version == 0
}

func (c *snapshot) publicDataContext(ctx context.Context, args dataArgs) (any, bool, error) {
	if args.Reads == nil {
		return c.publicData(args)
	}
	if err := c.checkRevision(args.ExpectedRevision); err != nil {
		return nil, false, err
	}
	if len(args.Reads) < 2 || len(args.Reads) > dataBatchLimit || args.Collection != "" ||
		args.RelationType != "" || args.ID != "" || args.Offset != 0 || args.Query != "" || args.Periode != "" || args.hasActFilters() {
		return nil, false, errFilter
	}
	seen := make(map[dataRead]bool, len(args.Reads))
	for _, r := range args.Reads {
		if seen[r] || !validateDataRead(r) {
			return nil, false, errFilter
		}
		seen[r] = true
	}
	budget, cancel := context.WithTimeout(ctx, answerBatchTimeout)
	defer cancel()
	rows := make([]dataReadResult, 0, len(args.Reads))
	remaining, hasData := dataBatchPayloadLimit, false
	for _, request := range args.Reads {
		row := c.readOnePublication(budget, request)
		if err := ctx.Err(); err != nil {
			return nil, false, err
		}
		if row.Reason == "revision_changee" {
			return nil, false, errRevision
		}
		if row.Publication != nil {
			payload, err := json.Marshal(row.Publication)
			if err != nil || len(payload) > remaining {
				row.State, row.Reason, row.Publication = "partiel", "reponse_bornee", nil
			} else {
				remaining -= len(payload)
				hasData = true
			}
		}
		rows = append(rows, row)
	}
	return map[string]any{"lectures": rows}, !hasData, nil
}

func (c *snapshot) readOnePublication(ctx context.Context, request dataRead) dataReadResult {
	row := dataReadResult{dataRead: request}
	if ctx.Err() != nil {
		row.State, row.Reason = "partiel", "delai_depasse"
		return row
	}
	var publication any
	var missing bool
	var err error
	switch request.Collection {
	case "mesures":
		publication, missing, err = c.detail(measureArgs{ID: request.ID, Version: request.Version})
	case "preuves":
		publication, missing, err = c.readMeasureProofs(ctx, request.ID, request.Version, request.EvidenceID)
	case "catalogue":
		key, exact := c.catalogueQuestion(request.ID)
		if !exact {
			missing = true
			break
		}
		var result documentaryAnswer
		result, err = c.discoverDocumentPage(ctx, request.ID, key, true, 0)
		missing = len(result.Results) == 0
		if !missing && err == nil {
			publication, _, err = finalizeAnswer(result, "court")
		}
	default:
		publication, missing, err = c.publicData(dataArgs{Collection: request.Collection, ID: request.ID})
	}
	switch {
	case errors.Is(err, errRevision):
		row.State, row.Reason = "partiel", "revision_changee"
	case errors.Is(err, errReadEvidenceNotLocated):
		row.State, row.Reason = "partiel", "preuve_non_localisee"
	case errors.Is(err, context.DeadlineExceeded):
		row.State, row.Reason = "partiel", "delai_depasse"
	case err != nil:
		row.State, row.Reason = "partiel", "collection_indisponible"
	case missing:
		row.State = "sans-resultat"
	default:
		row.State, row.Publication = "documente", publication
	}
	return row
}

func selectReadEvidence(item answerItem, id string) (answerItem, bool) {
	passages := slices.Clone(item.Passages)
	if item.Passage != nil {
		passages = append([]documentPassage{*item.Passage}, passages...)
	}
	keepPassage := func(p documentPassage) bool {
		return p.ID == id || slices.Contains(p.ClaimIDs, id)
	}
	kept := slices.DeleteFunc(passages, func(p documentPassage) bool { return !keepPassage(p) })
	if len(kept) == 0 {
		return answerItem{}, false
	}
	item.Passage, item.Passages = &kept[0], kept[1:]
	item.Facts = slices.DeleteFunc(slices.Clone(item.Facts), func(f answerFact) bool {
		return f.ClaimID != id && !slices.ContainsFunc(kept, func(p documentPassage) bool { return p.ID == id && passageMatchesFact(p, f) })
	})
	item.Sources = []answerSource{}
	for _, passage := range kept {
		item.addSource(passage.Source)
	}
	item.Summary, item.PassagesTruncated = "", false
	return item, true
}

func (c *snapshot) readMeasureProofs(ctx context.Context, id string, number int, evidenceID string) (any, bool, error) {
	index, ok := c.byID[id]
	if !ok {
		return nil, true, nil
	}
	m := c.Measures[index]
	if number != 0 && number != m.Revision {
		versions := c.history[m.ID]
		pos := slices.IndexFunc(versions, func(v edition) bool { return v.Number == number })
		if pos < 0 {
			return nil, true, nil
		}
		m = c.versionMeasure(m, versions[pos])
	}
	item := c.measureAnswer(m)
	if evidenceID != "" {
		var err error
		item, err = c.locateReadEvidence(ctx, m, item, evidenceID)
		if err != nil {
			return nil, false, err
		}
	} else {
		c.attachMeasurePassages(&item, m, "présentation intitulé bénéficiaires calendrier financement")
	}
	result := newDocumentaryAnswer("source")
	result.Results = append(result.Results, item)
	result.finish(1, "Fiche et passages rattachés à la version demandée.")
	if evidenceID == "" {
		if err := c.answerLocatedPassages(ctx, &result, ""); err != nil {
			return nil, false, err
		}
	}
	return finalizeAnswer(result, "dossier")
}

func (c *snapshot) locateReadEvidence(ctx context.Context, m measure, item answerItem, evidenceID string) (answerItem, error) {
	item.Facts = slices.Clone(item.Facts)
	var selected answerItem
	match := func(p documentPassage) bool {
		p.ID = stableAnswerID("passage-", indexedPassageIdentity(item, p))
		linkPassageClaims(&item, &p)
		item.Passage = &p
		var found bool
		selected, found = selectReadEvidence(item, evidenceID)
		return found
	}
	for _, candidate := range c.measurePassageCandidates(item, m, "", true) {
		if err := ctx.Err(); err != nil {
			return answerItem{}, err
		}
		if match(candidate.passage) {
			return selected, nil
		}
	}
	if c.passagesDigest == "" {
		return answerItem{}, errReadEvidenceNotLocated
	}
	found := false
	err := c.retrieval.withIndex(ctx, c, func(index *retrievalIndex) {
		for _, pos := range index.passages["mesure-"+m.ID] {
			if ctx.Err() != nil {
				return
			}
			row := index.items[pos].item
			p := row.Passage
			if p == nil || row.Version != item.Version || row.Person != item.Person || row.Author != item.Author || row.Status != item.Status {
				continue
			}
			if slices.ContainsFunc(m.SourceRefs, func(ref reference) bool { return ref.SourceID == p.Source.ID && ref.Locator == p.Source.Passage }) && match(*p) {
				found = true
				return
			}
		}
	})
	if err != nil {
		return answerItem{}, err
	}
	if !found {
		return answerItem{}, errReadEvidenceNotLocated
	}
	return selected, nil
}
