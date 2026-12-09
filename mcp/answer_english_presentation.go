package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/url"
	"path/filepath"
	"slices"
	"strings"
	"sync"
)

const englishEditionPath = "api/presentations-en.json"
const englishRetirementPage = "/en/compare/retirement-age/"
const englishMethodPage = "/en/method/"

type englishAnswerPresentation struct {
	Language       string                      `json:"language"`
	Title          string                      `json:"title"`
	Guidance       string                      `json:"guidance"`
	Items          []englishPolicyPresentation `json:"items,omitempty"`
	Indicators     []englishIndicator          `json:"indicators,omitempty"`
	Clarifications []englishLink               `json:"clarifications,omitempty"`
	Comparison     []englishLink               `json:"comparison,omitempty"`
}

type englishPolicyPresentation struct {
	ID      string `json:"id"`
	Version string `json:"versionId"`
	Title   string `json:"title"`
	Summary string `json:"summary"`
	Review  string `json:"review" jsonschema:"editorial means reviewed; machine means an unreviewed translation."`
}

type englishIndicator struct {
	ID          string                      `json:"id"`
	Version     string                      `json:"versionId"`
	Author      string                      `json:"author"`
	URL         string                      `json:"url"`
	Summary     string                      `json:"summary"`
	Limits      string                      `json:"limits"`
	Numerator   int                         `json:"numerator"`
	Denominator *int                        `json:"denominator"`
	Method      answerIndicatorMethod       `json:"method"`
	Conditions  []englishIndicatorCondition `json:"conditions"`
}

type englishIndicatorCondition struct {
	ID         string                  `json:"id"`
	Label      string                  `json:"label"`
	Criterion  string                  `json:"criterion"`
	State      string                  `json:"state"`
	StateLabel string                  `json:"stateLabel"`
	Text       string                  `json:"text"`
	Sources    []answerIndicatorSource `json:"sources"`
}

type englishLink struct {
	Label string `json:"label"`
	URL   string `json:"url"`
}

type englishEdition struct {
	policies   map[string]englishPolicyPresentation
	indicators map[string]englishIndicator
}

type englishEditionCache struct {
	once sync.Once
	data englishEdition
	err  error
}

func (c *snapshot) englishEdition() (englishEdition, error) {
	if c.contract.major("presentations-en") != dataMajor {
		return englishEdition{}, nil
	}
	cache := &c.english
	cache.once.Do(func() {
		cache.data, cache.err = c.readEnglishEdition()
	})
	return cache.data, cache.err
}

func (c *snapshot) readEnglishEdition() (englishEdition, error) {
	var doc struct {
		Version    int                         `json:"version"`
		Language   string                      `json:"language"`
		Commit     string                      `json:"sourceCommit"`
		Policies   []englishPolicyPresentation `json:"policies"`
		Indicators []englishIndicator          `json:"retirement"`
	}
	if len(c.englishDigest) != sha256.Size*2 {
		return englishEdition{}, invalidCorpus
	}
	f, err := openJSONInput(filepath.Join(c.root, englishEditionPath), corpusLimit)
	if err != nil {
		return englishEdition{}, invalidCorpus
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, corpusLimit+1))
	if err != nil || len(data) > corpusLimit {
		return englishEdition{}, invalidCorpus
	}
	digest := sha256.Sum256(data)
	if hex.EncodeToString(digest[:]) != c.englishDigest ||
		json.Unmarshal(data, &doc) != nil || doc.Commit != c.commit ||
		doc.Version != dataMajor || doc.Language != "en" || len(doc.Policies) == 0 || len(doc.Indicators) == 0 {
		return englishEdition{}, invalidCorpus
	}
	result := englishEdition{
		policies:   make(map[string]englishPolicyPresentation, len(doc.Policies)),
		indicators: make(map[string]englishIndicator, len(doc.Indicators)),
	}
	for _, policy := range doc.Policies {
		if policy.ID == "" || policy.Version == "" || policy.Title == "" || policy.Summary == "" ||
			policy.Review != "editorial" && policy.Review != "machine" || result.policies[policy.Version].ID != "" {
			return englishEdition{}, invalidCorpus
		}
		result.policies[policy.Version] = policy
	}
	for _, indicator := range doc.Indicators {
		if indicator.ID == "" || indicator.Version == "" || len(indicator.Conditions) == 0 ||
			indicator.URL == "" || indicator.Method.URL != englishMethodPage+"#pension-criteria" || result.indicators[indicator.Version].ID != "" {
			return englishEdition{}, invalidCorpus
		}
		indicator.URL = site + indicator.URL
		indicator.Method.URL = site + indicator.Method.URL
		result.indicators[indicator.Version] = indicator
	}
	return result, nil
}

