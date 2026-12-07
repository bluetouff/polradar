package main

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

func privateCursorState(t *testing.T) string {
	t.Helper()
	dir := filepath.Join(t.TempDir(), "state")
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	return dir
}

func TestAnswerCursorSurvivesRestart(t *testing.T) {
	dir := privateCursorState(t)
	stateDir := filepath.Join(t.TempDir(), "polradar-mcp")
	if err := os.Symlink(dir, stateDir); err != nil {
		t.Fatal(err)
	}
	previousService := serviceCommit
	t.Cleanup(func() { serviceCommit = previousService })
	serviceCommit = strings.Repeat("a", 40)
	edition := constrainedAnswerFixture(t)
	start := func() *snapshot {
		t.Helper()
		key, err := loadOrCreateAnswerCursorKey(stateDir)
		if err != nil {
			t.Fatalf("clé de signature indisponible : %v", err)
		}
		c, err := (&store{root: edition, answerCursorSecret: key}).load()
		if err != nil {
			t.Fatal(err)
		}
		return c
	}
	a := answerArgs{Question: "service public", Mode: "recherche", Format: "court"}
	a.Cursor = start().encodeAnswerCursor(a, 3)
	restarted := start()
	if offset, err := restarted.answerCursorOffset(a); err != nil || offset != 3 {
		t.Fatalf("curseur refusé après redémarrage : %d, %v", offset, err)
	}
	info, err := os.Lstat(filepath.Join(dir, answerCursorKeyFile))
	if err != nil || info.Mode() != 0600 || info.Size() != 32 {
		t.Fatal("clé de signature persistée non conforme")
	}
	otherCorpus := &snapshot{commit: strings.Repeat("2", 40), answerCursorSecret: restarted.answerCursorSecret}
	if _, err := otherCorpus.answerCursorOffset(a); !errors.Is(err, errAnswerCursor) {
		t.Fatal("curseur accepté dans une autre édition du corpus")
	}
	serviceCommit = strings.Repeat("b", 40)
	if _, err := start().answerCursorOffset(a); !errors.Is(err, errAnswerCursor) {
		t.Fatal("curseur accepté par une autre version du service")
	}
}

func TestAnswerCursorKeyConcurrentCreation(t *testing.T) {
	dir := privateCursorState(t)
	ready := make(chan struct{})
	keys := make(chan *cursorSigningKey, 8)
	var workers sync.WaitGroup
	for range cap(keys) {
		workers.Go(func() {
			<-ready
			key, err := loadOrCreateAnswerCursorKey(dir)
			if err != nil {
				t.Errorf("création concurrente de la clé refusée : %v", err)
			}
			keys <- key
		})
	}
	close(ready)
	workers.Wait()
	close(keys)
	persisted, err := loadOrCreateAnswerCursorKey(dir)
	if err != nil {
		t.Fatalf("impossible de relire la clé créée : %v", err)
	}
	for key := range keys {
		if key == nil || *key != *persisted {
			t.Error("deux démarrages ont reçu des clés différentes")
		}
	}
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 1 || entries[0].Name() != answerCursorKeyFile {
		t.Fatal("la création a laissé des fichiers temporaires")
	}
}

func TestAnswerCursorKeyRejectsUnsafeState(t *testing.T) {
	for _, test := range []struct {
		name string
		size int
		mode os.FileMode
	}{
		{"clé incomplète", 31, 0600},
		{"clé trop longue", 33, 0600},
		{"clé lisible par le groupe", 32, 0640},
	} {
		t.Run(test.name, func(t *testing.T) {
			dir := privateCursorState(t)
			file := filepath.Join(dir, answerCursorKeyFile)
			if err := os.WriteFile(file, make([]byte, test.size), 0600); err != nil {
				t.Fatal(err)
			}
			if err := os.Chmod(file, test.mode); err != nil {
				t.Fatal(err)
			}
			if key, err := loadOrCreateAnswerCursorKey(dir); key != nil || err == nil {
				t.Fatal("clé non conforme acceptée")
			}
			if info, err := os.Lstat(file); err != nil || info.Mode() != test.mode || info.Size() != int64(test.size) {
				t.Fatal("clé non conforme modifiée")
			}
		})
	}
	t.Run("clé symbolique interne", func(t *testing.T) {
		dir := privateCursorState(t)
		target := filepath.Join(dir, "copie.key")
		if err := os.WriteFile(target, make([]byte, 32), 0600); err != nil {
			t.Fatal(err)
		}
		file := filepath.Join(dir, answerCursorKeyFile)
		if err := os.Symlink(filepath.Base(target), file); err != nil {
			t.Fatal(err)
		}
		if key, err := loadOrCreateAnswerCursorKey(dir); key != nil || err == nil {
			t.Fatal("clé symbolique acceptée")
		}
	})
	t.Run("état accessible au groupe", func(t *testing.T) {
		dir := privateCursorState(t)
		if err := os.Chmod(dir, 0750); err != nil {
			t.Fatal(err)
		}
		if key, err := loadOrCreateAnswerCursorKey(dir); key != nil || err == nil {
			t.Fatal("répertoire non privé accepté")
		}
	})
}
