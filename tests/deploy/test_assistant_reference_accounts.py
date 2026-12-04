from pathlib import Path
import sys
import unittest
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
from assistant_reference_accounts import exact_reference_balance

REVISION = "a" * 40
ENDPOINT = "http://127.0.0.1:7080/api/mcp"
QUESTION = (
    "En points de PIB, quel est le solde signé des administrations publiques en 2028, "
    "tel qu’il figure dans les comptes publiés en septembre 2029 ?"
)
SOURCE = "https://example.org/comptes/2028"


def reply():
    return {"structuredContent": {
        "revisionDuSite": REVISION,
        "revisionDuService": "b" * 40,
        "sansResultat": False,
        "donnees": {
            "collection": "simulation-budgetaire",
            "publication": {
                "id": "comptes-publics-reference", "year": 2028, "date": "2029-09-10",
                "unit": "% du PIB", "values": {"revenue": 52.13, "spending": 55.35, "balance": -3.22},
                "scope": "France, ensemble des administrations publiques, comptes nationaux annuels, base 2020.",
                "source": {"url": SOURCE},
            },
        },
    }}


class AssistantReferenceAccountsTests(unittest.TestCase):
    def test_reads_published_accounts_and_keeps_sign_and_precision(self):
        observed = reply()
        rpc = Mock(return_value=observed)
        answer, calls = exact_reference_balance(QUESTION, ENDPOINT, REVISION, rpc)
        rpc.assert_called_once_with("tools/call", {
            "name": "polradar_donnees",
            "arguments": {
                "collection": "simulation-budgetaire", "id": "comptes-publics-reference",
                "expectedRevision": REVISION,
            },
        }, endpoint=ENDPOINT)
        self.assertEqual(answer, {
            "statut": "documente",
            "faits": [{"valeur": "-3,22 points de PIB", "citations": [SOURCE]}],
        })
        self.assertEqual(calls[0]["envelope"], observed["structuredContent"])

    def test_requires_exact_requested_day_if_specified(self):
        rpc = Mock(return_value=reply())
        question = QUESTION.replace("en septembre 2029", "le 10 septembre 2029")
        self.assertIsNotNone(exact_reference_balance(question, ENDPOINT, REVISION, rpc))
        question = QUESTION.replace("en septembre 2029", "le 11 septembre 2029")
        self.assertIsNone(exact_reference_balance(question, ENDPOINT, REVISION, rpc))

    def test_does_not_substitute_other_accounts_or_invent_a_balance(self):
        rejected = [
            {"year": 2029}, {"date": "2029-10-10"}, {"date": "2029-09-31"},
            {"id": "modele-variation-pib"}, {"unit": "Md€"}, {"values": {"revenue": 52.13}},
            {"values": {"balance": True}}, {"values": {"balance": float("inf")}},
            {"source": {"url": "https://account@example.org/doc"}},
        ]
        for change in rejected:
            with self.subTest(change=change):
                wrong = reply()
                wrong["structuredContent"]["donnees"]["publication"].update(change)
                self.assertIsNone(exact_reference_balance(QUESTION, ENDPOINT, REVISION, Mock(return_value=wrong)))
        wrong = reply()
        wrong["structuredContent"]["revisionDuSite"] = "d" * 40
        self.assertIsNone(exact_reference_balance(QUESTION, ENDPOINT, REVISION, Mock(return_value=wrong)))

    def test_no_catalogue_call_for_scenarios_or_missing_publication_date(self):
        rpc = Mock(return_value=reply())
        for question in (
            QUESTION.replace("dans les comptes publiés en septembre 2029", "dans le scénario simulé"),
            QUESTION.replace("en septembre 2029", ""),
        ):
            self.assertIsNone(exact_reference_balance(question, ENDPOINT, REVISION, rpc))
        rpc.assert_not_called()
