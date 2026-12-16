package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"sync"
	"time"
)

var legacyToolNames = []string{"polradar_search", "polradar_measure", "polradar_candidates", "polradar_corpus", "polradar_donnees", "polradar_question", "polradar_comparer", "polradar_votes", "polradar_changements", "polradar_territoires", "polradar_methodologie"}

const scenarioTool = "polradar_scenario"

var toolNames = slices.Concat([]string{answerTool, scenarioTool}, legacyToolNames, radarNames, watchNames)
var separateUsageFiles = map[string]string{
	answerTool:         "usage-answer.json",
	scenarioTool:       "usage-scenario.json",
	changesTool:        "usage-changes.json",
	briefingTool:       "usage-briefing.json",
	verifyTool:         "usage-verify.json",
	radarFind:          "usage-radar-find-scenarios.json",
	radarSensitivity:   "usage-radar-candidate-sensitivity.json",
	radarQualification: "usage-radar-qualification.json",
	radarWatch:         "usage-radar-watch.json",
	radarReplay:        "usage-radar-replay.json",
	radarCompare:       "usage-radar-compare.json",
}

type counts struct {
	Success          int64 `json:"success"`
	Empty            int64 `json:"empty"`
	Error            int64 `json:"error"`
	InvalidArguments int64 `json:"invalidArguments,omitempty"`
	RevisionChanged  int64 `json:"revisionChanged,omitempty"`
	DataUnavailable  int64 `json:"dataUnavailable,omitempty"`
	ResponseTooLarge int64 `json:"responseTooLarge,omitempty"`
}

func (c *counts) add(n counts) {
	c.Success += n.Success
	c.Empty += n.Empty
	c.Error += n.Error
	c.InvalidArguments += n.InvalidArguments
	c.RevisionChanged += n.RevisionChanged
	c.DataUnavailable += n.DataUnavailable
	c.ResponseTooLarge += n.ResponseTooLarge
}

func (c counts) valid() bool {
	if c.Success < 0 || c.Success > 1e9 || c.Empty < 0 || c.Empty > 1e9 || c.Error < 0 || c.Error > 1e9 {
		return false
	}
	for _, n := range []int64{c.InvalidArguments, c.RevisionChanged, c.DataUnavailable, c.ResponseTooLarge} {
		if n < 0 || n > c.Error {
			return false
		}
	}
	return c.InvalidArguments+c.RevisionChanged+c.DataUnavailable+c.ResponseTooLarge <= c.Error
}

type usageFile struct {
	First string                       `json:"first"`
	Days  map[string]map[string]counts `json:"days"`
}
type daily struct {
	Date string `json:"date"`
	counts
}
type perTool struct {
	Name string `json:"name"`
	counts
}
type report struct {
	Status  string    `json:"status"`
	Since   string    `json:"since"`
	Through string    `json:"through"`
	Days    []daily   `json:"days"`
	Tools   []perTool `json:"tools"`
}
type usage struct {
	checkpointMu sync.Mutex
	mu           sync.Mutex
	path         string
	records      usageFile
	unavailable  bool
	dirty        bool
	saveFailed   bool
}

func dateKey(t time.Time) string { return t.UTC().Format(time.DateOnly) }
func dayOK(s string) bool        { _, err := time.Parse(time.DateOnly, s); return err == nil }

func validUsageFile(records usageFile, tools []string) bool {
	if !dayOK(records.First) || records.Days == nil || len(records.Days) > 30 {
		return false
	}
	for day, items := range records.Days {
		if !dayOK(day) || day < records.First {
			return false
		}
		for name, count := range items {
			if !slices.Contains(tools, name) || !count.valid() {
				return false
			}
		}
	}
	return true
}

func openUsage(dir string, now time.Time) *usage {
	u := &usage{path: filepath.Join(dir, "usage.json")}
	err := readData(u.path, 1<<18, &u.records)
	if err != nil {
		if _, statErr := os.Stat(u.path); os.IsNotExist(statErr) {
			u.records = usageFile{First: dateKey(now), Days: map[string]map[string]counts{}}
			u.unavailable = writeUsageFile(u.path, u.records) != nil
		} else {
			u.unavailable = true
		}
	}
	if u.unavailable || !validUsageFile(u.records, legacyToolNames) {
		u.unavailable = true
		return u
	}
	// Keep the v1.5 checkpoint readable after a rollback. The extra
	// per-tool counts stay in their own file during that older service run.
	earliest := dateKey(now.UTC().AddDate(0, 0, -29))
	for name, filename := range separateUsageFiles {
		path := filepath.Join(dir, filename)
		var extra usageFile
		if err := readData(path, 1<<18, &extra); err != nil {
			if _, statErr := os.Stat(path); os.IsNotExist(statErr) {
				continue
			}
			u.unavailable = true
			return u
		}
		if !validUsageFile(extra, []string{name}) || extra.First < u.records.First {
			u.unavailable = true
			return u
		}
		for day, items := range extra.Days {
			if day < earliest {
				continue
			}
			if u.records.Days[day] == nil {
				u.records.Days[day] = map[string]counts{}
			}
			u.records.Days[day][name] = items[name]
		}
	}
	return u
}

