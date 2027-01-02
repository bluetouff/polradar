package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
)

const site = "https://polradar.fr"

var invalidCorpus = errors.New("Le corpus publié est indisponible.")
var commitID = regexp.MustCompile("^[0-9a-f]{40}$")

type biographicalFact struct {
	Text      string    `json:"text"`
	Reference reference `json:"reference"`
}

type candidate struct {
	ID           string             `json:"id"`
	Name         string             `json:"name"`
	Party        string             `json:"party"`
	Status       string             `json:"status"`
	StatusSource string             `json:"statusSource"`
	WithdrawnOn  string             `json:"withdrawnOn,omitempty"`
	Biography    []biographicalFact `json:"biography,omitempty"`
}
type theme struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}
type source struct {
	ID                   string  `json:"id"`
	Kind                 string  `json:"kind"`
	Title                string  `json:"title"`
	Publisher            string  `json:"publisher,omitempty"`
	URL                  string  `json:"url"`
	Published            *string `json:"published"`
	PublishedYear        *string `json:"publishedYear"`
	PublicationReference *string `json:"publicationReference,omitempty"`
	Checked              string  `json:"checked"`
}
type reference struct {
	Fields   []string             `json:"fields,omitempty"`
	SourceID string               `json:"sourceId"`
	Locator  string               `json:"locator"`
	Fragment string               `json:"fragment,omitempty"`
	Fact     *sourceReferenceFact `json:"fact,omitempty"`
}

type sourceReferenceFact struct {
	Label, Value, Basis, Subject string
	Unit, Period, Condition      string
}

func (ref reference) documentedFact(link string) *answerFact {
	fact := ref.Fact
	if fact == nil || fact.Label == "" || fact.Value == "" || ref.SourceID == "" || ref.Locator == "" || answerDocumentURL(link) == "" {
		return nil
	}
	result := &answerFact{
		Label: fact.Label, Value: fact.Value, Basis: fact.Basis, Unit: fact.Unit, Period: fact.Period, Condition: fact.Condition,
		SourceID: ref.SourceID, SourcePassage: ref.Locator, ValeurCitable: fact.Value, URLSource: link,
	}
	if result.Unit != "" {
		result.ValeurCitable = answerCitationValue(*result)
	}
	return result
}

type documentAuthor struct {
	Author  string `json:"author"`
	Locator string `json:"locator"`
}

type measure struct {
	ID              string            `json:"id"`
	Title           string            `json:"title"`
	Description     string            `json:"description"`
	Candidate       string            `json:"candidate"`
	DisplayAuthor   string            `json:"displayAuthor"`
	Theme           string            `json:"theme"`
	SecondaryThemes []string          `json:"secondaryThemes,omitempty"`
	DiscoveryTerms  []string          `json:"discoveryTerms,omitempty"`
	DigitalTopic    string            `json:"digitalTopic,omitempty"`
	Scope           string            `json:"scope"`
	Edition         string            `json:"edition"`
	Checked         string            `json:"checked"`
	Revision        int               `json:"revision"`
	SourceRefs      []reference       `json:"sourceRefs"`
	Metrics         []json.RawMessage `json:"metrics"`
	Amounts         []json.RawMessage `json:"amounts"`
	Beneficiaries   *string           `json:"beneficiaries"`
	Timing          *string           `json:"timing"`
	Financing       *string           `json:"financing"`
	BudgetEntryIDs  []string          `json:"budgetEntryIds"`
	VoteCaseIDs     []string          `json:"voteCaseIds"`
	EvolutionIDs    []string          `json:"evolutionIds"`
}
type edition struct {
	ID        string  `json:"id"`
	MeasureID string  `json:"measureId"`
	Number    int     `json:"number"`
	Kind      string  `json:"kind"`
	Observed  string  `json:"observedOn"`
	Recorded  *string `json:"recordedAt"`
	Summary   string  `json:"summary"`
	Author    string  `json:"displayAuthor"`
	Snapshot  measure `json:"snapshot"`
}
type catalog struct {
	Meta struct {
		Updated string `json:"corpusUpdated"`
		Edition string `json:"edition"`
	} `json:"meta"`
	Candidates      []candidate
	Themes          []theme
	SearchThemes    []theme `json:"searchThemes,omitempty"`
	Sources         []source
	DocumentAuthors map[string]documentAuthor `json:"documentAuthors,omitempty"`
	Measures        []measure
	Versions        []edition
	Polls           []record
}
type snapshot struct {
	cancelPreload context.CancelFunc

	contract     *dataContract
	extraMu      sync.Mutex
	readersMu    sync.Mutex
	readers      int
	readersDone  chan struct{}
	publications publicationCache
	english      englishEditionCache
	editorial    *dossiers
	territorial  *territories
	parliament   parliamentCache
	archives     archivesCache
	proofs       *documentaryGraph
	lexical      []lexicalRecord
	searchIndex  lexicalIndex
	retrieval    retrievalCache
	pollNotices  *pollNoticeCatalogue
	reading      *readingDocument
	memory       *radarMemory
	evolutions   *radarEvolutions
	verification map[string]verification
	analysis     *analysisDocument
	explorer     *explorerData
	pollPassages *pollPassageRegistry
	catalog
	answerCursorSecret                                        *cursorSigningKey
	commit                                                    string
	root                                                      string
	corpusDigest, compiledRetrievalDigest, publicSearchDigest string
	englishDigest                                             string
	passagesDigest                                            string
	byID                                                      map[string]int
	bySource                                                  map[string]source
	people                                                    map[string]candidate
	history                                                   map[string][]edition
}
type store struct {
	root               string
	build              bool
	onLoad             func(context.Context, *snapshot)
	preloadContext     context.Context
	answerCursorSecret *cursorSigningKey
	init               sync.Once
	loadSlot           chan struct{}
	current            *snapshot
	release            string
}

