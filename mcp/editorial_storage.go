package main

import (
	"encoding/json"
	"io"
)

// Keep summaries and aliases resident. Positions, their proofs and the
// underlying public schema stay in the published file.
func readDossiers(path string) (*dossiers, error) {
	file, err := openJSONInput(path, dossiersLimit)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	d := &dossiers{path: path, questionSpans: map[string]jsonSpan{}}
	bounded := &io.LimitedReader{R: file, N: dossiersLimit + 1}
	decoder := json.NewDecoder(bounded)
	err = decodeJSONObject(decoder, func(key string) error {
		switch key {
		case "questions":
			return d.indexQuestions(decoder)
		case "votes":
			return decoder.Decode(&d.Votes)
		case "evolutions":
			return decoder.Decode(&d.Evolutions)
		case "digital":
			return decoder.Decode(&d.Digital)
		case "versionDocuments":
			return decoder.Decode(&d.VersionDocuments)
		default:
			return skipCorpusField(decoder)
		}
	})
	if err != nil || bounded.N == 0 || d.Questions == nil || d.Votes == nil || d.Evolutions == nil {
		return nil, invalidCorpus
	}
	d.questionIndex, err = indexAnswerQuestions(d.Questions)
	return d, err
}

func (d *dossiers) indexQuestions(decoder *json.Decoder) error {
	if token, err := decoder.Token(); err != nil || token != json.Delim('[') {
		return invalidCorpus
	}
	d.Questions = []record{}
	var raw json.RawMessage
	for decoder.More() {
		span, err := decodeJSONSpan(decoder, &raw)
		var question struct {
			ID            json.RawMessage
			Title         json.RawMessage
			Theme         json.RawMessage
			URL           json.RawMessage
			AnswerAliases json.RawMessage
		}
		if err != nil || json.Unmarshal(raw, &question) != nil {
			return invalidCorpus
		}
		summary := record{"id": question.ID, "title": question.Title, "theme": question.Theme, "url": question.URL}
		if question.AnswerAliases != nil {
			summary["answerAliases"] = question.AnswerAliases
		}
		id := summary.str("id")
		if _, exists := d.questionSpans[id]; exists || !documentaryNodeID.MatchString(id) {
			return invalidCorpus
		}
		d.questionSpans[id] = span
		d.Questions = append(d.Questions, summary)
	}
	if token, err := decoder.Token(); err != nil || token != json.Delim(']') {
		return invalidCorpus
	}
	return nil
}

func (d *dossiers) questionDocument(id string) (record, error) {
	span, exists := d.questionSpans[id]
	if !exists {
		return nil, nil
	}
	file, err := openJSONInput(d.path, dossiersLimit)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	var question record
	if err := span.read(file, &question); err != nil || question.str("id") != id {
		return nil, invalidCorpus
	}
	return question, nil
}
