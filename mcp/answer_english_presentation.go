package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/url"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
)

const englishEditionPath = "api/presentations-en.json"
const englishEditionLimit = 12 << 20
const englishRetirementPage = "/en/compare/retirement-age/"
const englishMethodPage = "/en/method/"

type englishAnswerPresentation struct {
	Language       string                    `json:"language"`
	FieldLanguage  string                    `json:"fieldLanguage,omitempty" jsonschema:"Language of the generated labels and facts. Original documents and source passages retain their own language."`
	Title          string                    `json:"title"`
	Guidance       string                    `json:"guidance"`
	Items          []englishItemPresentation `json:"items,omitempty"`
	Indicators     []englishIndicator        `json:"indicators,omitempty"`
	Clarifications []englishLink             `json:"clarifications,omitempty"`
	Comparison     []englishLink             `json:"comparison,omitempty"`
	Dossier        *englishLink              `json:"dossier,omitempty"`
}

type englishItemPresentation struct {
	ID        string `json:"id"`
	Version   string `json:"versionId,omitempty"`
	Title     string `json:"title"`
	Summary   string `json:"summary"`
	Review    string `json:"review" jsonschema:"editorial means reviewed; machine means an unreviewed translation."`
	URL       string `json:"url,omitempty"`
	DetailURL string `json:"detailUrl,omitempty"`
}

type englishMeasurePresentation struct {
	Language string `json:"language"`
	englishItemPresentation
}

type englishLawPresentation struct {
	englishItemPresentation
	OriginalTitle   string `json:"originalTitle"`
	OriginalSummary string `json:"originalSummary"`
	SourceID        string `json:"sourceId"`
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

type englishQuestionPresentation struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	URL         string `json:"url"`
	OriginalURL string `json:"originalUrl"`
	Review      string `json:"review"`
}

type englishStory struct {
	Coverage        string `json:"coverage"`
	SearchTerms     string `json:"searchTerms,omitempty"`
	ID              string `json:"id"`
	Title           string `json:"title"`
	Description     string `json:"description"`
	URL             string `json:"url"`
	OriginalURL     string `json:"originalUrl"`
	OriginalVersion string `json:"originalVersion"`
}

type englishEdition struct {
	terms          storyIndex
	policyTerms    storyIndex
	stories        map[string]englishStory
	questions      map[string]englishQuestionPresentation
	questionTitles map[string]string
	policies       map[string]englishItemPresentation
	indicators     map[string]englishIndicator
	law            englishLawPresentation
}

type englishEditionCache struct {
	mu    sync.Mutex
	ready bool
	data  englishEdition
	err   error
}

func (c *snapshot) englishEdition() (englishEdition, error) {
	return c.englishEditionContext(context.Background())
}

func (c *snapshot) englishEditionContext(ctx context.Context) (englishEdition, error) {
	if err := ctx.Err(); err != nil {
		return englishEdition{}, err
	}
	if c.contract.major("presentations-en") != dataMajor {
		return englishEdition{}, nil
	}
	cache := &c.english
	cache.mu.Lock()
	defer cache.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return englishEdition{}, err
	}
	if !cache.ready {
		data, err := c.readEnglishEditionContext(ctx)
		if cancelled := ctx.Err(); cancelled != nil {
			return englishEdition{}, cancelled
		}
		cache.data, cache.err, cache.ready = data, err, true
	}
	return cache.data, cache.err
}

func (c *snapshot) readEnglishEdition() (englishEdition, error) {
	return c.readEnglishEditionContext(context.Background())
}

