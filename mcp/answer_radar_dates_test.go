package main

import (
	"encoding/json"
	"testing"
	"time"
)

func TestRadarTodayStopsAtThePresentInstant(t *testing.T) {
	zone, err := answerAsOfParis()
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2024, 7, 2, 0, 15, 42, 0, zone)
	var rows []record
	if err := json.Unmarshal([]byte(`[
		{"id":"disponible","asOf":"2024-07-01","observedAt":"2024-07-01T22:15:42Z","status":"edition-verifiee"},
		{"id":"pas-encore","asOf":"2024-07-02","observedAt":"2024-07-01T22:15:43Z","status":"edition-verifiee"},
		{"id":"construit","asOf":"2024-07-01","builtAt":"2024-07-01T22:15:41Z","status":"edition-verifiee"},
		{"id":"juste-arrete","asOf":"2024-07-01","status":"edition-verifiee"},
		{"id":"incoherent","asOf":"2024-07-01","observedAt":"2024-07-01T22:15:35Z","publishedAt":"2024-07-01T22:15:40Z","status":"edition-verifiee"},
		{"id":"arrete-demain","asOf":"2024-07-03","observedAt":"2024-07-01T22:15:41Z","status":"edition-verifiee"}
	]`), &rows); err != nil {
		t.Fatal(err)
	}
	for _, question := range []string{
		"Quelle édition du Radar est disponible aujourd’hui ?",
		"Quelle édition du Radar est disponible aujourd'hui ?",
		"Quel est l’état du Radar au 2 juillet 2024 ?",
		"Quelle édition du Radar était disponible au 02/07/2024 ?",
	} {
		t.Run(question, func(t *testing.T) {
			date := radarRequestedDate(question, "edition", zone, now)
			if date.kind != radarArchiveDate || !date.cutoff.Equal(now) {
				t.Fatalf("une date parisienne en cours doit être bornée à maintenant : %+v", date)
			}
			if row := radarArchiveAt(rows, date.cutoff, zone); row.str("id") != "disponible" {
				t.Fatalf("la prochaine édition de la journée n’est pas encore attestée : %+v", row)
			}
		})
	}
}
