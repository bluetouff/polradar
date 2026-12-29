package main

import (
	"strings"
	"testing"
	"time"
)

func TestDebateVideoCueKeepsVideoAndOtherParameters(t *testing.T) {
	const video = "https://www.youtube.com/watch?v=-Sa9nfbs3l0&list=example"
	const raw = video + "&t=160s"
	const locator = "1 min 39 à 2 min 55, cible évoquée par le journaliste"
	adjusted := debateVideoCue(raw, locator)
	if got := youtubeDebateURL(adjusted).Query().Get("t"); got != "99s" || !sameDebateVideo(adjusted, raw) {
		t.Fatalf("repère vidéo non conservé : %s", adjusted)
	}
	if sameDebateVideo(adjusted, strings.Replace(raw, "example", "other", 1)) ||
		sameDebateVideo(adjusted, strings.Replace(raw, "-Sa9nfbs3l0", "zSa9nfbs3l0", 1)) {
		t.Fatal("le repère ne doit pas permettre de changer de document")
	}
}

func TestPublishedDebatePassagesThroughTransports(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := c.byID["riner-consulter-francais-poursuite-aide-ukraine"]; !ok || c.contract.major("debats") != dataMajor {
		t.Skip("édition sans les interventions de contrôle des Débats")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, tc := range []struct{ lang, question, id, url, minute string }{
		{"fr", "Comment Jean-Luc Mélenchon voudrait-il empêcher les sargasses d’atteindre les plages antillaises ?", "melenchon-antilles-sargasses-collecte-large", "https://www.youtube.com/watch?v=mbixLv56gGs&t=572s", "9:32"},
		{"en", "Who would Teddy Riner ask to decide whether France should keep sending military and financial aid to Ukraine?", "riner-consulter-francais-poursuite-aide-ukraine", "https://www.youtube.com/watch?v=b95MYZXEWfM&t=848s", "14 min 08 s"},
	} {
		for _, mode := range []string{"", "recherche"} {
			value := answerArgsThroughTransports(t, h, answerArgs{Question: tc.question, Language: tc.lang, Mode: mode, ExpectedRevision: c.commit})
			linkValue, _ := answerAt(value.Data, "/resultats/0/url")
			link, _ := linkValue.(string)
			sourceURL, _ := answerAt(value.Data, "/resultats/0/sources/0/url")
			passageValue, _ := answerAt(value.Data, "/resultats/0/sources/0/passage")
			passage, _ := passageValue.(string)
			if !strings.Contains(link, "/"+tc.id+"/") || sourceURL != tc.url || !strings.Contains(passage, tc.minute) {
				t.Errorf("%s (%s) : fiche, source ou minutage incorrects : %v, %v, %v", tc.question, mode, link, sourceURL, passage)
			}
		}
	}
}
