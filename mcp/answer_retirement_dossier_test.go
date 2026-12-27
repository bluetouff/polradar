package main

import (
	"testing"
	"time"
)

func TestPublishedRetirementDossier(t *testing.T) {
	store := publishedStore(t)
	c, err := store.load()
	if err != nil {
		t.Fatal(err)
	}
	h := handler(store, openUsage(t.TempDir(), time.Now()))
	const roussel = "Que propose Fabien Roussel sur la retraite à 60 ans, quel vote du 20 mars 2023 s’y rapporte et quel droit s’applique le 1er septembre 2026 à une pension du régime général pour la génération 1964 ?"
	if c.commit == answerLegacyCommit {
		out := answerThroughTransports(t, h, roussel, c.commit)
		expectComparisonFields(t, out.Data, map[string]any{
			"/etat": "partiel", "/resultats/0/versionId": "roussel-retraites-1-v2",
			"/resultats/1/id": "an16-1240", "/resultats/1/relation/qualification": "texte-plus-large",
			"/volets/2/etat": "partiel", "/volets/2/motif": "collection_indisponible",
		})
		if _, ok := answerAt(out.Data, "/resultats/2"); ok {
			t.Fatal("Barème juridique publié sans source de cette édition")
		}
		return
	}
	const philippe = "Que propose Édouard Philippe sur les retraites, quel vote du 15 octobre 2013 s’y rapporte et quel droit s’applique le 31 août 2026 à une pension du régime général pour la génération 1964 ?"
	const melenchon = "Que propose Jean-Luc Mélenchon sur les retraites, quel vote s’y rapporte et quel droit s’applique le 1er septembre 2026 à une pension du régime général pour la génération 1965 ?"
	for _, tc := range []struct {
		name, question string
		want           map[string]any
	}{
		{"roussel", roussel, map[string]any{
			"/etat": "documente", "/resultats/0/versionId": "roussel-retraites-1-v2",
			"/resultats/0/url": "https://polradar.fr/mesures/roussel-retraites-1/#version-2",
			"/resultats/1/id":  "an16-1240", "/resultats/1/chiffres/0/valeur": "pour",
			"/resultats/1/relation/qualification": "texte-plus-large",
			"/resultats/1/sources/0/url":          "https://www.assemblee-nationale.fr/dyn/16/scrutins/1240",
			"/resultats/2/chiffres/0/valeur":      "62 ans et 9 mois", "/resultats/2/chiffres/1/valeur": "170",
			"/resultats/2/chiffres/0/periode": "2026-09-01",
		}},
		{"philippe", philippe, map[string]any{
			"/etat": "documente", "/resultats/0/versionId": "philippe-retraites-1-v3",
			"/resultats/1/id": "an14-647", "/resultats/1/chiffres/0/valeur": "contre",
			"/resultats/1/date": "2013-10-15", "/resultats/2/chiffres/0/valeur": "63 ans",
			"/resultats/2/chiffres/1/valeur": "171", "/resultats/2/chiffres/0/periode": "2026-08-31",
		}},
		{"données partielles", melenchon, map[string]any{
			"/etat": "partiel", "/resultats/0/versionId": "melenchon-retraites-1-v2",
			"/volets/1/motif": "scrutin_non_relie", "/volets/2/motif": "generation_a_preciser",
		}},
		{"citation et naissance explicite", "Que propose Mélenchon pour les retraites, quel scrutin est lié, et quel est le droit applicable le 2026-09-01 à une pension d’une personne née en avril 1965 ? Donne une référence citable.", map[string]any{
			"/volets/1/motif": "scrutin_non_relie", "/resultats/1/chiffres/1/valeur": "171",
			"/liens/1/url": "https://polradar.fr/mesures/melenchon-retraites-1/#version-2",
		}},
		{"scrutin d'une autre date", "Que propose Fabien Roussel sur la retraite à 60 ans, quel vote du 21 mars 2023 s’y rapporte et quel est le droit applicable le 1er septembre 2026 pour la génération 1964 ?", map[string]any{
			"/volets/1/motif": "scrutin_non_relie", "/volets/2/etat": "documente",
		}},
		{"scrutin lié à une version antérieure", "Que propose Bruno Retailleau sur la retraite à 63 ans, quel vote y est lié et quel est le droit en vigueur au 1er septembre 2026 pour la génération 1964 ?", map[string]any{
			"/resultats/0/versionId": "retailleau-retraites-1-v5", "/resultats/1/relation/versionCitee": "retailleau-retraites-1-v2",
			"/resultats/1/relation/versionCourante": "retailleau-retraites-1-v5", "/resultats/1/relation/statut": "version-depassee",
		}},
		{"version demandée séparément", "Que propose Édouard Philippe sur les retraites, quelle version puis-je citer, quel vote est lié et quel droit s’applique le 1er septembre 2026 pour la génération 1964 ?", map[string]any{
			"/etat": "documente", "/resultats/0/versionId": "philippe-retraites-1-v3",
			"/liens/1/url": "https://polradar.fr/mesures/philippe-retraites-1/#version-3",
		}},
		{"régime particulier", "Que propose Fabien Roussel sur la retraite à 60 ans, quel vote est lié et quel droit s’applique le 1er septembre 2026 aux carrières longues pour la génération 1964 ?", map[string]any{
			"/volets/1/etat": "documente", "/volets/2/motif": "regime_non_couvert",
		}},
		{"chambre demandée", "Que propose Fabien Roussel sur la retraite à 60 ans, quel vote au Sénat s’y rapporte et quel droit s’applique le 1er septembre 2026 pour la génération 1964 ?", map[string]any{
			"/volets/1/motif": "scrutin_non_relie", "/volets/2/etat": "documente",
		}},
		{"objet de vote distinct", "Que propose Fabien Roussel sur la retraite à 60 ans, quel vote sur l’article 7 s’y rapporte et quel droit s’applique le 1er septembre 2026 pour la génération 1964 ?", map[string]any{
			"/volets/1/motif": "scrutin_non_relie", "/volets/2/etat": "documente",
		}},
		{"année de scrutin manquante", "Que propose Fabien Roussel sur la retraite à 60 ans, quel vote du 21 mars s’y rapporte et quel droit s’applique le 1er septembre 2026 pour la génération 1964 ?", map[string]any{
			"/volets/1/motif": "date_scrutin_a_preciser", "/volets/2/etat": "documente",
		}},
		{"version distincte demandée", "Que propose Fabien Roussel sur la retraite à 60 ans dans la version 1, quel vote y est lié et quel droit s’applique le 1er septembre 2026 pour la génération 1964 ?", map[string]any{
			"/volets/0/motif": "proposition_non_documentee", "/volets/1/motif": "proposition_a_preciser", "/volets/2/etat": "documente",
		}},
		{"complémentaire", "Que propose Fabien Roussel sur la retraite à 60 ans, quel vote y est lié et quel droit s’applique le 1er septembre 2026 pour la génération 1964 à une retraite complémentaire Agirc-Arrco ?", map[string]any{
			"/volets/1/etat": "documente", "/volets/2/motif": "regime_non_couvert",
		}},
		{"date impossible", "Que propose Fabien Roussel sur la retraite à 60 ans, quel vote est lié et quel droit s’applique le 31 septembre 2026 pour la génération 1964 ?", map[string]any{
			"/volets/1/etat": "documente", "/volets/2/motif": "date_effet_a_preciser",
		}},
		{"date après édition", "Que propose Fabien Roussel sur la retraite à 60 ans, quel vote est lié et quel droit s’applique au 1er septembre 2050 pour la génération 1964 ?", map[string]any{
			"/volets/2/motif": "date_droit_non_documentee",
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			out := answerArgsThroughTransports(t, h, answerArgs{Question: tc.question, Format: "court", ExpectedRevision: c.commit})
			expectComparisonFields(t, out.Data, tc.want)
		})
	}
}
