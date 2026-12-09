package main

import (
	"net/url"
	"strings"
)

func comparisonURL(ids []string, question, revision string) string {
	selection := url.Values{"c": {strings.Join(ids, ",")}, "question": {question}}
	if revision != "" {
		selection.Set("revision", revision)
	}
	return site + "/comparer/#comparaison?" + selection.Encode()
}

func searchQuestionURL(question string) string {
	return site + "/recherche/#" + url.Values{
		"q-local": {question}, "intention-locale": {"reponse"},
	}.Encode()
}
