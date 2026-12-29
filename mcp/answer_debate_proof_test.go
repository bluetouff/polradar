package main

import (
	"strings"
	"testing"
)

func TestDebatePositionRequiresCorroboratedRole(t *testing.T) {
	// Synthetic evidence, independent of the current list of candidates.
	const councils = "Que le Conseil de sécurité de l'ONU et le Conseil européen condamnent les frappes en Syrie. Les États-Unis peuvent opposer leur veto au Conseil de sécurité."
	const councilsEN = "Seek condemnation of the strikes on Syria by the UN Security Council and the European Council. The United States can veto a resolution in the Security Council."
	const first = "01:40 · Demande de condamnation dans les deux conseils."
	const both = first + " À 08:15, possibilité d'un veto."
	const study = "Les pays étudient des sanctions contre des responsables américains en Syrie. Le texte ne précise ni les personnes ni les mesures."
	const studyEN = "Examining sanctions against US officials in Syria. The speaker does not name any officials."
	const targets = "05:10 · Étudier des sanctions contre des responsables américains."
	const envoy = "Sur la convocation de l'ambassadeur des États-Unis à Paris après les frappes en Syrie, elle dit la souhaiter."
	const envoyEN = "She would like France to summon the US ambassador in Paris after the strikes on Syria."
	const summons = "03:20 · Question sur la convocation."
	for _, tc := range []struct {
		question, fr, en, cue string
		want                  bool
	}{
		{"Quels conseils veut-elle saisir pour condamner les frappes en Syrie ?", councils, "", first, true},
		{"Which bodies should condemn the strikes on Syria?", councils, councilsEN, first, true},
		{"Which bodies should condemn the strikes on Syria?", councils, councilsEN, "01:40 · Deux conseils.", false},
		{"What action does she seek from Europe and the UN on Syria?", councils, councilsEN, first, true},
		{"What action did Europe take in Syria?", councils, councilsEN, first, false},
		{"Quel obstacle au Conseil de sécurité sur la Syrie ?", councils, "", both, true},
		{"Why could the Security Council fail to act in Syria?", councils, councilsEN, both, true},
		{"Why could the Security Council fail to act in Syria?", councils, councilsEN, first + " Possibilité d'un veto.", false},
		{"Why could the Security Council fail to act in Syria?", councils, strings.Split(councilsEN, ".")[0], both, false},
		{"Why did the Security Council fail to act in Syria?", councils, councilsEN, both, false},
		{"Why might the Security Council fail to act in Libya?", councils, councilsEN, both, false},
		{"Why could the Security Council fail to act in Syria in May?", councils, councilsEN, both, false},
		{"Qui serait visé par les sanctions en Syrie ?", study, "", targets, true},
		{"Who could be targeted by sanctions in Syria?", study, studyEN, targets, true},
		{"Who could be targeted by sanctions in Syria?", study, studyEN, "05:10 · Des sanctions.", false},
		{"Who could be targeted by sanctions in Syria?", study, strings.Split(studyEN, ".")[0], targets, false},
		{"Who could be targeted by financial sanctions in Syria?", study, studyEN, targets, false},
		{"Who decided on sanctions in Syria?", study, studyEN, targets, false},
		{"Who would be targeted by sanctions in Syria?", study, studyEN, strings.Replace(targets, "américains", "canadiens", 1), false},
		{"Who would be targeted by sanctions in France over Syria?", study, studyEN, targets, false},
		{"Does she want to penalize US officials in Syria?", study, studyEN, "05:10 · Sanctions décidées contre des responsables américains.", false},
		{"Veut-elle sanctionner des responsables américains pour la Syrie ?", study, "", targets, true},
		{"Does she want to penalize US officials in Syria?", study, studyEN, targets, true},
		{"What should France do about the US ambassador in Syria?", envoy, envoyEN, summons, true},
		{"What should France do about the US ambassador in Syria?", envoy, envoyEN, "03:20 · Entretien.", false},
		{"Que demande-t-elle à Paris au sujet de l'ambassadeur américain en Syrie ?", envoy, "", summons, true},
		{"What about recalling the US ambassador in Syria?", envoy, envoyEN, summons, false},
		{"What about the US ambassador?", envoy, envoyEN, summons, false},
	} {
		t.Run(tc.question, func(t *testing.T) {
			lang, summary := "fr", tc.fr
			if tc.en != "" {
				lang, summary = "en", tc.en
			}
			topic := normalize(tc.question)
			q := debateQuery{topic: topic, language: lang, terms: debateTerms(topic, lang)}
			if got := debatePositionSupported(q, "", summary, tc.fr, tc.cue); got != tc.want {
				t.Errorf("preuve obtenue %t, attendue %t (%v)", got, tc.want, q.terms)
			}
		})
	}
}