func writeUsageFile(path string, records usageFile) error {
	b, err := json.Marshal(records)
	if err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(path), ".usage-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if _, err = f.Write(b); err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	if err := os.Rename(f.Name(), path); err != nil {
		return err
	}
	dir, err := os.Open(filepath.Dir(path))
	if err != nil {
		return err
	}
	defer dir.Close()
	return dir.Sync()
}

// splitLocked copies values into independent maps. No writer may access the
// live counters after we release mu.
func (u *usage) splitLocked() (usageFile, map[string]usageFile) {
	legacy := usageFile{First: u.records.First, Days: map[string]map[string]counts{}}
	extra := map[string]usageFile{}
	for name := range separateUsageFiles {
		extra[name] = usageFile{First: u.records.First, Days: map[string]map[string]counts{}}
	}
	for day, items := range u.records.Days {
		for name, count := range items {
			selected := legacy.Days
			if checkpoint, separate := extra[name]; separate {
				selected = checkpoint.Days
			}
			if selected[day] == nil {
				selected[day] = map[string]counts{}
			}
			selected[day][name] = count
		}
	}
	return legacy, extra
}

func (u *usage) record(name string, outcome counts, now time.Time) {
	if !slices.Contains(toolNames, name) {
		return
	}
	u.mu.Lock()
	defer u.mu.Unlock()
	if u.unavailable {
		return
	}
	key := dateKey(now)
	if key < u.records.First {
		u.unavailable = true
		return
	}
	earliest := dateKey(now.UTC().AddDate(0, 0, -29))
	for day := range u.records.Days {
		if day < earliest {
			delete(u.records.Days, day)
		}
	}
	if u.records.Days[key] == nil {
		u.records.Days[key] = map[string]counts{}
	}
	n := u.records.Days[key][name]
	n.add(outcome)
	if !n.valid() {
		u.unavailable = true
		return
	}
	u.records.Days[key][name] = n
	u.dirty = true
}

func (u *usage) checkpoint() error {
	return u.checkpointWith(writeUsageFile)
}

func (u *usage) checkpointWith(write func(string, usageFile) error) error {
	// Serialize snapshots through rename, including the final shutdown flush.
	// A slow fsync must not hold up an MCP reply or a statistics read.
	u.checkpointMu.Lock()
	defer u.checkpointMu.Unlock()
	u.mu.Lock()
	if u.unavailable {
		u.mu.Unlock()
		return errors.New("Compteurs indisponibles.")
	}
	if !u.dirty {
		u.mu.Unlock()
		return nil
	}
	legacy, extra := u.splitLocked()
	path := u.path
	u.dirty = false
	u.mu.Unlock()

	err := write(path, legacy)
	for name, checkpoint := range extra {
		if err != nil {
			break
		}
		if len(checkpoint.Days) != 0 {
			err = write(filepath.Join(filepath.Dir(path), separateUsageFiles[name]), checkpoint)
		}
	}
	u.mu.Lock()
	u.saveFailed = err != nil
	// A record arriving during the write belongs to the next checkpoint.
	u.dirty = u.dirty || u.saveFailed
	u.mu.Unlock()
	return err
}

func (u *usage) public(now time.Time) (report, error) {
	u.mu.Lock()
	defer u.mu.Unlock()
	today := dateKey(now)
	if u.unavailable || u.saveFailed || u.records.First > today {
		return report{}, errors.New("Comptage indisponible.")
	}
	first := max(u.records.First, dateKey(now.UTC().AddDate(0, 0, -29)))
	r := report{Status: "available", Since: first, Through: today, Days: []daily{}, Tools: []perTool{}}
	totals := map[string]counts{}
	for d, _ := time.Parse(time.DateOnly, first); dateKey(d) <= today; d = d.AddDate(0, 0, 1) {
		day := dateKey(d)
		var sum counts
		for name, value := range u.records.Days[day] {
			sum.add(value)
			t := totals[name]
			t.add(value)
			totals[name] = t
		}
		r.Days = append(r.Days, daily{day, sum})
	}
	for _, name := range toolNames {
		r.Tools = append(r.Tools, perTool{name, totals[name]})
	}
	sort.Slice(r.Tools, func(i, j int) bool { return r.Tools[i].Name < r.Tools[j].Name })
	return r, nil
}