func readData(path string, limit int64, dest any) error {
	f, err := os.Open(path)
	if err != nil {
		return invalidCorpus
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil || !st.Mode().IsRegular() || st.Size() > limit {
		return invalidCorpus
	}
	data, err := io.ReadAll(io.LimitReader(f, limit+1))
	if err != nil || int64(len(data)) > limit || json.Unmarshal(data, dest) != nil {
		return invalidCorpus
	}
	return nil
}

var accents = strings.NewReplacer("é", "e", "è", "e", "ê", "e", "ë", "e", "à", "a", "â", "a", "ä", "a", "ï", "i", "î", "i", "ô", "o", "ö", "o", "û", "u", "ü", "u", "ù", "u", "ç", "c", "œ", "oe", "æ", "ae", "’", " ")

func normalize(s string) string {
	return strings.Join(strings.FieldsFunc(accents.Replace(strings.ToLower(s)), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) }), " ")
}

func (s *store) load() (*snapshot, error) {
	return s.loadContext(context.Background())
}

func (s *store) loadContext(ctx context.Context) (*snapshot, error) {
	return s.loadSnapshot(ctx, false)
}

func (s *store) borrow(ctx context.Context) (*snapshot, func(), error) {
	c, err := s.loadSnapshot(ctx, true)
	if err != nil {
		return nil, nil, err
	}
	return c, c.releaseReader, nil
}

func (c *snapshot) holdReader() {
	c.readersMu.Lock()
	defer c.readersMu.Unlock()
	if c.readers == 0 {
		c.readersDone = make(chan struct{})
	}
	c.readers++
}

func (c *snapshot) releaseReader() {
	c.readersMu.Lock()
	defer c.readersMu.Unlock()
	c.readers--
	if c.readers == 0 {
		close(c.readersDone)
		c.readersDone = nil
	}
}

