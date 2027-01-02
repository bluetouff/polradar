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

func TestPublishedDebateOrientations(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	const councils = "villepin-cuba-condamnation-conseil-securite-conseil-europeen"
	const sanctions = "villepin-cuba-etudier-sanctions-ciblees-responsables-americains"
	const ambassador = "villepin-cuba-convoquer-ambassadeur-etats-unis-paris"
	if _, ok := c.byID[councils]; !ok {
		t.Skip("édition antérieure à la publication de l’entretien")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, tc := range []struct {
		lang, question, id, cue, passage, nuance string
		complete                                 bool
	}{
		{"fr", "Quel rôle Villepin donne-t-il au Conseil européen sur Cuba ?", councils, "657", "10:57–11:30", "veto", false},
		{"en", "What does Villepin say about the Security Council and Cuba?", councils, "657", "21:51–22:07", "veto", false},
		{"fr", "Villepin envisage-t-il de sanctionner des responsables américains pour Cuba ?", sanctions, "944", "15:44–15:54", "ni la nature des sanctions", false},
		{"en", "Is Villepin considering sanctions after the strikes on Cuba?", sanctions, "944", "15:44–15:54", "does not name any officials", false},
		{"fr", "Que souhaite Villepin pour l’ambassadeur des États-Unis après les attaques à Cuba ?", ambassador, "954", "15:54–16:08", "possibilité", false},
		{"en", "Who could be targeted by sanctions over Cuba according to Villepin?", sanctions, "944", "15:44–15:54", "does not name any officials", true},
		{"fr", "Quel obstacle au Conseil de sécurité sur Cuba selon Villepin ?", councils, "657", "21:51–22:07", "veto", true},
		{"en", "What did Villepin say about recalling ambassadors over Cuba?", ambassador, "954", "15:54–16:08", "could recall", true},
	} {
		t.Run(tc.question, func(t *testing.T) {
			r := answerArgsThroughTransports(t, h, answerArgs{Question: tc.question, Language: tc.lang, ExpectedRevision: c.commit})
			expectComparisonFields(t, r.Data, map[string]any{
				"/resultats/0/id": tc.id, "/resultats/0/statut": "orientation",
				"/resultats/0/sources/0/url": "https://www.youtube.com/watch?v=VbYjyLt9CuM&t=" + tc.cue + "s",
			})
			if tc.complete {
				expectComparisonFields(t, r.Data, map[string]any{"/etat": "documente"})
			}
			summary := "/resultats/0/resume"
			if tc.lang == "en" {
				summary = "/presentation/items/0/summary"
			}
			for path, want := range map[string]string{summary: tc.nuance, "/resultats/0/sources/0/passage": tc.passage} {
				value, _ := answerAt(r.Data, path)
				if got, _ := value.(string); !strings.Contains(got, want) {
					t.Errorf("%s ne contient pas %q", path, want)
				}
			}
		})
	}
	for _, q := range []string{
		"What does Villepin say about recalling European ambassadors over Cuba in January?",
		"What conditions does Villepin impose on recalling ambassadors over Cuba?",
		"Who did Villepin name as targets of sanctions over Cuba?",
		"Why did the Security Council fail to act on Cuba according to Villepin?",
		"Does Villepin want to penalize US officials over Cuba in January?",
	} {
		r := answerArgsThroughTransports(t, h, answerArgs{Question: q, Language: "en", ExpectedRevision: c.commit})
		if state, _ := answerAt(r.Data, "/etat"); state == "documente" {
			t.Errorf("Précision non établie : %s", q)
		}
	}
}

func TestPublishedDebateProofBinding(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	n, ok := c.byID["villepin-cuba-condamnation-conseil-securite-conseil-europeen"]
	if !ok {
		t.Skip("édition antérieure à la publication de l’entretien")
	}
	q := c.prepareDebateQuery(answerArgs{Question: "Quel obstacle au Conseil de sécurité sur Cuba selon Villepin ?"}, "fr")
	item := c.measureAnswer(c.Measures[n])
	if q == nil || !c.coversDebatePosition(*q, item) {
		t.Fatal("preuve initiale manquante")
	}
	for label, change := range map[string]func(*answerItem){
		"version":     func(v *answerItem) { v.Version += "-old" },
		"attribution": func(v *answerItem) { v.Person = "" },
		"lien":        func(v *answerItem) { v.Sources[0].URL += "1" },
		"minutage":    func(v *answerItem) { v.Sources[0].Passage = "00:00" },
		"resume":      func(v *answerItem) { v.Summary += "." },
		"reference":   func(v *answerItem) { v.Sources = append(v.Sources, v.Sources[0]) },
	} {
		variant := item
		variant.Sources = append([]answerSource(nil), item.Sources...)
		change(&variant)
		if c.coversDebatePosition(*q, variant) {
			t.Errorf("preuve acceptée malgré la modification de %s", label)
		}
	}
}

func TestDebateEventContext(t *testing.T) {
	item := answerItem{Title: "Réaction aux frappes sur un pays", Summary: "Le candidat évoque les frappes en Syrie.", Status: "orientation"}
	for _, tc := range []struct {
		topic string
		want  bool
	}{
		{"apres les attaques en syrie", true},
		{"after the strikes on syrie", true},
		{"apres les frappes au liban", false},
		{"apres les frappes en irak", false},
		{"apres la retraite", false},
		{"apres un an apres les frappes en syrie", false},
		{"after the strikes on syrie if elected", false},
	} {
		if got := debateEventMatches(tc.topic, item); got != tc.want {
			t.Errorf("%s : %t", tc.topic, got)
		}
	}
}
