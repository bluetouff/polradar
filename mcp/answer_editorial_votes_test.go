package main

import (
	"encoding/json"
	"testing"
	"time"
)

func TestLegislativeOutcomeIntent(t *testing.T) {
	for _, tc := range []struct {
		question string
		vote     bool
	}{
		{"La proposition de loi sur l’accès gratuit aux bibliothèques a-t-elle été adoptée ?", true},
		{"Le texte sur les médiathèques est-il passé ?", true},
		{"Comment le Sénat a-t-il tranché sur les bibliothèques ?", true},
		{"Les députés ont-ils supprimé l’article 8 sur les bibliothèques ?", true},
		{"Le Sénat a-t-il rétabli l’article premier ?", true},
		{"Les députés ont-ils retiré l’article 3 de leur programme ?", false},
		{"Que proposent les députés pour les bibliothèques ?", false},
		{"Quel programme a été adopté par les députés du parti ?", false},
		{"Les députés ont-ils adopté le troisième programme national de renouvellement urbain ?", true},
		{"Le programme de renouvellement urbain a-t-il été adopté par les députés ?", true},
		{"Les députés du parti ont-ils adopté leur programme de campagne sur le renouvellement urbain ?", false},
		{"Quelles intentions de vote mesure ce sondage pour les députés ?", false},
	} {
		if got := answerIntent(normalize(tc.question), nil, ""); (got == "scrutin") != tc.vote {
			t.Errorf("%s : intention %s", tc.question, got)
		}
	}
}

func TestNumberedBallotChamber(t *testing.T) {
	for _, tc := range []struct{ id, institution, chamber, legislature, want string }{
		{"senat-2025-34", "senat", "senat", "", "34"},
		{"senat-2025-34", "senat", "", "", ""},
		{"senat-2025-34", "senat", "senat", "17", ""},
		{"senat-2025-34", "assemblee", "senat", "", ""},
		{"senat-2025-34x", "senat", "senat", "", ""},
		{"an17-34", "assemblee", "senat", "", ""},
		{"an17-34", "assemblee", "", "", "34"},
		{"VTANR5L17V34", "assemblee", "assemblee", "16", ""},
		{"VTANR5L17V34", "assemblee", "assemblee", "17", "34"},
	} {
		got := numberedBallot(&actRow{ID: tc.id, Institution: tc.institution}, tc.chamber, tc.legislature)
		if got != tc.want {
			t.Errorf("%+v : numéro %q", tc, got)
		}
	}
}

func TestEditorialArticleSuffix(t *testing.T) {
	const title = "amendement de suppression de l article 16 bis"
	for _, article := range []string{"article 16", "article 16 ter", "article 16 quater"} {
		if matchesEditorialVoteScope(article, title) {
			t.Errorf("%s ne doit pas viser l’article 16 bis", article)
		}
	}
}

func TestEditorialBallotSubjectScope(t *testing.T) {
	first := actRow{ID: "older", Nature: "vote", Institution: "senat", Date: "2025-11-18",
		text: "premiere lecture", AnswerSubjects: [][]string{{"acces gratuit"}, {"mediatheques", "bibliotheques"}}}
	second := actRow{ID: "newer", Nature: "vote", Institution: "assemblee", Date: "2026-03-19",
		text: "deuxieme lecture", AnswerSubjects: first.AnswerSubjects}
	index := &actIndex{Actes: []actRow{first, second}}
	for _, tc := range []struct {
		text, dayMonth, want string
		count                int
	}{
		{"decompte du vote sur les bibliotheques", "", "", 0},
		{"decompte du vote sur l acces gratuit aux bibliotheques", "", "", 2},
		{"decompte des deputes sur l acces gratuit aux bibliotheques", "", "newer", 1},
		{"voix du senat pour l acces gratuit aux mediatheques en novembre 2025", "", "older", 1},
		{"voix du senat pour l acces gratuit aux mediatheques en novembre 2026", "", "", 0},
		{"decompte de l acces gratuit aux mediatheques", "-03-18", "", 0},
		{"votes du senat en deuxieme lecture sur l acces gratuit aux bibliotheques", "", "", 0},
		{"vote en 2025 sur l acces gratuit aux bibliotheques", "", "older", 1},
		{"vote sur le texte de la cmp sur l acces gratuit aux bibliotheques", "", "", 0},
		{"vote sur l amendement sur l acces gratuit aux mediatheques", "", "", 0},
		{"vote sur l article unique sur l acces gratuit aux bibliotheques", "", "", 0},
	} {
		got := matchingEditorialBallots(index, dataArgs{Nature: "vote"}, tc.text, tc.dayMonth)
		if len(got) != tc.count || tc.count == 1 && got[0].ID != tc.want {
			t.Errorf("%q : %v, attendu %d correspondance(s) %q", tc.text, got, tc.count, tc.want)
		}
	}
}

