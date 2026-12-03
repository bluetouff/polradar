package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func BenchmarkPublishedSourceEvidence(b *testing.B) {
	root := os.Getenv("POLRADAR_TEST_SITE")
	if root == "" {
		b.Skip("POLRADAR_TEST_SITE doit désigner un site statique construit")
	}
	var marker struct {
		Commit string `json:"sourceCommit"`
	}
	if err := readData(filepath.Join(root, "build.json"), 4096, &marker); err != nil {
		b.Fatal(err)
	}
	c := &snapshot{root: root, commit: marker.Commit, contract: &dataContract{Version: dataMajor, Collections: map[string]int{"sources": dataMajor}}}
	var doc struct {
		Items []record `json:"items"`
	}
	if err := readData(filepath.Join(root, "api", "documentation", "sources.json"), 10<<20, &doc); err != nil || len(doc.Items) == 0 {
		b.Fatalf("registre des sources indisponible : %v", err)
	}
	for _, tt := range []struct {
		name string
		args dataArgs
	}{
		{"detail", dataArgs{Collection: "sources", ID: doc.Items[len(doc.Items)-1].str("id")}},
		{"recherche", dataArgs{Collection: "sources", Query: "assemblee nationale"}},
	} {
		b.Run(tt.name, func(b *testing.B) {
			b.ReportAllocs()
			for b.Loop() {
				v, _, err := c.publicData(tt.args)
				if err != nil {
					b.Fatal(err)
				}
				if _, err := json.Marshal(v); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}