func (s *store) loadSnapshot(ctx context.Context, borrow bool) (result *snapshot, err error) {
	s.init.Do(func() { s.loadSlot = make(chan struct{}, 1) })
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case s.loadSlot <- struct{}{}:
		defer func() { <-s.loadSlot }()
	}
	if borrow {
		defer func() {
			if result != nil {
				result.holdReader()
			}
		}()
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	// The site's deployer atomically swaps a symlink between immutable, validated releases.
	root, err := filepath.EvalSymlinks(s.root)
	if err != nil {
		return nil, invalidCorpus
	}
	var marker struct {
		Commit            string            `json:"sourceCommit"`
		SHA256            map[string]string `json:"sha256"`
		English           map[string]string `json:"english"`
		CompiledRetrieval string            `json:"retrievalIndexSHA256"`
		Passages          string            `json:"passagesSHA256"`
	}
	if err := readData(filepath.Join(root, "build.json"), 4096, &marker); err != nil || !commitID.MatchString(marker.Commit) {
		return nil, invalidCorpus
	}
	if s.current != nil && root == s.release && s.current.commit == marker.Commit && !s.current.retrieval.isRetired() {
		return s.current, nil
	}
	c := &snapshot{commit: marker.Commit, root: root, corpusDigest: marker.SHA256[corpusExport],
		answerCursorSecret:      s.answerCursorSecret,
		passagesDigest:          marker.Passages,
		publicSearchDigest:      marker.SHA256[publicSearchPath],
		englishDigest:           marker.English[englishEditionPath],
		compiledRetrievalDigest: marker.CompiledRetrieval, byID: map[string]int{}, bySource: map[string]source{}}
	c.contract, err = loadContract(root)
	if err != nil {
		return nil, err
	}
	if err := c.contract.check("corpus"); err != nil {
		return nil, err
	}
	if c.corpusDigest == "" {
		// Old releases lack a hash. Validate their bounded catalogue first.
		if err := s.fillSnapshot(c); err != nil {
			return nil, err
		}
	}
	reusedCatalog := false
	if s.current != nil {
		if c.corpusDigest != "" && verifyCatalog(root, c.commit, c.corpusDigest) != nil {
			return nil, invalidCorpus
		}
		s.current.readersMu.Lock()
		done := s.current.readersDone
		s.current.readersMu.Unlock()
		if done != nil {
			select {
			case <-done:
			case <-ctx.Done():
				return nil, ctx.Err()
			}
		}
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		// Only obsolete background work is cancelled. Borrowed requests drained above.
		if s.current.cancelPreload != nil {
			s.current.cancelPreload()
		}
		if err := s.current.retrieval.retire(ctx); err != nil {
			return nil, err
		}
		// The digest check above validated the new file and its transport manifest.
		// Share only data built from those identical bytes, never edition caches.
		if c.corpusDigest != "" && c.corpusDigest == s.current.corpusDigest {
			c.reuseCatalog(s.current)
			reusedCatalog = true
		}
		// The signed release is immutable and rollback reopens it from disk.
		// Drop the store's old snapshot before decoding the next catalogue.
		s.release, s.current = "", nil
		runtime.GC()
	}
	if c.corpusDigest != "" && !reusedCatalog {
		if err := s.fillSnapshot(c); err != nil {
			return nil, err
		}
	}
	// These notices are bound to the edition, even if the core catalogue is identical.
	c.pollNotices = readPollNoticeCatalogue(c.root, c.commit)
	c.pollPassages = pollSourcePassages
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	s.release, s.current = root, c
	if s.onLoad != nil && c.compiledRetrievalDigest != "" {
		preload, cancel := context.WithCancel(s.preloadContext)
		c.cancelPreload = cancel
		go func() {
			defer cancel()
			s.onLoad(preload, c)
		}()
	}
	return c, nil
}

// These fields are initialized by fillSnapshot and remain immutable while served.
func (c *snapshot) reuseCatalog(previous *snapshot) {
	c.catalog = previous.catalog
	c.byID = previous.byID
	c.bySource = previous.bySource
	c.people = previous.people
	c.history = previous.history
	c.lexical = previous.lexical
	c.searchIndex = previous.searchIndex
}

