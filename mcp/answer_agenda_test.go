package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestNamedAgendaDoesNotCountCoverageAsConfirmations(t *testing.T) {
	root := t.TempDir()
	api := filepath.Join(root, "api")
	if err := os.Mkdir(api, 0700); err != nil {
		t.Fatal(err)
	}
	const agenda = `{"events":[
		{"title":"Forum des mobilités", "source":"annonce-forum", "date":"2026-10-12", "candidate":"candidat-a", "venue":"Centre de congrès", "status":"annonce"},
		{"title":"Forum des mobilités", "source":"annonce-forum", "date":"2026-10-12", "candidate":"candidat-b", "venue":"Centre de congrès", "status":"annonce"}
	]}`
	if err := os.WriteFile(filepath.Join(api, "agenda.json"), []byte(agenda), 0600); err != nil {
		t.Fatal(err)
	}
	const link = "https://example.org/actualites/forum"
	const id = "annonce-forum"
	publication := "2026-10-06"
	c := snapshot{root: root, bySource: map[string]source{id: {ID: id, URL: link, Published: &publication, Title: "Invitation au Forum des mobilités"}}}
	question := "Quand le Forum des mobilités est-il prévu et combien de candidats sont annoncés dans le communiqué du 6 octobre ?"
	result, handled, err := c.answerNamedAgenda(question, normalize(question))
	if err != nil || !handled || result.State != "partiel" || len(result.Results) != 1 {
		t.Fatalf("annonce du forum : %v, %v, %v", result, handled, err)
	}
	result.bindFactCitations()
	facts := result.Results[0].Facts
	if len(facts) != 1 || facts[0].Value != "2026-10-12" || facts[0].URLSource != link {
		t.Fatalf("date seule attendue : %+v", facts)
	}
}

