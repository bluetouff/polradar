package main

import (
	"slices"
	"testing"
)

func TestPublishedReferenceAnswers(t *testing.T) {
	c, err := (&store{root: publishedSite(t)}).load()
	if err != nil {
		t.Fatal(err)
	}
	if c.commit == answerLegacyCommit {
		t.Skip("édition de compatibilité antérieure aux relevés courants")
	}
	const eurostat = "https://ec.europa.eu/eurostat/databrowser/view/prc_hicp_minr/default/table?lang=fr"
	const insee = "https://www.insee.fr/fr/statistiques/9118603"
	for _, tt := range []struct {
		name, question, intent, state, id, url string
		values                                 []string
	}{
		{
			"métadonnées de la série",
			"L’indicateur « Inflation harmonisée » de Polradar vient d’Eurostat. Quelle est son unité et à quel rythme la série est-elle publiée ?",
			"economie", "documente", "inflation", eurostat, []string{"%", "mensuelle"},
		},
		{
			"fréquence seule",
			"Quelle est la fréquence de publication de l’inflation harmonisée ?",
			"economie", "documente", "inflation", eurostat, []string{"mensuelle"},
		},
		{
			"dernière observation",
			"Quel est le dernier taux d’inflation harmonisée ?",
			"economie", "documente", "inflation", eurostat, nil,
		},
		{
			"périmètre inconnu",
			"Quelle est la fréquence de publication de l’inflation harmonisée en Allemagne ?",
			"economie", "ambigu", "", "", nil,
		},
		{
			"chiffre officiel cité",
			"Pour la déclaration de Jean-Pierre Farandou sur le chômage au troisième trimestre 2026, quel taux officiel Polradar affiche-t-il ?",
			"verification", "documente", "farandou-chomage-t3-2026", insee, []string{"8.2"},
		},
		{
			"trimestre non documenté",
			"Pour la déclaration de Jean-Pierre Farandou sur le chômage au deuxième trimestre 2026, quel taux officiel Polradar affiche-t-il ?",
			"verification", "hors-perimetre", "", "", nil,
		},
	} {
		t.Run(tt.name, func(t *testing.T) {
			value, empty, err := c.answer(answerArgs{Question: tt.question, ExpectedRevision: c.commit})
			if err != nil {
				t.Fatal(err)
			}
			result := value.(documentaryAnswer)
			if result.State != tt.state || result.Intent != tt.intent || empty != (tt.id == "") {
				t.Fatalf("réponse inattendue : %+v", result)
			}
			if empty {
				return
			}
			if len(result.Results) != 1 || result.Results[0].ID != tt.id || len(result.Results[0].Facts) == 0 {
				t.Fatalf("résultat ou faits manquants : %+v", result.Results)
			}
			item := result.Results[0]
			values := make([]string, 0, len(item.Facts))
			for _, fact := range item.Facts {
				values = append(values, fact.Value)
				if !slices.ContainsFunc(item.Sources, func(source answerSource) bool {
					return source.ID == fact.SourceID && source.URL == tt.url
				}) {
					t.Fatalf("preuve primaire manquante pour %+v : %+v", fact, item.Sources)
				}
			}
			if tt.values != nil && !slices.Equal(values, tt.values) {
				t.Fatalf("chiffres inattendus : %+v", item.Facts)
			}
		})
	}
}