func (c *snapshot) readEnglishEditionContext(ctx context.Context) (englishEdition, error) {
	var doc struct {
		Version       int                           `json:"version"`
		Language      string                        `json:"language"`
		Commit        string                        `json:"sourceCommit"`
		Policies      []englishItemPresentation     `json:"policies"`
		Questions     []englishQuestionPresentation `json:"questions"`
		Indicators    []englishIndicator            `json:"retirement"`
		Briefs        []englishStory                `json:"briefs"`
		Explainers    []englishStory                `json:"explainers"`
		RetirementLaw struct {
			Record englishLawPresentation `json:"record"`
		} `json:"retirementLaw"`
	}
	if len(c.englishDigest) != sha256.Size*2 {
		return englishEdition{}, invalidCorpus
	}
	f, err := openJSONInput(filepath.Join(c.root, englishEditionPath), englishEditionLimit)
	if err != nil {
		return englishEdition{}, invalidCorpus
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, englishEditionLimit+1))
	if err != nil || len(data) > englishEditionLimit {
		return englishEdition{}, invalidCorpus
	}
	if err := ctx.Err(); err != nil {
		return englishEdition{}, err
	}
	digest := sha256.Sum256(data)
	if hex.EncodeToString(digest[:]) != c.englishDigest ||
		json.Unmarshal(data, &doc) != nil || doc.Commit != c.commit ||
		doc.Version != dataMajor || doc.Language != "en" || len(doc.Policies) == 0 || len(doc.Indicators) == 0 {
		return englishEdition{}, invalidCorpus
	}
	result := englishEdition{
		terms:          make(storyIndex),
		policyTerms:    make(storyIndex),
		stories:        make(map[string]englishStory, len(doc.Explainers)+len(doc.Briefs)),
		questions:      make(map[string]englishQuestionPresentation, len(doc.Questions)),
		questionTitles: make(map[string]string, len(doc.Questions)),
		policies:       make(map[string]englishItemPresentation, len(doc.Policies)),
		indicators:     make(map[string]englishIndicator, len(doc.Indicators)),
		law:            doc.RetirementLaw.Record,
	}
	for _, policy := range doc.Policies {
		if err := ctx.Err(); err != nil {
			return englishEdition{}, err
		}
		if policy.ID == "" || policy.Version == "" || policy.Title == "" || policy.Summary == "" ||
			policy.Review != "editorial" && policy.Review != "machine" || result.policies[policy.Version].ID != "" {
			return englishEdition{}, invalidCorpus
		}
		if policy.URL != "" || policy.DetailURL != "" {
			index, ok := c.byID[policy.ID]
			if !ok || !documentaryNodeID.MatchString(policy.ID) {
				return englishEdition{}, invalidCorpus
			}
			measure := c.Measures[index]
			if policy.Version != measure.ID+"-v"+strconv.Itoa(measure.Revision) {
				return englishEdition{}, invalidCorpus
			}
			if policy.URL != "" {
				slug, prefix := strings.CutPrefix(policy.URL, "/en/candidates/"+measure.Candidate+"/policies/")
				slug, suffix := strings.CutSuffix(slug, "/#"+policy.Version)
				if !prefix || !suffix || !documentaryNodeID.MatchString(slug) || measure.Scope == "archive" {
					return englishEdition{}, invalidCorpus
				}
				policy.URL = site + policy.URL
			}
			if policy.DetailURL != "" {
				if policy.Review != "editorial" || policy.DetailURL != "/en/records/"+measure.ID+"/" {
					return englishEdition{}, invalidCorpus
				}
				policy.DetailURL = site + policy.DetailURL
				// The detail link above binds reviewed text to the current
				// version. Historical translations are for display only.
				result.policyTerms.addText(policy.Version, policy.Title, policy.Summary, "")
			}
		}
		result.policies[policy.Version] = policy
	}
	for _, indicator := range doc.Indicators {
		if err := ctx.Err(); err != nil {
			return englishEdition{}, err
		}
		if indicator.ID == "" || indicator.Version == "" || len(indicator.Conditions) == 0 ||
			indicator.URL == "" || indicator.Method.URL != englishMethodPage+"#pension-criteria" || result.indicators[indicator.Version].ID != "" {
			return englishEdition{}, invalidCorpus
		}
		indicator.URL = site + indicator.URL
		indicator.Method.URL = site + indicator.Method.URL
		result.indicators[indicator.Version] = indicator
	}
	// The signed edition binds each translation to its original. Astro
	// checks explainer versions and marks incomplete brief translations.
	for _, e := range doc.Explainers {
		if err := ctx.Err(); err != nil {
			return englishEdition{}, err
		}
		if len(e.OriginalVersion) != sha256.Size*2 || strings.Trim(e.OriginalVersion, "0123456789abcdef") != "" ||
			e.URL != "/en/explainers/"+e.ID+"/" || e.OriginalURL != "/dossiers/"+e.ID+"/" || !result.addStory(e) {
			return englishEdition{}, invalidCorpus
		}
	}
	for _, e := range doc.Briefs {
		if err := ctx.Err(); err != nil {
			return englishEdition{}, err
		}
		if e.Coverage == "summary" {
			continue
		}
		if e.Coverage != "full" || e.URL != "/en/briefs/"+e.ID+"/" || e.OriginalURL != "/breves/"+e.ID+"/" || !result.addStory(e) {
			return englishEdition{}, invalidCorpus
		}
	}
	for _, q := range doc.Questions {
		if err := ctx.Err(); err != nil {
			return englishEdition{}, err
		}
		key := normalize(q.Title)
		if !documentaryNodeID.MatchString(q.ID) || key == "" || q.Review != "editorial" ||
			q.URL != "/en/questions/"+q.ID+"/" || q.OriginalURL != "/questions/"+q.ID+"/" ||
			result.questions[q.ID].ID != "" {
			return englishEdition{}, invalidCorpus
		}
		if _, exists := result.questionTitles[key]; exists {
			// A repeated title requires a more specific query.
			result.questionTitles[key] = ""
		} else {
			result.questionTitles[key] = q.ID
		}
		q.URL = site + q.URL
		q.OriginalURL = site + q.OriginalURL
		result.questions[q.ID] = q
	}
	return result, nil
}

