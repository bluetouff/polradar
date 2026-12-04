package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"slices"
)

const documentPassageLimit = 4

type passageDocument struct{ id, version, person, status string }

func (item answerItem) passageDocument() passageDocument {
	return passageDocument{item.ID, item.Version, item.Person, item.Status}
}

func passageIdentity(item answerItem, p documentPassage) string {
	fields, _ := json.Marshal([]string{item.ID, item.Version, item.Person, item.Status, p.Nature, p.Source.ID, p.Source.URL, p.Source.Passage, p.Source.Publication, p.Source.PublicationYear, p.Text})
	sum := sha256.Sum256(fields)
	return hex.EncodeToString(sum[:16])
}

func mergePassages(target *answerItem, other answerItem) {
	if other.Passage == nil || target.passageDocument() != other.passageDocument() {
		return
	}
	// Copies keep request-specific evidence out of the shared retrieval index.
	retained := slices.Clone(target.Passages)
	if len(retained) == 0 && target.Passage != nil {
		retained = append(retained, *target.Passage)
	}
	for i := range retained {
		retained[i].ID = passageIdentity(*target, retained[i])
	}
	add := func(p documentPassage) {
		p.ID = passageIdentity(*target, p)
		for i := range retained {
			if retained[i].ID != p.ID {
				continue
			}
			refs := slices.Clone(retained[i].References)
			for _, ref := range p.References {
				if !slices.Contains(refs, ref) {
					refs = append(refs, ref)
				}
			}
			retained[i].References = refs
			return
		}
		if len(retained) < documentPassageLimit {
			retained = append(retained, p)
		} else {
			target.ExtraPassages = true
		}
	}
	add(*other.Passage)
	for _, p := range other.Passages {
		add(p)
	}
	target.Passage = &retained[0]
	if len(retained) > 1 {
		target.Passages = retained
	}
	target.ExtraPassages = target.ExtraPassages || other.ExtraPassages
}
