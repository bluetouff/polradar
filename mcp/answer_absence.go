package main

// An absence qualifies the requested data in the reviewed document or register.
// It is evidence for an unavailable answer, outside the list of results.
type answerAbsence struct {
	Scope     string `json:"portee"`
	Value     string `json:"valeur"`
	SourceURL string `json:"urlSource"`
}

func (a *documentaryAnswer) citeAbsence(scope, value, source string) {
	if original := answerDocumentURL(source); original != "" {
		a.Absence = &answerAbsence{Scope: scope, Value: value, SourceURL: original}
	}
}
