package main

import (
	"slices"
	"strings"
	"testing"
)

func TestPublishedInterviewAssessmentLevels(t *testing.T) {
	s, err := publishedStore(t).load()
	if err != nil {
		t.Fatal(err)
	}
	if _, found := s.byID["lisnard-evaluations-cm2-sixieme-troisieme"]; !found {
		t.Skip("entretien non publié dans cette édition")
	}
	cases := []struct {
		question string
		want     []string
	}{
		{"Dans l’entretien de David Lisnard avec Anne Coffinier, à quels niveaux du collège veut-il prévoir des évaluations ?", []string{"sixième", "troisième"}},
		{"Selon le podcast de David Lisnard animé par Anne Coffinier, dans quelles classes du primaire prévoit-il des évaluations ?", []string{"CM2"}},
	}
	for _, tc := range cases {
		t.Run(tc.question, func(t *testing.T) {
			raw, _, err := s.answer(answerArgs{Question: tc.question})
			if err != nil {
				t.Fatal(err)
			}
			result := raw.(documentaryAnswer)
			if result.State != "documente" || len(result.Results) != 1 {
				t.Fatalf("une seule fiche attendue: %+v", result)
			}
			item := result.Results[0]
			wantedURL := s.bySource["lisnard-entretien-destinee-education"].URL
			if len(item.Sources) != 1 || item.Sources[0].URL != wantedURL {
				t.Fatalf("une seule source d’entretien attendue: %+v", item.Sources)
			}
			var values []string
			for _, fact := range item.Facts {
				if fact.URLSource != wantedURL {
					t.Fatalf("fait sans son passage: %+v", fact)
				}
				values = append(values, fact.ValeurCitable)
			}
			if !slices.Equal(values, tc.want) {
				t.Fatalf("niveaux: %v, attendus %v", values, tc.want)
			}
			different := strings.Replace(tc.question, "Anne Coffinier", "Claude Étranger", 1)
			probe := newDocumentaryAnswer("proposition")
			if s.answerSchoolAssessmentLevels(&probe, s.people["lisnard"], different, normalize(different)) {
				t.Fatal("les niveaux d’un entretien ont été rattachés à un autre")
			}
		})
	}
}
