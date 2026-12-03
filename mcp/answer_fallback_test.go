package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestAnswerDocumentaryRouting(t *testing.T) {
	root := fixture(t)
	api := filepath.Join(root, "api")
	corpusPath := filepath.Join(api, "corpus.json")
	corpus, err := os.ReadFile(corpusPath)
	if err != nil {
		t.Fatal(err)
	}
	proposal := strings.Replace(string(corpus), "Service public", "Inscription au registre associatif obligatoire selon le programme de test", 1)
	proposal = strings.Replace(proposal, `"sources":[`, `"sources":[{"id":"article-registre","title":"Texte du registre","url":"https://example.org/droit/registre","checked":"2026-01-02"},`, 1)
	if err := os.WriteFile(corpusPath, []byte(proposal), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(api, "documentation"), 0700); err != nil {
		t.Fatal(err)
	}
	for path, content := range map[string]string{
		"contrat-donnees.json": `{"version":1,"collections":{"corpus":1,"droit":1,"verifications":1}}`,
		"documentation/droit.json": `{"items":[
			{"id":"registre-associatif","title":"Inscription au registre associatif","page":"/droit/registre/",
				"rules":[{"title":"Inscription","body":"L’inscription est obligatoire.","refs":[
					{"sourceId":"article-registre","label":"Article 2","url":"https://example.org/droit/registre#article-2"}]}]},
			{"id":"gestion-forestiere","title":"Plan de gestion forestière","page":"/droit/foret/",
				"rules":[{"title":"Plan de gestion","body":"Le dossier ne publie aucune référence."}]}
		]}`,
		"documentation/verifications.json": `{"items":[
			{"id":"trafic-portuaire","title":"Trafic portuaire national","speaker":"Exemple","candidate":"exemple",
				"quote":"Le trafic total atteint 30 tonnes.","claimed":"30","observed":"24","unit":"tonnes","period":"Exercice annuel",
				"statement":{"title":"Déclaration","url":"https://example.org/discours#passage"},
				"reference":{"title":"Relevé statistique","url":"https://example.org/statistiques#trafic"}}
		]}`,
	} {
		if err := os.WriteFile(filepath.Join(api, path), []byte(content), 0600); err != nil {
			t.Fatal(err)
		}
	}
	data := &store{root: root}
	snapshot, err := data.load()
	if err != nil {
		t.Fatal(err)
	}
	const legalQuestion = "L’inscription au registre associatif est-elle obligatoire ?"
	competingProposal := newDocumentaryAnswer("proposition")
	if err := snapshot.answerProposals(&competingProposal, legalQuestion, normalize(legalQuestion), nil); err != nil || len(competingProposal.Results) != 1 {
		t.Fatalf("une proposition similaire doit pouvoir concurrencer le dossier juridique : %+v, %v", competingProposal, err)
	}
	h := handler(data, openUsage(t.TempDir(), time.Now()))
	const lawSource = "https://example.org/droit/registre#article-2"
	for _, test := range []struct {
		name, question string
		fields         map[string]any
	}{
		{"droit applicable", legalQuestion, map[string]any{
			"/etat": "documente", "/intention": "juridique",
			"/resultats/0/id": "registre-associatif-1", "/resultats/0/sources/0/url": lawSource,
		}},
		{"valeur officielle", "Exemple évoque le trafic portuaire national. Quel chiffre officiel est publié ?", map[string]any{
			"/etat": "documente", "/intention": "verification", "/resultats/0/id": "trafic-portuaire",
			"/resultats/0/chiffres/1/valeur": "24", "/resultats/0/chiffres/1/sourceId": "trafic-portuaire-reference",
			"/resultats/0/sources/1/url": "https://example.org/statistiques#trafic",
		}},
		{"droit puis programme", "L’inscription au registre associatif est-elle obligatoire ? Que propose Exemple dans la fiche « Étude de cas » ?", map[string]any{
			"/etat": "documente", "/intention": "dossier",
			"/volets/0/volet": "juridique", "/volets/0/indicesResultats/0": float64(0),
			"/volets/1/volet": "proposition", "/volets/1/indicesResultats/0": float64(1),
			"/resultats/0/sources/0/url": lawSource, "/resultats/1/sources/0/url": "https://example.org/programme#section",
		}},
		{"volet sans preuve", "L’inscription au registre associatif est-elle obligatoire ? Que propose Exemple sur la navigation orbitale ?", map[string]any{
			"/etat": "partiel", "/intention": "dossier", "/volets/0/etat": "documente",
			"/volets/1/etat": "sans-resultat", "/resultats/0/sources/0/url": lawSource,
		}},
		{"absence du droit demande", "Le plan de gestion forestière est-il obligatoire ?", map[string]any{
			"/etat": "sans-resultat", "/intention": "proposition",
		}},
		{"date historique", "En 1998, l’inscription au registre associatif était-elle obligatoire ?", map[string]any{
			"/etat": "sans-resultat", "/intention": "proposition",
		}},
		{"chiffre propose", "Quel chiffre officiel propose Exemple dans son programme sur le trafic portuaire national ?", map[string]any{
			"/etat": "sans-resultat", "/intention": "proposition",
		}},
	} {
		t.Run(test.name, func(t *testing.T) {
			result := answerThroughTransports(t, h, test.question, strings.Repeat("a", 40))
			expectComparisonFields(t, result.Data, test.fields)
			if test.fields["/etat"] == "sans-resultat" && !result.Empty {
				t.Fatal("une pièce a été restituée sans preuve du fait demandé")
			}
		})
	}
}