func (s *store) fillSnapshot(c *snapshot) error {
	read := readCatalog
	if s.build {
		read = readBuildCatalog
	}
	if err := read(c.root, c.commit, c.corpusDigest, &c.catalog); err != nil {
		return invalidCorpus
	}
	if _, err := time.Parse(time.DateOnly, c.Meta.Updated); err != nil || len(c.Measures) == 0 || len(c.Candidates) == 0 || len(c.Sources) == 0 {
		return invalidCorpus
	}
	for _, v := range c.Sources {
		c.bySource[v.ID] = v
	}
	names := map[string]string{}
	c.people = make(map[string]candidate, len(c.Candidates))
	for _, v := range c.Candidates {
		names[v.ID] = v.Name
		c.people[v.ID] = v
	}
	themes := map[string]string{}
	for _, v := range c.Themes {
		themes[v.ID] = v.Label
	}
	searchThemes := make(map[string]string, len(c.SearchThemes))
	for _, v := range c.SearchThemes {
		if v.ID == "" || v.Label == "" || searchThemes[v.ID] != "" {
			return invalidCorpus
		}
		searchThemes[v.ID] = v.Label
	}
	sort.Slice(c.Measures, func(i, j int) bool { return c.Measures[i].ID < c.Measures[j].ID })
	c.lexical = make([]lexicalRecord, len(c.Measures))
	c.searchIndex = newLexicalIndex()
	for i := range c.Measures {
		m := &c.Measures[i]
		if _, exists := c.byID[m.ID]; exists || m.ID == "" || m.DisplayAuthor == "" || names[m.Candidate] == "" || themes[m.Theme] == "" || len(m.SourceRefs) == 0 {
			return invalidCorpus
		}
		for j := range m.SourceRefs {
			ref := &m.SourceRefs[j]
			source, ok := c.bySource[ref.SourceID]
			if !ok {
				return invalidCorpus
			}
			ref.SourceID = source.ID
		}
		seenThemes := map[string]bool{m.Theme: true}
		for _, secondary := range m.SecondaryThemes {
			if searchThemes[secondary] == "" || seenThemes[secondary] {
				return invalidCorpus
			}
			seenThemes[secondary] = true
		}
		c.byID[m.ID] = i
		c.lexical[i] = indexRecord(*m, names[m.Candidate], themes[m.Theme])
		c.searchIndex.add(uint32(i), c.lexical[i], *m, c.people[m.Candidate].WithdrawnOn != "")
	}
	c.searchIndex.terms = slices.Sorted(maps.Keys(c.searchIndex.postings))
	for i := range c.Versions {
		v := &c.Versions[i]
		at, ok := c.byID[v.MeasureID]
		if !ok || v.Number < 1 || len(v.Snapshot.SourceRefs) == 0 {
			return invalidCorpus
		}
		current := &c.Measures[at]
		v.MeasureID = current.ID
		shareVersionEvidence(&v.Snapshot, current)
	}
	sort.SliceStable(c.Versions, func(i, j int) bool {
		a, b := &c.Versions[i], &c.Versions[j]
		if a.MeasureID != b.MeasureID {
			return a.MeasureID < b.MeasureID
		}
		return a.Number < b.Number
	})
	c.history = make(map[string][]edition, len(c.Measures))
	for start := 0; start < len(c.Versions); {
		id := c.Versions[start].MeasureID
		end := start + 1
		for end < len(c.Versions) && c.Versions[end].MeasureID == id {
			end++
		}
		// Pages sharing the same immutable edition share this backing array as well.
		c.history[id] = c.Versions[start:end:end]
		start = end
	}
	return nil
}

func (c *snapshot) cited(ref reference) map[string]any {
	s := c.bySource[ref.SourceID]
	link := s.URL
	if ref.Fragment != "" {
		link = strings.SplitN(link, "#", 2)[0] + "#" + ref.Fragment
	}
	citation := map[string]any{"id": s.ID, "document": s.Title, "url": link, "passage": ref.Locator, "publication": s.Published, "anneePublication": s.PublishedYear, "justificatifPublication": s.PublicationReference, "consultation": s.Checked}
	if len(ref.Fields) != 0 {
		citation["fields"] = ref.Fields
	}
	if fact := ref.documentedFact(link); fact != nil {
		citation["fait"] = fact
	}
	return citation
}

func measureURL(id string, version int) string {
	link := site + "/mesures/" + id + "/"
	if version > 0 {
		link += "#version-" + strconv.Itoa(version)
	}
	return link
}