func (edition englishEdition) addStory(e englishStory) bool {
	id := e.publicID()
	if len(e.SearchTerms) > 32<<10 || !documentaryNodeID.MatchString(e.ID) || strings.TrimSpace(e.Title) == "" ||
		strings.TrimSpace(e.Description) == "" || edition.stories[id].ID != "" {
		return false
	}
	edition.terms.add(e)
	edition.stories[id] = e
	return true
}

func (p *englishAnswerPresentation) retainItems(results []answerItem) {
	if len(p.Items) == 0 {
		return
	}
	ids := make(map[[2]string]bool)
	for _, entry := range results {
		ids[[2]string{entry.ID, entry.Version}] = true
		if entry.Comparison != nil {
			for _, extra := range entry.Comparison.Supplements {
				ids[[2]string{extra.ID, extra.Version}] = true
			}
		}
	}
	p.Items = slices.DeleteFunc(p.Items, func(item englishItemPresentation) bool {
		return !ids[[2]string{item.ID, item.Version}]
	})
}

func (edition englishEdition) attachItems(p *englishAnswerPresentation, results []answerItem) {
	seen := make(map[[2]string]bool)
	add := func(id, version, link string) {
		policy, ok := edition.policies[version]
		key := [2]string{id, version}
		if !ok || seen[key] {
			return
		}
		if id != policy.ID {
			// Catalogue results expose their own public ID. The cited
			// version and fiche URL must agree before using its translation.
			number, found := strings.CutPrefix(version, policy.ID+"-v")
			revision, err := strconv.Atoi(number)
			if id != "mesure-"+policy.ID || !found || err != nil || revision < 1 ||
				link != measureURL(policy.ID, revision) {
				return
			}
			policy.ID = id
		}
		p.Items = append(p.Items, policy)
		seen[key] = true
	}
	for _, item := range results {
		add(item.ID, item.Version, item.URL)
		// A native brief uses its slug, a passage uses the catalogue ID.
		id := item.ID
		if item.Kind == "publication" && item.URL == site+"/breves/"+item.ID+"/" {
			id = "breve-" + item.ID
		}
		key := [2]string{item.ID, item.Version}
		if e, found := edition.stories[id]; found && !seen[key] && e.matches(item) {
			p.Items = append(p.Items, englishItemPresentation{
				ID: item.ID, Title: e.Title, Summary: e.Description, Review: "editorial", URL: site + e.URL,
			})
			seen[key] = true
		}
		if id, ok := strings.CutPrefix(item.ID, "question:"); ok && item.Version == "" {
			if q := edition.questions[id]; q.ID != "" && item.URL == q.OriginalURL {
				p.Items = append(p.Items, englishItemPresentation{
					ID: item.ID, Title: q.Title, Review: q.Review, URL: q.URL,
					Summary: "Read the positions linked to this question and check their original sources.",
				})
			}
		}
		law := edition.law
		if item.Status == "droit-en-vigueur" && item.Version == "" && item.ID == law.ID &&
			item.Title == law.OriginalTitle && item.Summary == law.OriginalSummary &&
			slices.ContainsFunc(item.Sources, func(source answerSource) bool { return source.ID == law.SourceID }) {
			p.Items = append(p.Items, law.englishItemPresentation)
		}
		if item.Comparison != nil {
			for _, extra := range item.Comparison.Supplements {
				add(extra.ID, extra.Version, extra.URL)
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
	result.Presentation.FieldLanguage = result.fieldLanguage
	if !batch {
		edition, err := c.englishEdition()
		if err != nil {
			return nil, false, err
		}
		edition.attachItems(result.Presentation, result.Results)
		path, fragment, _ := strings.Cut(result.Coverage.URL, "#")
		if result.Intent == "territoire" && path == site+"/territoires/" && communeCode.MatchString(strings.TrimPrefix(fragment, "commune=")) {
			result.Presentation.Dossier = &englishLink{"See the municipality and department figures", site + "/en/local-indicators/#" + fragment}
		}
		if local, ok := strings.CutPrefix(path, site+"/questions/"); ok {
			if q := edition.questions[strings.TrimSuffix(local, "/")]; q.ID != "" && path == q.OriginalURL {
				result.Presentation.Title = q.Title
				anchor := ""
				switch {
				case strings.HasPrefix(fragment, "candidat-") && documentaryNodeID.MatchString(fragment):
					anchor = "#candidate-" + strings.TrimPrefix(fragment, "candidat-")
				case strings.HasPrefix(fragment, "revue-") && documentaryNodeID.MatchString(fragment):
					anchor = "#review-" + strings.TrimPrefix(fragment, "revue-")
				case fragment == "couverture":
					anchor = "#coverage"
				}
				result.Presentation.Dossier = &englishLink{"Read this policy dossier in English", q.URL + anchor}
			}
		}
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
