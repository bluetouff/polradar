package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

const chronologyTestEvents = `[
  {"id":"carros-meeting","title":"Réunion publique · Carros","date":"2026-11-28","dateKind":"evenement","eventDate":"2026-11-28","status":"annonce","sources":[{"id":"carros-agenda","title":"Agenda de l’UPR","url":"https://upr.fr/agenda/carros","published":null}],"candidates":["asselineau"]},
  {"id":"carros-second-article","title":"Réunion publique de François Asselineau à Carros","date":"2026-11-27","dateKind":"publication","publicationDate":"2026-11-27","eventDate":"2026-11-28","status":"documente","sources":[{"id":"carros-source-27","title":"Annonce UPR du 27 novembre","url":"https://upr.fr/militantisme/carros-27","published":"2026-11-27"}],"candidates":["asselineau"]},
  {"id":"carros-first-article","title":"Réunion publique de François Asselineau à Carros","date":"2026-11-23","dateKind":"publication","publicationDate":"2026-11-23","eventDate":"2026-11-28","status":"documente","sources":[{"id":"carros-source-23","title":"Annonce UPR du 23 novembre","url":"https://upr.fr/actualites/carros-23","published":"2026-11-23"}],"candidates":["asselineau"]},
  {"id":"update-registry","title":"Dépôts de formulaires","date":"2026-11-26","dateKind":"mise-a-jour","updatedDate":"2026-11-26","status":"documente","sources":[{"id":"registry-source","title":"Dépôts de formulaires","url":"https://example.org/formulaires"}],"candidates":[]},
  {"id":"muret-article","title":"Réunion publique à Muret","date":"2026-11-30","dateKind":"publication","publicationDate":"2026-11-30","status":"documente","sources":[{"id":"muret-source","title":"Réunion publique à Muret","url":"https://example.org/muret","published":"2026-11-30"}],"candidates":[]}
]`

func TestRadarChronologyThroughBothTransports(t *testing.T) {
	root := fixture(t)
	api := filepath.Join(root, "api")
	if err := os.Mkdir(filepath.Join(api, "radar"), 0700); err != nil {
		t.Fatal(err)
	}
	revision := strings.Repeat("a", 40)
	files := map[string]string{
		"contrat-donnees.json": `{"version":1,"collections":{"corpus":1,"radar":1}}`,
		"radar/index.json":     `{"version":1,"sourceCommit":"` + revision + `","items":[{"id":"chronologie","title":"Chronos","asOf":"2026-12-05","status":"disponible","url":"/radar/#chronologie","events":` + chronologyTestEvents + `}]}`,
	}
	for name, body := range files {
		if err := os.WriteFile(filepath.Join(api, name), []byte(body), 0600); err != nil {
			t.Fatal(err)
		}
	}
	h := handler(&store{root: root}, openUsage(t.TempDir(), time.Now()))
	cases := []struct {
		question string
		want     map[string]any
	}{
		{"Quelle date Chronos donne-t-il pour l’annonce du 27 novembre à Carros ?", map[string]any{
			"/etat": "documente", "/resultats/0/id": "carros-second-article", "/resultats/0/typeDate": "publication",
			"/resultats/0/chiffres/0/valeur": "2026-11-27", "/resultats/0/chiffres/1/valeur": "2026-11-28",
			"/resultats/0/chiffres/1/urlSource": "https://upr.fr/militantisme/carros-27",
		}},
		{"Chronos : l’annonce de Carros du 27/11/2026 donne quelle date pour le meeting ?", map[string]any{
			"/etat": "documente", "/resultats/0/id": "carros-second-article",
		}},
		{"Chronos, le meeting à Carros a-t-il eu lieu ?", map[string]any{
			"/etat": "partiel", "/motif": "tenue_non_etablie", "/resultats/0/statut": "annonce",
		}},
		{"Quelle date Chronos donne-t-il pour le meeting à Bordeaux ?", map[string]any{
			"/etat": "partiel", "/motif": "repere_chronos_non_etabli",
		}},
		{"Quelle date Chronos donne-t-il pour la réunion à Muret ?", map[string]any{
			"/etat": "partiel", "/motif": "date_evenement_non_etablie",
			"/resultats/0/id": "muret-article", "/resultats/0/chiffres/0/valeur": "2026-11-30",
		}},
		{"Chronos : quel était le meeting à Carros le 27 novembre 2026 ?", map[string]any{
			"/etat": "partiel", "/motif": "repere_chronos_non_etabli",
		}},
		{"Chronos : quelle conférence à Carros le 31/11/2026 ?", map[string]any{
			"/etat": "ambigu", "/motif": "date_a_preciser",
		}},
		{"Chronos : quelle date pour la mise à jour des dépôts de formulaires ?", map[string]any{
			"/etat": "documente", "/resultats/0/typeDate": "mise-a-jour", "/resultats/0/chiffres/0/libelle": "Date de mise à jour",
		}},
	}
	for _, tc := range cases {
		t.Run(tc.question, func(t *testing.T) {
			result := answerThroughTransports(t, h, tc.question, revision)
			expectComparisonFields(t, result.Data, tc.want)
		})
	}
}

func TestRadarChronologyDoesNotCreateUnknownDates(t *testing.T) {
	var events []record
	if err := json.Unmarshal([]byte(chronologyTestEvents), &events); err != nil {
		t.Fatal(err)
	}
	item := radarChronologyItem(events[len(events)-1])
	if len(item.Facts) != 1 || item.Facts[0].Label != "Date de publication du document" || item.Facts[0].Value != "2026-11-30" {
		t.Fatalf("le jour de la réunion est inconnu, réponses : %+v", item.Facts)
	}
}