func (c *snapshot) card(m measure) map[string]any {
	p := c.people[m.Candidate]
	var revision *string
	for _, v := range c.history[m.ID] {
		if v.Number == m.Revision {
			revision = nullable(measureURL(m.ID, v.Number))
			break
		}
	}
	row := map[string]any{
		"id":                  m.ID,
		"titre":               m.Title,
		"auteur":              m.DisplayAuthor,
		"candidatureAssociee": m.Candidate,
		"statutCandidature":   p.Status,
		"dateRetrait":         nullable(p.WithdrawnOn),
		"sourceStatut":        nullable(c.bySource[p.StatusSource].URL),
		"theme":               m.Theme,
		"statut":              m.Scope,
		"edition":             m.Edition,
		"verifieLe":           m.Checked,
		"url":                 measureURL(m.ID, 0),
		"urlVersion":          revision,
		"source":              c.cited(m.SourceRefs[0]),
	}
	if len(m.SecondaryThemes) > 0 {
		row["themesSecondaires"] = m.SecondaryThemes
	}
	return row
}

func nullable(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func (c *snapshot) checkRevision(want string) error {
	if want != "" && !commitID.MatchString(want) {
		return errFilter
	}
	if want != "" && want != c.commit {
		return errRevision
	}
	return nil
}

var errRevision = errors.New("La révision du corpus a changé. Recommencez la recherche avec la révision actuelle.")

const (
	maxSearchQueryLength = 160
	maxSearchLimit       = 25
	maxProofSearchLimit  = 5
)

type searchArgs struct {
	Sort             string `json:"sort,omitempty" jsonschema:"pertinence ou alphabetique."`
	CandidateStatus  string `json:"candidateStatus,omitempty" jsonschema:"toutes (défaut), actives ou retirees. Concerne le dossier associé, y compris pour un texte de parti."`
	ExpectedRevision string `json:"expectedRevision,omitempty" jsonschema:"Révision du site renvoyée par la première page."`
	Query            string `json:"query,omitempty" jsonschema:"Mots à rechercher ou question courte sur une proposition, jusqu’à 160 caractères."`
	Candidate        string `json:"candidate,omitempty" jsonschema:"Identifiant de la candidature associée, à retrouver avec polradar_candidates."`
	Theme            string `json:"theme,omitempty" jsonschema:"Identifiant d’un thème principal ou secondaire, listé par polradar_corpus."`
	Scope            string `json:"scope,omitempty" jsonschema:"campagne, parti, orientation ou archive. Les archives nécessitent une sélection explicite."`
	Mode             string `json:"mode,omitempty" jsonschema:"preuves ajoute les conditions, montants et tous les passages cités dès la recherche."`
	Offset           int    `json:"offset,omitempty" jsonschema:"Première ligne, à partir de zéro."`
	Limit            int    `json:"limit,omitempty" jsonschema:"Nombre de lignes (10 par défaut, 25 au maximum ; en mode preuves : 3 par défaut, 5 au maximum)."`
	includeArchives  bool
}

func (c *snapshot) search(a searchArgs) (any, bool, error) {
	if normalize(a.Query) == "" && a.Candidate == "" && a.Theme == "" && a.Scope == "" && a.CandidateStatus == "" {
		return nil, false, errors.New("Indiquez des mots, un candidat, un thème ou un statut.")
	}
	return c.matchMeasures(a)
}

func (c *snapshot) matchMeasures(a searchArgs) (any, bool, error) {
	return c.matchMeasuresWhere(a, nil)
}

func (c *snapshot) matchMeasuresWhere(a searchArgs, keep func(measure) bool) (any, bool, error) {
	if err := c.checkRevision(a.ExpectedRevision); err != nil {
		return nil, false, err
	}
	switch a.CandidateStatus {
	case "", "toutes", "actives", "retirees":
	default:
		return nil, false, parameterError("Filtre de candidature inconnu.")
	}
	defaultLimit, maxLimit := 10, maxSearchLimit
	switch a.Mode {
	case "":
	case "preuves":
		defaultLimit, maxLimit = 3, maxProofSearchLimit
	default:
		return nil, false, errFilter
	}
	if len([]rune(a.Query)) > maxSearchQueryLength || len(a.Candidate) > 96 || len(a.Theme) > 96 || a.Offset < 0 || a.Offset > maxPageOffset || a.Limit < 0 || a.Limit > maxLimit {
		return nil, false, parameterError("Vérifiez les filtres et les limites de pagination.")
	}
	if a.Scope != "" && a.Scope != "campagne" && a.Scope != "parti" && a.Scope != "orientation" && a.Scope != "archive" {
		return nil, false, parameterError("Statut inconnu.")
	}
	if a.Sort != "" && a.Sort != "pertinence" && a.Sort != "alphabetique" {
		return nil, false, errFilter
	}
	normalized := strings.Join(lexicalTokens(a.Query), " ")
	query := measureQuery(normalized)
	terms := lexicalTerms(query)
	if normalized != "" && len(terms) == 0 {
		return nil, false, parameterError("Précisez le terme recherché.")
	}
	if a.Limit == 0 {
		a.Limit = defaultLimit
	}
	type hit struct{ index, rank int }
	hits := []hit{}
	for i := range c.searchIndex.rows(a, terms, len(c.Measures)) {
		m := c.Measures[i]
		withdrawn := c.people[m.Candidate].WithdrawnOn != ""
		if (a.CandidateStatus == "actives" && withdrawn) || (a.CandidateStatus == "retirees" && !withdrawn) {
			continue
		}
		if (a.Candidate != "" && a.Candidate != m.Candidate) || (a.Theme != "" && a.Theme != m.Theme && !slices.Contains(m.SecondaryThemes, a.Theme)) || (a.Scope == "" && m.Scope == "archive" && !a.includeArchives) || (a.Scope != "" && a.Scope != m.Scope) {
			continue
		}
		rank, ok := c.lexical[i].rank(query, terms)
		if ok && (keep == nil || keep(m)) {
			hits = append(hits, hit{i, rank})
		}
	}
	sort.Slice(hits, func(i, j int) bool {
		aHit, bHit := hits[i], hits[j]
		if a.Sort != "alphabetique" && aHit.rank != bHit.rank {
			return aHit.rank > bHit.rank
		}
		aTitle, bTitle := c.lexical[aHit.index].title, c.lexical[bHit.index].title
		if aTitle != bTitle {
			return aTitle < bTitle
		}
		return c.Measures[aHit.index].ID < c.Measures[bHit.index].ID
	})
	start := min(a.Offset, len(hits))
	end := min(start+a.Limit, len(hits))
	rows := make([]map[string]any, 0, end-start)
	for _, h := range hits[start:end] {
		m := c.Measures[h.index]
		row := c.card(m)
		summary := []rune(m.Description)
		if len(summary) > 420 {
			row["resume"] = strings.TrimSpace(string(summary[:420])) + "…"
		} else {
			row["resume"] = m.Description
		}
		if a.Mode == "preuves" {
			row["preuves"] = c.measureEvidence(m)
		}
		rows = append(rows, row)
	}
	var next *int
	if end < len(hits) {
		next = &end
	}
	return map[string]any{"total": len(hits), "offset": a.Offset, "suivant": next, "resultats": rows}, len(rows) == 0, nil
}

func (c *snapshot) measureEvidence(m measure) map[string]any {
	refs := make([]map[string]any, 0, len(m.SourceRefs))
	for _, r := range m.SourceRefs {
		refs = append(refs, c.cited(r))
	}
	return map[string]any{
		"description": m.Description, "chiffres": m.Metrics, "montants": m.Amounts,
		"beneficiaires": m.Beneficiaries, "echeance": m.Timing, "financement": m.Financing, "sources": refs,
	}
}

type measureArgs struct {
	ID               string   `json:"id,omitempty" jsonschema:"Identifiant exact d’une fiche ou son identifiant mesure- dans le catalogue, si ids est absent."`
	IDs              []string `json:"ids,omitempty" jsonschema:"Jusqu’à huit fiches courantes, dans l’ordre demandé. Omettez id et version."`
	Version          int      `json:"version,omitempty" jsonschema:"Numéro de version. Par défaut, fiche courante."`
	Language         string   `json:"language,omitempty" jsonschema:"en ajoute une traduction disponible pour la version lue. Les preuves restent dans la langue d’origine."`
	ExpectedRevision string   `json:"expectedRevision,omitempty" jsonschema:"Passez la revisionDuSite de la recherche pour lire la fiche dans la même édition."`
}

func (c *snapshot) detail(a measureArgs) (any, bool, error) {
	if err := c.checkRevision(a.ExpectedRevision); err != nil {
		return nil, false, err
	}
	if a.Language != "" && a.Language != "fr" && a.Language != "en" {
		return nil, false, errFilter
	}
	if a.IDs != nil {
		return c.measureBatch(a)
	}
	if a.ID == "" || len(a.ID) > 160 || a.Version < 0 {
		return nil, false, parameterError("Identifiant de fiche invalide.")
	}
	i, ok := c.byID[a.ID]
	if !ok {
		if id, catalogued := strings.CutPrefix(a.ID, "mesure-"); catalogued {
			i, ok = c.byID[id]
		}
	}
	if !ok {
		return map[string]any{"fiche": nil}, true, nil
	}
	m := c.Measures[i]
	links := m
	var versionID string
	hist := make([]map[string]any, 0, len(c.history[m.ID]))
	for _, v := range c.history[m.ID] {
		hist = append(hist, map[string]any{"id": v.ID, "numero": v.Number, "nature": v.Kind, "observeLe": v.Observed, "enregistreLe": v.Recorded, "resume": v.Summary, "url": measureURL(m.ID, v.Number)})
		if a.Version == v.Number {
			s := v.Snapshot
			s.ID, s.Candidate, s.Theme, s.DisplayAuthor, s.Revision = m.ID, m.Candidate, m.Theme, v.Author, v.Number
			m = s
			versionID = v.ID
		}
	}
	if a.Version > 0 && versionID == "" {
		return map[string]any{"fiche": nil}, true, nil
	}
	row := c.card(m)
	delete(row, "source")
	maps.Copy(row, c.measureEvidence(m))
	row["revision"] = m.Revision
	row["versions"], row["versionDemandee"] = hist, nullable(versionID)
	row["liensDossier"] = map[string]any{"budgetEntryIds": links.BudgetEntryIDs, "voteCaseIds": links.VoteCaseIDs, "evolutionIds": links.EvolutionIDs}
	row["liensDossierCourant"] = row["liensDossier"]
	row["statutCandidatureActuel"] = c.people[m.Candidate].Status
	if versionID != "" {
		row["url"] = measureURL(m.ID, a.Version)
	}
	if a.Language == "en" {
		edition, err := c.englishEdition()
		if err != nil {
			return nil, false, err
		}
		translatedVersion := versionID
		if translatedVersion == "" {
			translatedVersion = m.ID + "-v" + strconv.Itoa(m.Revision)
		}
		if item, ok := edition.policies[translatedVersion]; ok && item.ID == m.ID {
			row["presentation"] = englishMeasurePresentation{Language: "en", englishItemPresentation: item}
		}
	}
	return row, false, nil
}

type candidateArgs struct {
	IncludeWithdrawn bool `json:"includeWithdrawn,omitempty" jsonschema:"Inclure les candidatures dont le retrait est documenté."`
}

func (c *snapshot) listPeople(a candidateArgs) (any, bool, error) {
	rows := []map[string]any{}
	for _, p := range c.Candidates {
		if p.WithdrawnOn != "" && !a.IncludeWithdrawn {
			continue
		}
		row := map[string]any{"id": p.ID, "nom": p.Name, "statut": p.Status, "organisation": p.Party, "url": site + "/candidats/" + p.ID + "/"}
		if p.WithdrawnOn != "" {
			row["retrait"] = p.WithdrawnOn
		}
		if s, ok := c.bySource[p.StatusSource]; ok {
			row["sourceStatut"] = s.URL
		}
		rows = append(rows, row)
	}
	return map[string]any{"candidatures": rows}, len(rows) == 0, nil
}
func (c *snapshot) counts(_ struct{}) (any, bool, error) {
	n := map[string]int{}
	for _, m := range c.Measures {
		n[m.Scope]++
	}
	data := map[string]any{
		"campagne": n["campagne"], "parti": n["parti"], "orientations": n["orientation"], "archives": n["archive"],
		"editionDocumentaire": c.Meta.Edition, "sources": len(c.Sources), "themes": c.Themes,
		"contratsCollections": c.contract.status(), "versionTransportCorpus": corpusTransportVersion,
		"limiteDossiersOctets": dossiersLimit, "limiteRelationsOctets": relationsLimit,
		"limitePresentationsEnOctets": englishEditionLimit, "url": site + "/statistiques/",
	}
	if len(c.SearchThemes) > 0 {
		data["themesRecherche"] = c.SearchThemes
	}
	return data, false, nil
}
