from pathlib import Path
import runpy
import unittest


MODULE = runpy.run_path(str(Path(__file__).resolve().parents[2] / "scripts/assistant_question_refs.py"))
has_explicit_ballot = MODULE["has_explicit_ballot"]
matches_ballot = MODULE["matches_ballot"]


class AssistantQuestionRefs(unittest.TestCase):
    def test_explicit_number_does_not_inherit_the_budget_year(self):
        for question in (
            "Quelle majorité au scrutin 487 sur le budget 2029 ?",
            "Combien de voix au scrutin numéro 487 ?",
            "Donne le résultat du vote n°\u202f487.",
        ):
            with self.subTest(question=question):
                self.assertTrue(has_explicit_ballot(question))
                self.assertTrue(matches_ballot(question, "VTANR5L17V487"))
                self.assertFalse(matches_ballot(question, "VTANR5L17V2029"))
                self.assertFalse(matches_ballot(question, "autre-487"))
                self.assertFalse(matches_ballot(question, "senat-2029-487"))

    def test_declared_institution_and_edition_are_preserved(self):
        question = "Quel est le résultat du scrutin n° 487 de la 17ᵉ législature ?"
        self.assertTrue(matches_ballot(question, "VTANR5L17V487"))
        self.assertFalse(matches_ballot(question, "VTANR5L16V487"))
        self.assertTrue(matches_ballot("Donne la majorité du scrutin 487 au Sénat.", "senat-2025-487"))
        question = "Résultat du scrutin MTG-PL-2025-06-13-DEC-487 au Parlement européen ?"
        self.assertTrue(matches_ballot(question, "MTG-PL-2025-06-13-DEC-487"))
        self.assertFalse(matches_ballot(question, "MTG-PL-2025-06-12-DEC-487"))
        self.assertFalse(matches_ballot(question, "VTANR5L17V487"))

    def test_ambiguous_or_unqualified_queries_stay_in_the_usual_route(self):
        for question in (
            "Comparer scrutin n° 487 et n° 489",
            "Comparer le scrutin 487 et le scrutin 489",
            "Comparer VTANR5L16V487 avec VTANR5L17V487",
            "Vérifie le scrutin 487 (VTANR5L17V489)",
            "Que s’est-il passé au scrutin de 2029 ?",
            "Pour ce vote 487 personnes étaient-elles présentes ?",
            "Quel est le résultat du scrutin 4879824 ?",
        ):
            with self.subTest(question=question):
                self.assertFalse(has_explicit_ballot(question))
                self.assertFalse(matches_ballot(question, "VTANR5L17V487"))

if __name__ == "__main__":
    unittest.main()