func TestPublishedEditorialVoteAnswer(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	index, err := c.actIndex()
	if err != nil {
		t.Fatal(err)
	}
	rows := make(map[string]actRow)
	for _, row := range index.Actes {
		if len(row.AnswerSubjects) > 0 {
			rows[row.ID] = row
		}
	}
	if len(rows) == 0 {
		t.Skip("édition antérieure aux sujets des scrutins")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, tc := range []struct {
		id, question, forVotes, against, abstained, decision string
	}{
		{"senat-2026-263", "Quel résultat au scrutin 263 du Sénat sur NIS 2 ?", "342", "1", "1", "adopté"},
		{"senat-2026-263", "Quel est le résultat du scrutin public n° 263 au Sénat le 15 décembre 2026 ?", "342", "1", "1", "adopté"},
		{"an17-9794", "Les députés ont-ils supprimé l’article 16 bis sur le chiffrement des messageries ?", "69", "37", "1", "adopté"},
		{"senat-2026-254", "Au Sénat, combien de voix contre en seconde lecture sur la nationalisation d’ArcelorMittal ?", "114", "230", "0", "rejeté"},
		{"senat-2026-260", "Quel décompte au Sénat pour les amendements de suppression de l’article sur les peines minimales pour les policiers ?", "326", "18", "0", "adopté"},
		{"senat-2026-252", "Le 9 décembre 2026, quel décompte au Sénat sur la défiscalisation des pensions alimentaires ?", "343", "0", "0", "adopté"},
		{"an17-10400", "Combien de voix pour au vote sur l’éco-PTZ et la rénovation énergétique ?", "64", "0", "54", "adopté"},
		{"an17-10382", "Quel décompte à l’Assemblée pour le compromis sur l’aide sociale à l’enfance ?", "321", "5", "138", "adopté"},
		{"an17-10382", "Le compromis sur la protection de l’enfance a-t-il été adopté par les députés ?", "321", "5", "138", "adopté"},
		{"senat-2026-254", "Comment le Sénat a-t-il voté sur la nationalisation d’ArcelorMittal ?", "114", "230", "0", "rejeté"},
		{"an17-10439", "Les députés ont-ils adopté le troisième programme national de renouvellement urbain ?", "98", "42", "25", "adopté"},
		{"an17-10451", "Les députés ont-ils adopté les dérogations au PLU pour les opérations d’intérêt local ?", "89", "27", "35", "adopté"},
		{"an17-10452", "Les députés ont-ils adopté la reconstruction après un sinistre de grande ampleur ?", "122", "0", "18", "adopté"},
		{"an17-10425", "Les députés ont-ils approuvé l’information des victimes en cas de sortie de détention ?", "312", "0", "0", "adopté"},
		{"an17-10425", "Quel est le résultat du scrutin sur l’alerte des victimes en cas de remise en liberté ?", "312", "0", "0", "adopté"},
		{"an17-10425", "Vote du 14 décembre sur l’information des victimes avant une libération", "312", "0", "0", "adopté"},
		{"an17-10428", "Quel résultat au scrutin 10428 sur l’épargne salariale à l’Assemblée nationale ?", "63", "174", "3", "rejeté"},
		{"an17-10429", "Quel est le résultat du scrutin 10429 ?", "325", "159", "5", "adopté"},
		{"an17-10429", "Combien de voix pour, contre et d’abstentions au scrutin 10429 ?", "325", "159", "5", ""},
		{"an17-10428", "Les députés ont-ils adopté la motion de rejet préalable sur l’épargne salariale ?", "63", "174", "3", "rejeté"},
		{"an17-10429", "Les députés ont-ils adopté le compromis sur le déblocage de l’épargne salariale ?", "325", "159", "5", "adopté"},
	} {
		t.Run(tc.question, func(t *testing.T) {
			if tc.id == "an17-10425" && c.Meta.Updated < "2026-12-14" {
				t.Skip("édition antérieure au scrutin sur l’information des victimes")
			}
			response := answerThroughTransports(t, h, tc.question, c.commit)
			body, err := json.Marshal(response.Data)
			if err != nil {
				t.Fatal(err)
			}
			var answer documentaryAnswer
			if err := json.Unmarshal(body, &answer); err != nil {
				t.Fatal(err)
			}
			if answer.State != "documente" || answer.Intent != "scrutin" || len(answer.Results) != 1 {
				t.Fatalf("scrutin non résolu : %s", body)
			}
			item, row := answer.Results[0], rows[tc.id]
			if item.ID != tc.id || item.Title != row.Titre || item.Date != row.Date || len(item.Sources) != 1 || item.Sources[0].URL != row.Source {
				t.Fatalf("objet ou référence incorrects : %+v", item)
			}
			facts := map[string]string{"Voix pour": tc.forVotes, "Voix contre": tc.against, "Abstentions": tc.abstained, "Issue du scrutin": tc.decision}
			if tc.decision == "" {
				delete(facts, "Issue du scrutin")
			}
			for _, fact := range item.Facts {
				want, ok := facts[fact.Label]
				if !ok || fact.ValeurCitable != want || fact.URLSource != row.Source || fact.SourceID != row.ID || fact.Period != row.Date {
					t.Errorf("fait incorrect : %+v", fact)
				}
				delete(facts, fact.Label)
			}
			if len(facts) != 0 {
				t.Errorf("faits absents : %v", facts)
			}
		})
	}
}

func TestPublishedEditorialVoteExclusions(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, question := range []string{
		"Quel était le vote du Sénat sur l’information des victimes avant une libération ?",
		"Vote du 13 décembre 2026 sur l’information des victimes avant une libération",
		"Vote sur l’article premier relatif à la libération de l’agresseur et à l’information des victimes",
		"Vote sur les victimes",
		"Vote sur l’indemnisation des victimes de violences sexistes et sexuelles",
	} {
		out := answerThroughTransports(t, h, question, c.commit)
		body, err := json.Marshal(out.Data)
		if err != nil {
			t.Fatal(err)
		}
		var answer documentaryAnswer
		if err := json.Unmarshal(body, &answer); err != nil {
			t.Fatal(err)
		}
		for _, item := range answer.Results {
			if item.ID == "an17-10425" && len(item.Facts) > 0 {
				t.Errorf("%s : décompte hors périmètre : %+v", question, item)
			}
		}
	}
}

func TestDossierTallyRequiresOneScopedBallot(t *testing.T) {
	var vote record
	if err := json.Unmarshal([]byte(`{"ballotId":"vote-a","title":"Accord sur les lignes ferroviaires régionales","chamber":"parlement-europeen","date":"2025-03-07","decision":"adopte","source":{"title":"Compte rendu","url":"https://example.org/votes.pdf","locator":"Pages 8 et 9"},"tally":{"for":41,"against":12,"abstained":0}}`), &vote); err != nil {
		t.Fatal(err)
	}
	c := &snapshot{editorial: &dossiers{Votes: []record{vote, vote}}}
	check := func(topic string, want bool) {
		out := newDocumentaryAnswer("scrutin")
		found, err := c.dossierTally(&out, dataArgs{Institution: "parlement-europeen"}, normalize(topic), "", []voteAnswerField{{key: "abstention", label: "Abstentions"}})
		if err != nil || found != want {
			t.Fatalf("%s : %v %v", topic, found, err)
		}
		if found {
			out.bindFactCitations()
			fact := out.Results[0].Facts[0]
			if fact.Value != "0" || fact.URLSource != "https://example.org/votes.pdf#page=8" {
				t.Fatalf("preuve incorrecte %+v", fact)
			}
		}
	}
	const q = "Abstentions sur les lignes ferroviaires en mars 2025"
	check(q, true)
	check("Abstentions sur les lignes ferroviaires en mai 2025", false)
	check("Abstentions sur les lignes maritimes en mars 2025", false)
	check("Abstentions sur les lignes ferroviaires", false)
	check("Abstentions sur l’amendement aux lignes ferroviaires en mars 2025", false)
	other := record{}
	for key, value := range vote {
		other[key] = value
	}
	other["ballotId"] = json.RawMessage(`"vote-b"`)
	c.editorial.Votes = append(c.editorial.Votes, other)
	check(q, false)
}

func TestEditorialBallotReferences(t *testing.T) {
	row := &actRow{ID: "archive", EditorialID: "vote-a", Institution: "parlement-europeen", Date: "2025-03-07", Titre: "Libellé court"}
	var vote record
	if err := json.Unmarshal([]byte(`{"ballotId":"vote-a","title":"Accord sur les lignes ferroviaires régionales","chamber":"parlement-europeen","date":"2025-03-07","decision":"adopte","source":{"title":"Compte rendu","url":"https://www.europarl.europa.eu/votes.pdf","locator":"Pages 8 et 9"},"tally":{"for":41,"against":12,"abstained":0}}`), &vote); err != nil {
		t.Fatal(err)
	}
	resolved, ref, err := resolveEditorialBallot(row, []record{vote, vote})
	if err != nil || row.ID != "archive" || row.Titre != "Libellé court" || resolved.ID != "vote-a" || resolved.Titre != vote.str("title") || ref.URL != "https://www.europarl.europa.eu/votes.pdf#page=8" {
		t.Fatalf("raccordement au dossier : %+v %+v %v", resolved, ref, err)
	}
	for _, patch := range []string{
		`{"date":"2025-04-07"}`, `{"chamber":"assemblee"}`, `{"title":"Autre décision"}`,
		`{"source":{"title":"Compte rendu","url":"https://www.europarl.europa.eu/votes.pdf","locator":"Page 9"}}`,
		`{"source":{"title":"Compte rendu","url":"https://example.org/votes.pdf","locator":"Page 8"}}`,
	} {
		other := record{}
		for k, v := range vote {
			other[k] = v
		}
		if err := json.Unmarshal([]byte(patch), &other); err != nil {
			t.Fatal(err)
		}
		for _, records := range [][]record{{vote, other}, {other, vote}} {
			if _, _, err := resolveEditorialBallot(row, records); err == nil {
				t.Errorf("référence contradictoire acceptée : %s", patch)
			}
		}
	}
	for _, scope := range []string{"article 15", "ensemble du texte", "deuxieme partie"} {
		if matchesEditorialVoteScope(scope, "article 12 de la premiere partie") {
			t.Errorf("périmètre accepté : %s", scope)
		}
	}
}

func TestPublishedEditorialVoteLinks(t *testing.T) {
	c, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	index, err := c.actIndex()
	if err != nil {
		t.Fatal(err)
	}
	d, err := c.dossiers()
	if err != nil {
		t.Fatal(err)
	}
	seen := map[string]bool{}
	for i := range index.Actes {
		row := &index.Actes[i]
		if row.EditorialID == "" {
			continue
		}
		resolved, ref, err := resolveEditorialBallot(row, d.Votes)
		if err != nil {
			t.Fatalf("%s : %v", row.ID, err)
		}
		summary, err := c.editorialRollSummary(resolved)
		if err != nil || summary.decision == "" || summary.sourceID != ref.ID || summary.counts["pour"] == nil {
			t.Errorf("%s : décompte incomplet", row.ID)
		}
		if isCensureMotion(resolved) {
			if summary.counts["majorite"] == nil || resolved.sessionURL == "" {
				t.Errorf("%s : majorité ou séance absente", row.ID)
			}
		} else if summary.counts["contre"] == nil || summary.counts["abstention"] == nil {
			t.Errorf("%s : décompte ordinaire incomplet", row.ID)
		}
		seen[resolved.ID] = true
	}
	if len(seen) == 0 {
		t.Skip("édition antérieure au rattachement des scrutins")
	}
	for _, v := range d.Votes {
		if !seen[v.str("ballotId")] {
			t.Errorf("scrutin sans sujet : %s", v.str("ballotId"))
		}
	}
}

func TestPublishedEditorialVoteChambers(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	index, err := c.actIndex()
	if err != nil {
		t.Fatal(err)
	}
	var linked bool
	for _, row := range index.Actes {
		if row.EditorialID != "" {
			linked = true
			break
		}
	}
	if !linked {
		t.Skip("édition antérieure au rattachement des scrutins")
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	for _, tc := range []struct {
		institution, id, favorable string
	}{
		{"l’Assemblée nationale", "an15-2059", "266"},
		{"le Parlement européen", "pe8-20170215-ceta", "408"},
	} {
		out := answerThroughTransports(t, h, "Quelle décision a prise "+tc.institution+" lors du scrutin sur le CETA ?", c.commit)
		expectComparisonFields(t, out.Data, map[string]any{
			"/etat": "documente", "/couverture/total": float64(1), "/resultats/0/id": tc.id,
			"/resultats/0/chiffres/0/libelle": "Voix pour", "/resultats/0/chiffres/0/valeurCitable": tc.favorable,
			"/resultats/0/chiffres/0/sourceId": tc.id,
		})
	}
	out := answerThroughTransports(t, h, "Quelle décision a été prise lors du scrutin sur le CETA ?", c.commit)
	expectComparisonFields(t, out.Data, map[string]any{"/etat": "ambigu"})
	if _, ok := answerAt(out.Data, "/resultats/0/chiffres/0"); ok {
		t.Fatal("décompte attribué sans institution")
	}
}
