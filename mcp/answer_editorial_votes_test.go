package main

import (
	"encoding/json"
	"testing"
	"time"
)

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
		{"senat-2026-254", "Au Sénat, combien de voix contre en seconde lecture sur la nationalisation d’ArcelorMittal ?", "114", "230", "0", "rejeté"},
		{"senat-2026-260", "Quel décompte au Sénat pour les amendements de suppression de l’article sur les peines minimales pour les policiers ?", "326", "18", "0", "adopté"},
		{"senat-2026-252", "Le 9 décembre 2026, quel décompte au Sénat sur la défiscalisation des pensions alimentaires ?", "343", "0", "0", "adopté"},
		{"an17-10400", "Combien de voix pour au vote sur l’éco-PTZ et la rénovation énergétique ?", "64", "0", "54", "adopté"},
		{"an17-10382", "Quel décompte à l’Assemblée pour le compromis sur l’aide sociale à l’enfance ?", "321", "5", "138", "adopté"},
	} {
		t.Run(tc.id, func(t *testing.T) {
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
			for _, fact := range item.Facts {
				want, ok := facts[fact.Label]
				if !ok || fact.ValeurCitable != want || fact.URLSource != row.Source || fact.Period != row.Date {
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
