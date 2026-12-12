package main

import "testing"

func TestInstallationPath(t *testing.T) {
	for _, value := range []string{"", "/", "relative", "/example/../site", "/a:/b", "/a\nb", "/a//b"} {
		t.Setenv("POLRADAR_SITE", value)
		if _, err := installationPath("POLRADAR_SITE"); err == nil {
			t.Fatal("invalid installation directory accepted")
		}
	}
	t.Setenv("POLRADAR_SITE", "/example/site")
	if p, err := installationPath("POLRADAR_SITE"); err != nil || p != "/example/site" {
		t.Fatal("reviewed absolute directory rejected")
	}
}
