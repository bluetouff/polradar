import copy
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
from assistant_ballot_answer import exact_ballot_answer

REVISION = "a" * 40
ENDPOINT = "http://127.0.0.1:7080/api/mcp"
QUESTION = "Quelle est la majorité absolue des suffrages exprimés au scrutin n° 4816 sur le budget ?"
SOURCE = "https://example.org/scrutins/4816"
BALLOT = "VTANR5L17V4816"


def response():
    return {"structuredContent": {
        "revisionDuSite": REVISION,
        "revisionDuService": "b" * 40,
        "donnees": {
            "etat": "documente", "intention": "scrutin", "couverture": {"total": 1},
            "resultats": [{
                "statut": "scrutin", "id": BALLOT,
                "sources": [{"id": BALLOT, "url": SOURCE}],
                "chiffres": [{
                    "libelle": "Majorité absolue", "valeurCitable": "241",
                    "sourceId": BALLOT, "urlSource": SOURCE,
                }],
            }],
        },
    }}


class AssistantBallotAnswerTests(unittest.TestCase):
    def test_sends_the_original_question_and_cites_the_observed_source(self):
        official = response()
        rpc = Mock(return_value=official)
        result, calls = exact_ballot_answer(QUESTION, ENDPOINT, REVISION, rpc)
        rpc.assert_called_once_with("tools/call", {
            "name": "polradar_answer",
            "arguments": {"question": QUESTION, "expectedRevision": REVISION},
        }, endpoint=ENDPOINT)
        self.assertEqual(result, {"statut": "documente", "faits": [{"valeur": "241", "citations": [SOURCE]}]})
        self.assertEqual(calls[0]["envelope"], official["structuredContent"])

    def test_leaves_non_atomic_questions_to_the_model(self):
        rpc = Mock(return_value=response())
        self.assertIsNone(exact_ballot_answer(QUESTION + " Quel était le résultat du vote ?", ENDPOINT, REVISION, rpc))
        self.assertIsNone(exact_ballot_answer("Quel est le résultat du vote sur le budget ?", ENDPOINT, REVISION, rpc))
        rpc.assert_not_called()

    def test_scopes_an_unambiguous_tally_to_the_official_title(self):
        reply = response()
        data = reply["structuredContent"]["donnees"]
        data["motif"] = "sujet_scrutin_incompatible"
        item = data["resultats"][0]
        item["titre"] = "Projet de loi relatif aux transports scolaires"
        condition = "Uniquement pour ce scrutin. Son objet officiel diffère de la question."
        item["chiffres"][0]["condition"] = condition
        result, calls = exact_ballot_answer(QUESTION, ENDPOINT, REVISION, Mock(return_value=reply))
        self.assertEqual(result["faits"], [{"valeur": "241", "citations": [SOURCE]}])
        self.assertIn(item["titre"], result["explication"])
        self.assertIn(condition, result["explication"])
        self.assertEqual(calls[0]["envelope"], reply["structuredContent"])
        del item["titre"]
        self.assertIsNone(exact_ballot_answer(QUESTION, ENDPOINT, REVISION, Mock(return_value=reply)))

    def test_requires_matching_identity_entire_fact_and_same_edition(self):
        for kind in ("numero", "edition", "partiel", "source", "condition", "plusieurs"):
            with self.subTest(kind=kind):
                reply = response()
                data = reply["structuredContent"]["donnees"]
                item = data["resultats"][0]
                if kind == "numero":
                    item["id"] = "VTANR5L17V6947"
                elif kind == "edition":
                    reply["structuredContent"]["revisionDuSite"] = "c" * 40
                elif kind == "partiel":
                    data["etat"] = "partiel"
                elif kind == "source":
                    item["sources"][0]["url"] = "https://example.org/dossier"
                elif kind == "condition":
                    item["chiffres"][0]["condition"] = "Comptage provisoire"
                else:
                    item["chiffres"].append(copy.copy(item["chiffres"][0]))
                self.assertIsNone(exact_ballot_answer(QUESTION, ENDPOINT, REVISION, Mock(return_value=reply)))
