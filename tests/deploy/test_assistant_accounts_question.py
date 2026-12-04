from pathlib import Path
import runpy
import unittest


MODULE = runpy.run_path(
    str(Path(__file__).resolve().parents[2] / "scripts/assistant_accounts_question.py")
)
public_balance_request = MODULE["public_balance_request"]


class AssistantAccountsQuestion(unittest.TestCase):
    def test_accounting_year_and_publication_have_separate_roles(self):
        for question, expected in (
            (
                "En points de PIB, quel est le solde signé des administrations publiques en 2021, "
                "selon les comptes nationaux parus en septembre 2022 ?",
                (2021, "2022-09"),
            ),
            (
                "Selon la publication des comptes publics du 2020-03-26, "
                "quel est le solde public pour l’exercice 2019 en points de produit intérieur brut ?",
                (2019, "2020-03-26"),
            ),
            (
                "D’après les comptes publiés le 1er octobre 2024, donne le solde des administrations "
                "publiques françaises de l’année 2023 en points de PIB.",
                (2023, "2024-10-01"),
            ),
        ):
            with self.subTest(question=question):
                self.assertEqual(public_balance_request(question), expected)

    def test_requires_explicit_publication_role_and_valid_date(self):
        template = "Quel est le solde public en 2021 en points de PIB {} ?"
        for publication in (
            "",
            "en septembre 2022",
            "dans les comptes parus en 2022",
            "dans les comptes parus le 31 avril 2022",
            "dans les comptes parus le 2022-02-29",
            "dans les comptes parus le 2022-13-01",
            "dans les comptes parus en décembre 2020",
            "dans les comptes parus en septembre 2022 et en mars 2023",
        ):
            with self.subTest(publication=publication):
                self.assertIsNone(public_balance_request(template.format(publication)))

    def test_does_not_assign_the_publication_year_to_the_accounts(self):
        self.assertIsNone(public_balance_request(
            "Quel est le solde public en points de PIB dans les comptes parus en juin 2024 ?"
        ))
        self.assertIsNone(public_balance_request(
            "Quel est le solde public en 2023 et 2022 en points de PIB selon les comptes publiés en juin 2024 ?"
        ))

    def test_defers_other_metrics_units_and_question_scopes(self):
        template = "{} selon les comptes publiés en juin 2024 ?"
        for question in (
            "Quelle est la dette publique en 2023 en points de PIB",
            "Quel est le solde public en 2023 en milliards d’euros",
            "Quel est le solde public en 2023 en pourcentage du PIB",
            "Quel est le solde public en 2023 en points de PIB de l’Italie",
            "En Suisse, quel est le solde public en 2023 en points de PIB",
            "Quel est le solde des administrations publiques locales en 2023 en points de PIB",
            "Quel est le solde des administrations publiques en 2023 en points de PIB hors France",
            "Quelle est la prévision du solde public en 2023 en points de PIB",
            "Quel est le solde public en 2023 en points de PIB et le montant des recettes",
            "Comparer le solde public en 2023 en points de PIB",
            "Est-ce que le solde public en 2023 en points de PIB est supérieur à la prévision",
        ):
            with self.subTest(question=question):
                self.assertIsNone(public_balance_request(template.format(question)))
