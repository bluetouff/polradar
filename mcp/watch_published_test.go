package main

import (
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"
)

// This tests structured responses, not the prose produced downstream by a model.
func TestPublishedWatchQuestions(t *testing.T) {
	data := publishedStore(t)
	c, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	h := protocol(data, openUsage(t.TempDir(), time.Now()))
	run := func(tool string, args watchParams, want string) watchResult {
		t.Helper()
		return watchCall(t, h, tool, args, c.commit, want)
	}
	r, err := c.watchRegister()
	if err != nil {
		t.Fatal(err)
	}
	const duel = "cite-duel-20261215"
	const scores = "cite-progression-20261215"
	const rank = "cite-deuxieme-20261215"
	if c.commit == answerLegacyCommit {
		if r != nil {
			t.Fatal("Registre inattendu dans l’archive de compatibilité")
		}
		for _, tool := range watchNames {
			run(tool, watchParams{"ref": duel}, "lecture-indisponible")
		}
		return
	}
	if r == nil || len(r.Sujets) < 12 || len(r.Evenements) == 0 {
		t.Fatal("Registre de veille incomplet")
	}

	// The twelve approved questions must preserve the exact editorial wording and scope.
	for _, ref := range []string{duel, scores, rank, "philippe-retraites", "roussel-retraites", "melenchon-retraite", "lepen-tva-energie", "groupe-rn-aide-medicale", "roussel-logements", "ruffin-logements", "melenchon-smic", "melenchon-autonomie"} {
		subject := r.subjects[ref]
		if subject == nil {
			t.Fatalf("Référence manquante %s", ref)
		}
		a := run(verifyTool, watchParams{"question": subject.Question, "format": "dossier"}, "ok")
		if len(a.Resultats) != 1 {
			t.Fatalf("Lecture non unique %s", ref)
		}
		v := a.Resultats[0]
		if v.Ref != ref || v.URL != subject.URL || v.Nature != "actuel" || v.Date != subject.Date || v.Apres != subject.Reponse || v.Etat != subject.Etat ||
			!slices.Equal(v.Candidats, subject.Candidats) || !slices.Equal(v.Limites, subject.Limites) || len(v.Pieces) == 0 || !slices.Equal(v.Pieces, subject.Pieces) {
			t.Fatalf("Réponse différente du dossier %s", ref)
		}
		if ref == "groupe-rn-aide-medicale" && len(v.Candidats) != 0 {
			t.Fatal("Texte du groupe attribué à une candidature")
		}
		if ref == "roussel-retraites" || ref == "lepen-tva-energie" {
			compact := run(verifyTool, watchParams{"ref": ref}, "ok")
			scrutin := "16/scrutins/1240"
			if ref == "lepen-tva-energie" {
				scrutin = "17/scrutins/4038"
			}
			if !slices.ContainsFunc(compact.Resultats[0].Pieces, func(p watchPiece) bool {
				return p.URL == "https://www.assemblee-nationale.fr/dyn/"+scrutin
			}) {
				t.Fatal("Scrutin décisif absent du format court", ref)
			}
		}
	}
	// A tally on its own does not show why the answer is no.
	exception := run(verifyTool, watchParams{"ref": duel, "date": "2026-12-08", "format": "court"}, "ok").Resultats[0]
	if len(exception.Pieces) != 2 || !strings.Contains(exception.Pieces[0].Passage, "Mélenchon 20 % · David Lisnard 22 %") || !strings.Contains(exception.Pieces[1].Passage, "Mélenchon 18 % · David Lisnard 18 %") {
		t.Fatal("L’exception et l’égalité doivent rester visibles dans la réponse courte du 8 décembre")
	}
	paires := run(verifyTool, watchParams{"ref": scores, "date": "2026-12-15", "format": "dossier"}, "ok").Resultats[0]
	if len(paires.Pieces) != 13 {
		t.Fatal("Six paires attendues avec le lien de vérification")
	}
	for i := range 6 {
		nom := fmt.Sprintf("Paire %d sur 6", i+1)
		debut, fin := paires.Pieces[2*i], paires.Pieces[2*i+1]
		if !strings.Contains(debut.Passage, nom) || !strings.Contains(fin.Passage, nom) || !strings.Contains(debut.Passage, "Mêmes candidatures") || !strings.Contains(debut.Passage, "David Lisnard") || debut.URL == fin.URL {
			t.Fatal("Deux terrains vérifiables et la liste commune sont nécessaires", nom)
		}
	}
	garantie := run(verifyTool, watchParams{"ref": "melenchon-autonomie", "format": "court"}, "ok").Resultats[0]
	if garantie.Etat != "indeterminee" || len(garantie.Pieces) != 2 || !strings.Contains(garantie.Pieces[0].Passage, "1 063 euros") || !strings.Contains(garantie.Pieces[1].Passage, "1 337 euros par mois pour une personne seule") {
		t.Fatal("Les deux montants et la réserve de comparabilité sont nécessaires")
	}
	// Thirteen dated cases. A frozen edition and a fresh calculation may share a day.
	for _, tc := range []struct{ tool, ref, date, nature, contains string }{
		{verifyTool, duel, "2026-11-30", "reconstitution", "32 des 32"},
		{verifyTool, duel, "2026-12-01", "reconstitution", "35 des 36"},
		{verifyTool, duel, "2026-12-15", "edition", "38 des 44"},
		{verifyTool, scores, "2026-12-15", "edition", "6 hausses"},
		{verifyTool, rank, "2026-12-15", "edition", "Impossible de conclure"},
		{changesTool, "roussel-retraites", "2023-03-20", "document", "motion"},
		{changesTool, "lepen-tva-energie", "2025-11-20", "document", "amendement"},
		{changesTool, "philippe-retraites", "2026-12-09", "document", "capitalisation"},
		{changesTool, "ruffin-logements", "2018-06-12", "document", "Ruffin"},
		{changesTool, "roussel-logements", "2018-06-12", "document", "Roussel"},
		{briefingTool, duel, "2026-12-15", "reconstitution", "35 des 36"},
		{briefingTool, "philippe-retraites", "2013-10-15", "document", "retraites"},
		{briefingTool, "lepen-tva-energie", "2025-11-20", "document", "amendement"},
	} {
		args := watchParams{"ref": tc.ref, "date": tc.date}
		if tc.tool == briefingTool && tc.ref == duel {
			args["depuis"] = "2026-11-30"
			args["niveau"] = "verifier"
		}
		a := run(tc.tool, args, "ok")
		if len(a.Resultats) == 0 {
			t.Fatalf("Aucun résultat %s/%s", tc.ref, tc.date)
		}
		v := a.Resultats[0]
		if v.Nature != tc.nature || v.Ref != tc.ref || !strings.Contains(v.Apres, tc.contains) || v.Date > tc.date || len(v.Pieces) == 0 ||
			tc.tool != briefingTool && v.Date != tc.date || tc.nature == "edition" && !commitID.MatchString(v.Edition) {
			t.Fatalf("Lecture incorrecte %s/%s : %s %s", tc.ref, tc.date, v.Nature, v.Date)
		}
	}
	for _, q := range []string{"Mélenchon", "Lisnard", "logements", "Roussel", "60 ans", "retraites", "Jean Luc", "comparables", "voté", "ans"} {
		a := run(verifyTool, watchParams{"question": q}, "a-preciser")
		if len(a.Suggestions) < 2 {
			t.Fatalf("Alternatives manquantes pour %s", q)
		}
	}
	if a := run(verifyTool, watchParams{"question": "départ"}, "a-preciser"); len(a.Suggestions) == 0 {
		t.Fatal("Un mot du libellé ne justifie pas une réponse, même avec une seule correspondance")
	}
	// No intervening interpolation and no reconstruction of a political position
	// solely from the presence of a dated speech, correction or vote.
	for _, tc := range [][2]string{{duel, "1900-01-01"}, {scores, "1900-01-01"}, {rank, "1900-01-01"}, {"philippe-retraites", "2026-12-09"}, {"philippe-retraites", "2026-11-17"}, {"roussel-retraites", "2023-03-20"}, {"lepen-tva-energie", "2025-11-20"}, {"ruffin-logements", "2018-06-12"}, {"roussel-logements", "2018-06-12"}, {"melenchon-smic", "2026-11-18"}} {
		run(verifyTool, watchParams{"ref": tc[0], "date": tc[1]}, "lecture-indisponible")
	}
	for i, tc := range []struct {
		tool string
		args watchParams
	}{
		{verifyTool, watchParams{"ref": duel}},
		{verifyTool, watchParams{"ref": "philippe-retraites", "format": "dossier"}},
		{changesTool, watchParams{"domaine": "radar", "limit": 1, "offset": 1}},
		{changesTool, watchParams{"domaine": "programme"}},
		{briefingTool, watchParams{"niveau": "verifier"}},
	} {
		tc.args["expectedRevision"] = fmt.Sprintf("%040x", i+1)
		run(tc.tool, tc.args, "revision_changee")
		delete(tc.args, "offset")
		tc.args["expectedRevision"] = c.commit
		if len(run(tc.tool, tc.args, "ok").Resultats) == 0 {
			t.Fatal("Reprise impossible", tc.tool)
		}
	}
	t.Log("50 cas MCP validés : 25 lectures, 10 demandes de précision, 10 dates sans preuve, 5 reprises de révision")
}
