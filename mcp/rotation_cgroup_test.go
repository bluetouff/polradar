package main

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

func cgroupNumber(name string) (int64, error) {
	text, err := os.ReadFile(filepath.Join("/sys/fs/cgroup", name))
	if err != nil {
		return 0, err
	}
	return strconv.ParseInt(strings.TrimSpace(string(text)), 10, 64)
}

func oomEvents() (string, error) {
	text, err := os.ReadFile("/sys/fs/cgroup/memory.events")
	if err != nil {
		return "", err
	}
	var counts []string
	for line := range strings.Lines(string(text)) {
		if strings.HasPrefix(line, "oom ") || strings.HasPrefix(line, "oom_kill ") {
			counts = append(counts, line)
		}
	}
	if len(counts) != 2 {
		return "", fmt.Errorf("compteurs OOM manquants")
	}
	return strings.Join(counts, ", "), nil
}

func TestLocalCorpusRotation(t *testing.T) {
	old, next := os.Getenv("POLRADAR_PREVIOUS_SITE"), os.Getenv("POLRADAR_TEST_SITE")
	if os.Getenv("POLRADAR_TEST_CGROUP") != "1" {
		t.Skip("recette Linux isolée avec deux éditions de croissance")
	}
	maximum, err := cgroupNumber("memory.max")
	if runtime.GOOS != "linux" || old == "" || next == "" || err != nil || maximum != 192<<20 ||
		os.Getenv("GOMEMLIMIT") != "136MiB" {
		t.Fatalf("recette attendue sous les plafonds du service : memory.max=%d, %v", maximum, err)
	}
	before, err := oomEvents()
	if err != nil {
		t.Fatal(err)
	}
	link := filepath.Join(t.TempDir(), "site")
	switchTo := func(root string) {
		t.Helper()
		if err := os.Symlink(root, link+".next"); err != nil {
			t.Fatal(err)
		}
		if err := os.Rename(link+".next", link); err != nil {
			t.Fatal(err)
		}
	}
	switchTo(old)
	store := &store{root: link}
	warm := func() (string, error) {
		c, err := store.load()
		if err != nil {
			return "", err
		}
		if _, err := c.dossiers(); err != nil {
			return "", err
		}
		if _, err := c.proofGraph(collections["relations"].file); err != nil {
			return "", err
		}
		if _, _, err := c.territory(territoryArgs{"75056"}); err != nil {
			return "", err
		}
		err = c.retrieval.withIndex(context.Background(), c, func(i *retrievalIndex) {
			if len(i.items) == 0 {
				t.Error("index de preuves vide")
			}
		})
		return c.commit, err
	}
	first, err := warm()
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("index de départ chaud : %s", first)
	group := sync.WaitGroup{}
	done := make(chan struct{})
	for i := 0; i < 8; i++ {
		group.Go(func() {
			for {
				select {
				case <-done:
					return
				default:
				}
				ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
				c, release, err := store.borrow(ctx)
				if err == nil {
					_, _, err = c.search(searchArgs{Query: "logement", Limit: 5})
					release()
				}
				cancel()
				if err != nil {
					t.Error(err)
					return
				}
				time.Sleep(10 * time.Millisecond)
			}
		})
	}
	defer func() { close(done); group.Wait() }()
	switchTo(next)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := store.loadContext(ctx); err != context.Canceled {
		t.Fatalf("une requête annulée ne doit pas obtenir d’édition : %v", err)
	}
	second, err := warm()
	if err != nil || first == second {
		t.Fatalf("nouvelle édition non chargée : %s, %v", second, err)
	}
	t.Logf("index de destination chaud : %s", second)
	switchTo(old)
	restored, err := warm()
	if err != nil || restored != first {
		t.Fatalf("édition initiale non restaurée : %s, %v", restored, err)
	}
	after, err := oomEvents()
	if err != nil || before != after {
		t.Fatalf("OOM avant=%s après=%s : %v", before, after, err)
	}
	peak, err := cgroupNumber("memory.peak")
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("8 lecteurs, index chaud, annulation et retour arrière : pic %d / %d octets, %s", peak, maximum, after)
}
