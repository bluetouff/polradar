package main

const measureBatchLimit = 8

type measureBatchEntry struct {
	ID    string `json:"id"`
	State string `json:"etat"`
	Fiche any    `json:"fiche"`
}

func (c *snapshot) measureBatch(a measureArgs) (any, bool, error) {
	if a.ID != "" || a.Version != 0 || len(a.IDs) < 1 || len(a.IDs) > measureBatchLimit {
		return nil, false, errFilter
	}
	entries := make([]measureBatchEntry, 0, len(a.IDs))
	seen := make(map[string]bool, len(a.IDs))
	found := false
	for _, id := range a.IDs {
		if len(id) > 160 || !documentaryNodeID.MatchString(id) || seen[id] {
			return nil, false, errFilter
		}
		seen[id] = true
		fiche, empty, err := c.detail(measureArgs{ID: id, Language: a.Language})
		if err != nil {
			return nil, false, err
		}
		if empty {
			entries = append(entries, measureBatchEntry{ID: id, State: "sans-resultat"})
			continue
		}
		found = true
		entries = append(entries, measureBatchEntry{ID: id, State: "documente", Fiche: fiche})
	}
	return map[string]any{"fiches": entries}, !found, nil
}