func (p *englishAnswerPresentation) retainItems(results []answerItem) {
	if len(p.Items) == 0 {
		return
	}
	versions := make(map[string]bool)
	for _, entry := range results {
		versions[entry.Version] = true
		if entry.Comparison != nil {
			for _, extra := range entry.Comparison.Supplements {
				versions[extra.Version] = true
			}
		}
	}
	p.Items = slices.DeleteFunc(p.Items, func(item englishPolicyPresentation) bool {
		return !versions[item.Version]
	})
}

func (edition englishEdition) attachItems(p *englishAnswerPresentation, results []answerItem) {
	seen := make(map[string]bool)
	add := func(id, version string) {
		if policy, ok := edition.policies[version]; ok && policy.ID == id && !seen[version] {
			p.Items = append(p.Items, policy)
			seen[version] = true
		}
	}
	for _, item := range results {
		add(item.ID, item.Version)
		if item.Comparison != nil {
			for _, extra := range item.Comparison.Supplements {
				add(extra.ID, extra.Version)
			}
		}
	}
}

func englishQuestionURL(question string) string {
	return site + "/en/search/#" + url.Values{"q-local": {question}}.Encode()
}

func attachEnglishLinks(answer documentaryAnswer, p *englishAnswerPresentation, revision string) {
	if len(answer.Clarifications) == 2 &&
		answer.Clarifications[0].URL == searchQuestionURL("Quelles propositions sur l’électricité nucléaire ?") &&
		answer.Clarifications[1].URL == searchQuestionURL("Quelles propositions sur la dissuasion nucléaire ?") {
		p.Title = "Proposals on nuclear policy"
		p.Guidance = "The search found both electricity generation and military deterrence. Choose the subject you want to explore."
		p.Clarifications = []englishLink{
			{"Nuclear power", englishQuestionURL("What are the proposals on nuclear power?")},
			{"Nuclear deterrence", englishQuestionURL("What are the proposals on nuclear deterrence?")},
		}
	}
	if len(p.Indicators) != 0 && strings.HasPrefix(answer.Coverage.URL, site+"/questions/retraites-conditions-depart/") {
		p.Title = "Retirement age and contribution rules"
		if len(p.Indicators) == 2 {
			p.Comparison = []englishLink{
				{"Compare the five pension criteria", site + englishRetirementPage},
				{"Open this edition of the comparison", site + englishRetirementPage + "#revision=" + revision},
			}
		}
	}
}

func (c *snapshot) presentAnswer(value any, empty bool, err error, language string, batch bool) (any, bool, error) {
	result, ok := value.(documentaryAnswer)
	if !ok || err != nil || language != "en" {
		return value, empty, err
	}
	result.Presentation = englishPresentation(result.Intent, result.State, result.Reason)
	if !batch {
		edition, err := c.englishEdition()
		if err != nil {
			return nil, false, err
		}
		edition.attachItems(result.Presentation, result.Results)
		for _, indicator := range result.Indicators {
			if copy, ok := edition.indicators[indicator.Version]; ok && copy.ID == indicator.ID {
				result.Presentation.Indicators = append(result.Presentation.Indicators, copy)
			}
		}
		attachEnglishLinks(result, result.Presentation, c.commit)
	}
	for i := range result.Parts {
		part := &result.Parts[i]
		if part.ID == "" {
			part.Presentation = englishPresentation(part.Kind, part.State, part.Reason)
		}
	}
	return result, empty, nil
}