func TestPublishedNamedAgenda(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.contract.check("agenda") != nil || c.commit == answerLegacyCommit {
		t.Skip("édition antérieure aux réponses d’agenda")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	const url = "https://www.acteursdutourisme.fr/app/uploads/2026/11/CP_GOT_2_vdef-1.pdf#page=1"
	for _, tc := range []struct {
		name, question string
		want           map[string]any
	}{
		{"date et compte", "Quand le Grand Oral Tourisme est-il prévu et combien de participations de candidats les organisateurs annoncent-ils dans leur communiqué du 25 novembre ?", map[string]any{
			"/etat":                                 "documente",
			"/resultats/0/chiffres/0/valeur":        "2026-12-01",
			"/resultats/0/chiffres/0/urlSource":     url,
			"/resultats/0/chiffres/1/valeurCitable": "7",
			"/resultats/0/chiffres/1/urlSource":     url,
			"/resultats/0/sources/0/publication":    "2026-11-25",
		}},
		{"lieu", "Dans quel hôtel parisien les organisateurs prévoient-ils de réunir les candidats pour le Grand Oral Tourisme du 1er décembre 2026 ?", map[string]any{
			"/etat":                                 "documente",
			"/resultats/0/chiffres/0/valeurCitable": "InterContinental Paris Le Grand",
			"/resultats/0/chiffres/0/urlSource":     url,
		}},
		{"mauvaise annonce", "Quand le Grand Oral du tourisme est-il prévu selon le communiqué du 1er décembre ?", map[string]any{
			"/etat": "sans-resultat",
		}},
		{"mauvaise date du rendez-vous", "Dans quel hôtel le Grand Oral du tourisme du 25 novembre est-il prévu ?", map[string]any{
			"/etat": "sans-resultat",
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			out := answerThroughTransports(t, h, tc.question, c.commit)
			expectComparisonFields(t, out.Data, tc.want)
		})
	}
}

func TestAgendaTimeFactsDiscardInconsistentTimes(t *testing.T) {
	edition := namedAgendaEdition{Time: "22:00", Timezone: "Europe/Paris", Source: "source"}
	for _, note := range []string{
		"Ouverture des portes à 15 h 30, heure locale.",
		"Début annoncé à 17 h en Martinique (UTC−4), soit 21 h à Paris.",
	} {
		edition.Note = note
		facts := edition.timeFacts()
		if len(facts) != 1 || facts[0].Value != "22:00" || facts[0].Condition != "" {
			t.Fatalf("horaire local non étayé : %+v", facts)
		}
	}
	edition.Time = ""
	if facts := edition.timeFacts(); len(facts) != 0 {
		t.Fatalf("horaire déduit de la note seule : %+v", facts)
	}
}

func TestPublishedCampaignMeetingTime(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition antérieure à l’annonce du Robert")
	}
	const sourceURL = "https://lafranceinsoumise.fr/2026/12/08/meeting-de-melenchon-ce-dimanche-13-decembre-a-17h-au-robert-en-martinique/"
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, tt := range []struct {
		question string
		date     bool
	}{
		{"Quand a lieu le meeting de Jean-Luc Mélenchon au Robert en Martinique le 13 décembre 2026 ?", true},
		{"À quelle heure commence la réunion publique de Mélenchon au Robert, en Martinique, dimanche 13 décembre ?", false},
		{"Meeting au Robert en Martinique de Jean-Luc Mélenchon : quel jour et à quelle heure locale est-il annoncé ?", true},
		{"Peux-tu me donner la date et l’heure du rendez-vous de Mélenchon au domaine de l’Eden, au Robert ?", true},
	} {
		t.Run(tt.question, func(t *testing.T) {
			out := answerThroughTransports(t, h, tt.question, c.commit)
			facts := map[string]any{
				"/etat":                      "documente",
				"/resultats/0/date":          "2026-12-13",
				"/resultats/0/sources/0/url": sourceURL,
			}
			paris, local := "/resultats/0/chiffres/0", "/resultats/0/chiffres/1"
			if tt.date {
				facts[paris+"/valeur"] = "2026-12-13"
				paris, local = local, "/resultats/0/chiffres/2"
			}
			facts[paris+"/libelle"] = "Heure de début annoncée (heure de Paris)"
			facts[paris+"/valeur"] = "22:00"
			facts[paris+"/urlSource"] = sourceURL
			facts[local+"/libelle"] = "Heure de début annoncée en Martinique"
			facts[local+"/valeur"] = "17:00"
			facts[local+"/urlSource"] = sourceURL
			expectComparisonFields(t, out.Data, facts)
		})
	}
	for _, question := range []string{
		"Quand et à quelle heure a lieu le meeting de Jean-Luc Mélenchon au Robert en Martinique le 15 décembre 2026 ?",
		"À quelle heure commence la réunion publique de Mélenchon au Robert samedi 12 décembre ?",
		"À quelle heure commence le meeting de Jean-Luc Mélenchon à Fort-de-France le 13 décembre 2026 ?",
	} {
		t.Run(question, func(t *testing.T) {
			out := answerThroughTransports(t, h, question, c.commit)
			expectComparisonFields(t, out.Data, map[string]any{"/etat": "sans-resultat"})
			if result, ok := answerAt(out.Data, "/resultats/0"); ok {
				t.Fatalf("agenda hors périmètre : %+v", result)
			}
		})
	}
}

func TestAgendaVenueRequiresTownAndMonth(t *testing.T) {
	row := record{"title": []byte(`"Meeting à Nantes"`), "venue": []byte(`"Auditorium Nantes Centre"`), "city": []byte(`"nantes"`), "candidate": []byte(`"a"`)}
	for _, test := range []struct {
		text string
		want bool
	}{
		{"Quand débute le meeting à l’auditorium de Nantes en mai 2027 ?", true},
		{"Quand débute le meeting à l’auditorium de Nantes en juin 2027 ?", false},
		{"Quand débute le meeting à l’auditorium de Bordeaux en mai 2027 ?", false},
	} {
		text := normalize(test.text)
		found := agendaMeetingMatches(text, candidate{ID: "a"}, row) && agendaEditionDatesMatch(text, "2027-05-04", "", nil, nil)
		if found != test.want {
			t.Error(test.text)
		}
	}
}
