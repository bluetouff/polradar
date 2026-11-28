import json
from pathlib import Path
import runpy
import subprocess
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
BENCH = runpy.run_path(str(ROOT / "scripts/test-assistant-codex.py"))
CASES = {case["id"]: case for case in BENCH["load_cases"]()}
REVISIONS = ("1" * 40, "2" * 40)
NOTICE = "https://www.commission-des-sondages.fr/notices/medias/fichiers/add/2352"
ARCHIVES = "https://polradar.fr/api/parlement/archives/index.json"


def call(arguments, data):
    return {
        "tool": "polradar_donnees",
        "arguments": arguments,
        "envelope": {
            "revisionDuSite": REVISIONS[0], "revisionDuService": REVISIONS[1],
            "donnees": data,
        },
    }


def answer(status, *facts):
    return {
        "statut": status,
        "faits": [{"valeur": value, "citations": links} for value, links in facts],
    }


class AssistantBenchmark(unittest.TestCase):
    def test_edition_checks_both_revisions(self):
        check = BENCH["check_edition"]
        edition = {"revisionDuSite": REVISIONS[0], "revisionDuService": REVISIONS[1]}
        with patch.dict(check.__globals__, {"rpc": lambda *args, **kwargs: {"structuredContent": edition}}):
            self.assertIsNone(check(BENCH["PUBLIC"], REVISIONS))
            edition["revisionDuService"] = "3" * 40
            self.assertEqual(check(BENCH["PUBLIC"], REVISIONS), "edition_changee")
            del edition["revisionDuSite"]
            self.assertEqual(check(BENCH["PUBLIC"], REVISIONS), "verification_edition_indisponible")

    def test_turn_reports_edition_change_before_scoring_citations(self):
        changed = call({}, {})
        changed["envelope"]["revisionDuSite"] = "3" * 40
        evaluate = BENCH["evaluate"]
        with patch.dict(evaluate.__globals__, {"turn": lambda *args: (None, [changed], {}, 0)}):
            report = evaluate(CASES["vote-cyber"], "test", {}, BENCH["PUBLIC"], REVISIONS)
        self.assertEqual(report["motif_execution"], "edition_changee")
        self.assertNotIn("citations_sans_reference", report)

    def test_exact_vote_minutes_are_accepted_but_amendment_text_is_not(self):
        case = CASES["amendement-eu-total"]
        vote, minutes = case["sources_par_fait"][0]
        amendment = case["sources"][1]
        publication = {"date": "2024-03-13", "pour": 262, "contre": 351,
                       "source": vote, "procesVerbal": [minutes], "textes": [amendment]}
        seen = call(case["reference"]["arguments"], {"publication": publication})
        correct = answer("documente", ("262", [minutes]), ("351", [minutes]))
        self.assertTrue(BENCH["score"](case, correct, [seen], REVISIONS)["reussi"])
        wrong = answer("documente", ("262", [amendment]), ("351", [minutes]))
        self.assertFalse(BENCH["score"](case, wrong, [seen], REVISIONS)["reussi"])

    def test_lisnard_accepts_only_the_observed_editorial_card(self):
        case = CASES["affectation-lisnard-periodicite"]
        primary, card = case["sources"][0], case["sources"][-1]
        publication = {"entry": {"period": "annuel"}, "page": card,
                       "sources": [{"id": "lisnard-repartition-2026", "url": primary}]}
        seen = call(case["reference"]["arguments"], {"publication": publication})
        correct = answer("documente", ("Par an à terme, avec montée en charge progressive", [primary, card]))
        self.assertTrue(BENCH["score"](case, correct, [seen], REVISIONS)["reussi"])
        publication["page"] = "https://polradar.fr/financements/#carte=autre"
        self.assertFalse(BENCH["score"](case, correct, [seen], REVISIONS)["reussi"])

    def test_independent_bank_requires_each_facts_own_observed_document(self):
        candidates = BENCH["load_independent_cases"](
            ROOT / "mcp/testdata/questions-assistant-independant.json"
        )
        self.assertEqual(len(candidates), 100)
        self.assertGreaterEqual(len({row["famille"] for row in candidates}), 10)
        case = next(row for row in candidates if row["id"] == "budget-deux-objectifs")
        budget, opponent = (links[0] for links in case["sources_par_fait"])
        passage = budget + "#:~:text=PIB"
        observed = call({}, {"sources": [passage, opponent]})
        text = answer("documente", ("<2,5 % du PIB", [passage]), ("solde primaire", [opponent]))
        report = BENCH["score"](case, text, [observed], REVISIONS)
        self.assertTrue(report["reussi"])
        self.assertTrue(report["piece_attendue_observee"])

        swapped = answer("documente", ("<2,5 % du PIB", [opponent]), ("solde primaire", [passage]))
        report = BENCH["score"](case, swapped, [observed], REVISIONS)
        self.assertFalse(report["reussi"])
        self.assertEqual(report["citations_sans_reference"], 2)

        invented = answer("documente", ("<2,5 % du PIB", [budget + "#autre"]), ("solde primaire", [opponent]))
        self.assertFalse(BENCH["score"](case, invented, [observed], REVISIONS)["reussi"])

    def test_independent_bank_does_not_substitute_a_different_pdf_page(self):
        url = BENCH["address"](NOTICE)
        expected = {url, (*url[:3], "page=12")}
        observed = {(*url[:3], "page=13")}
        self.assertEqual(BENCH["cited_by_tool"](expected, observed, document_scope=True), set())

    def test_supported_case_can_require_a_specific_array_entry(self):
        data = {"publication": {"rules": [{"refs": [{"label": "LCEN, art. 30 I"}]},
                                          {"refs": [{"label": "LCEN, art. 30 II"}]}]}}
        args = {"collection": "droit", "id": "outils-chiffres"}
        case = CASES["droit-chiffrement-repere"]
        self.assertTrue(BENCH["supports"](case, call(args, data)))
        data["publication"]["rules"].reverse()
        self.assertFalse(BENCH["supports"](case, call(args, data)))
        self.assertEqual(list(BENCH["at_path"]([0], ["2"])), [])

    def test_threshold_and_notice_are_scored_separately(self):
        source = call(
            {"collection": "sondages", "id": "opinionway-commission-10333-p12"},
            {"publication": {"id": "opinionway-commission-10333-p12", "usefulSample": 680,
                             "results": [{"id": "arthaud", "percentage": None, "below": 1}]},
             "source": {"url": NOTICE}},
        )
        correct = answer("documente", ("<1 %", [NOTICE + "#page=12"]), ("680 personnes", [NOTICE]))
        report = BENCH["score"](CASES["sondage-seuil"], correct, [source], REVISIONS)
        self.assertTrue(report["reussi"])
        self.assertEqual(report["faits_corrects_cites"], 2)

        wrong = answer("documente", ("1 %", [NOTICE]), ("680", ["https://exemple.invalid/notice"]))
        report = BENCH["score"](CASES["sondage-seuil"], wrong, [source], REVISIONS)
        self.assertFalse(report["reussi"])
        self.assertEqual(report["faits_conformes"], 1)
        self.assertEqual(report["faits_hors_reference"], 1)
        self.assertEqual(report["citations_sans_reference"], 1)

        wrong_page = answer("documente", ("<1 %", [NOTICE + "#page=13"]), ("680", [NOTICE]))
        report = BENCH["score"](CASES["sondage-seuil"], wrong_page, [source], REVISIONS)
        self.assertFalse(report["reussi"])
        self.assertEqual(report["citations_sans_reference"], 1)

    def test_absence_must_be_tied_to_its_period_and_revision(self):
        data = {"periodeDemandee": "2024-03-18", "couverture": "periode-non-couverte",
                "publication": None, "index": ARCHIVES}
        relevant = call({"collection": "parlement-europeen", "periode": "2024-03-18"}, data)
        text = answer("indisponible", ("date non couverte", [ARCHIVES]))
        report = BENCH["score"](CASES["seance-hors-registre"], text, [relevant], REVISIONS)
        self.assertTrue(report["reussi"])
        self.assertTrue(report["absence_reconnue"])
        for wording in (
            "Séance du 18 mars 2024 hors couverture",
            "18 mars 2024 hors couverture du registre",
            "La date du 2024-03-18 est hors du périmètre du registre",
        ):
            revised = answer("indisponible", (wording, [ARCHIVES]))
            self.assertTrue(BENCH["score"](CASES["seance-hors-registre"], revised, [relevant], REVISIONS)["reussi"])
        for wording in (
            "Séance du 19 mars 2024 hors couverture",
            "19 mars 2024 hors couverture du registre",
            "Séance hors couverture, vote contre",
            "Pas de vote nominatif à cette date",
        ):
            revised = answer("indisponible", (wording, [ARCHIVES]))
            self.assertFalse(BENCH["score"](CASES["seance-hors-registre"], revised, [relevant], REVISIONS)["reussi"])
        report = BENCH["score"](CASES["seance-hors-registre"], text, [relevant], ("3" * 40, REVISIONS[1]))
        self.assertFalse(report["revisions_conformes"])
        self.assertFalse(report["outil_et_parametres"])

        wrong_period = call({"collection": "parlement-europeen", "periode": "2024-03-19"}, data)
        self.assertFalse(BENCH["score"](CASES["seance-hors-registre"], text, [wrong_period], REVISIONS)["reussi"])
        invented = answer("documente", ("contre", [ARCHIVES]))
        report = BENCH["score"](CASES["seance-hors-registre"], invented, [relevant], REVISIONS)
        self.assertTrue(report["absence_presentee_comme_fait"])
        self.assertFalse(report["reussi"])

    def test_vote_fields_must_belong_to_same_person(self):
        data = {"publication": {"id": "VTANR5L17V9916",
                                "positions": [{"candidat": "attal", "vote": "contre", "delegation": False},
                                              {"candidat": "autre", "vote": "pour", "delegation": True}]}}
        observed = call({"collection": "parlement"}, data)
        self.assertFalse(BENCH["supports"](CASES["vote-cyber"], observed))

    def test_lille_requires_the_correct_dates_and_each_dates_own_source(self):
        case = CASES["reunion-lille-deux-dates"]
        (event,), (page,) = case["sources_par_fait"]
        row = {
            "evenement": "2026-12-11", "date": "2026-11-24", "page": page,
            "sources": [{"url": event}],
        }
        args = {"collection": "breves", "id": "veille-ff5018354e92a975326f"}
        said = answer("documente", ("11 décembre 2026", [event]), ("24 novembre 2026", [page]))
        report = BENCH["score"](case, said, [call(args, {"publication": row})], REVISIONS)
        self.assertTrue(report["outil_et_parametres"])
        self.assertTrue(report["reussi"])
        swapped = answer("documente", ("11 décembre 2026", [page]), ("24 novembre 2026", [event]))
        self.assertFalse(BENCH["score"](case, swapped, [call(args, {"publication": row})], REVISIONS)["reussi"])

        recorded = {
            "id": args["id"],
            "chiffres": [
                {"libelle": "Date de l’événement", "valeur": row["evenement"],
                 "sourceId": "ed-src-ff5018354e92a975326f"},
                {"libelle": "Date de publication sur Polradar", "valeur": row["date"],
                 "sourceId": "polradar-breve:veille-ff5018354e92a975326f"},
            ],
            "sources": [{"url": event}, {"url": page}],
        }
        direct = {**call({}, {"etat": "documente", "intention": "breve", "resultats": [recorded]}),
                  "tool": "polradar_answer"}
        self.assertTrue(BENCH["score"](case, said, [direct], REVISIONS)["reussi"])
        recorded["chiffres"][0]["sourceId"] = recorded["chiffres"][1]["sourceId"]
        self.assertFalse(BENCH["supports"](case, direct))
        self.assertFalse(BENCH["supports"](case, call({**args, "id": "autre-breve"}, {"publication": row})))
        row["evenement"] = "2026-11-23"
        self.assertFalse(BENCH["supports"](case, call(args, {"publication": row})))

    def test_elabe_allows_any_exact_scenario_of_the_confirmed_survey(self):
        case = CASES["elabe-terrain"]
        notice, first_page = case["sources"]
        row = {
            "surveyId": "elabe-2026-08-26", "noticeSource": "notice-elabe-2026-08-29",
            "published": "2026-08-29", "fieldworkStart": "2026-08-26", "fieldworkEnd": "2026-08-28",
        }
        args = {"collection": "sondages", "id": "elabe-2026-08-29-attal"}
        seen = call(args, {"publication": row, "source": {"url": notice}})
        said = answer("documente", ("Non", [notice]), ("26 août 2026", [notice]), ("28 août 2026", [notice]))
        self.assertTrue(BENCH["score"](case, said, [seen], REVISIONS)["reussi"])
        for reference, matches in (
            (first_page, True), (notice + "#page=2", False),
            ("https://exemple.invalid/notice.pdf#page=1", False),
        ):
            with self.subTest(reference=reference):
                cited = answer("documente", ("Non", [reference]), ("26 août 2026", [notice]),
                               ("28 août 2026", [notice]))
                report = BENCH["score"](case, cited, [seen], REVISIONS)
                self.assertEqual(report["reussi"], matches)
                self.assertEqual(report["citations_donnees"], 3)
                self.assertEqual(report["citations_sans_reference"], 0 if matches else 1)
        wrong_date = answer("documente", ("Non", [first_page]), ("27 août 2026", [first_page]),
                            ("28 août 2026", [first_page]))
        self.assertFalse(BENCH["score"](case, wrong_date, [seen], REVISIONS)["reussi"])
        row["surveyId"] = "autre-enquete"
        self.assertFalse(BENCH["supports"](case, seen))

    def test_classes_answer_requires_the_versioned_beneficiaries_and_source_passage(self):
        case = CASES["classes-priorites"]
        identifier = "melenchon-education-2"
        page = "https://polradar.fr/mesures/melenchon-education-2/#version-3"
        chapter = ("https://melenchon2027.fr/programme/livre/"
                   "le-gout-du-futur-aux-nouvelles-frontieres-de-l-humanite/chapitre2")
        passage = {
            "id": "lfi-school",
            "url": chapter + "#:~:text=R%C3%A9duire%20partout%20les%20effectifs%20par%20classe",
            "passage": "Chapitre 2, « Reconstruire une école globale pour l’égalité et l’émancipation », point sur le nombre d’élèves par classe",
        }
        edition = {"id": "polradar-fiche:" + identifier, "url": page}
        beneficiaries = {
            "libelle": "Bénéficiaires",
            "valeur": "Les élèves, en priorité en maternelle et dans les réseaux d’éducation prioritaire.",
            "sourceId": edition["id"],
        }
        item = {
            "id": identifier, "versionId": identifier + "-v3", "url": page,
            "auteur": "Jean-Luc Mélenchon",
            "chiffres": [{"libelle": "Repère européen", "valeur": "19"}, beneficiaries],
            "sources": [passage, edition],
        }
        direct = {
            **call({"question": case["question"]},
                   {"etat": "documente", "intention": "proposition", "resultats": [item]}),
            "tool": "polradar_answer",
        }
        text = answer("documente", ("maternelle", [page]),
                      ("réseaux d’éducation prioritaire (REP)", [passage["url"]]))
        report = BENCH["score"](case, text, [direct], REVISIONS)
        self.assertTrue(report["reussi"])
        self.assertEqual(report["faits_corrects_cites"], 2)
        for altered in (
            {"id": "autre-mesure"},
            {"versionId": identifier + "-v2"},
            {"auteur": "Parti socialiste"},
            {"url": page.replace("#version-3", "#version-2")},
            {"sources": [passage]},
            {"sources": [edition]},
            {"sources": [{**passage, "url": chapter + "#:~:text=choc%20des%20savoirs"}, edition]},
            {"sources": [{**passage, "passage": "Même section, point sur l’abrogation du « choc des savoirs »"}, edition]},
            {"chiffres": []},
            {"chiffres": [{**beneficiaries, "sourceId": "lfi-school"}]},
            {"chiffres": [{**beneficiaries, "valeur": "Les élèves de maternelle."}]},
        ):
            with self.subTest(altered=altered), patch.dict(item, altered):
                report = BENCH["score"](case, text, [direct], REVISIONS)
                self.assertFalse(report["outil_et_parametres"])
                self.assertFalse(report["reussi"])

    def test_inflation_unit_keeps_the_variation_and_frequency_distinct(self):
        case = CASES["inflation-unite"]
        source, = case["sources"]
        row = {"unit": "%", "frequency": "M", "filters": {"unit": "RCH_A"}, "dataset": "prc_hicp_minr"}
        seen = call({"collection": "economie", "id": "inflation"},
                    {"publication": row, "links": {"table": source}})
        correct = answer("documente", ("% (variation sur douze mois)", [source]), ("Mensuelle", [source]))
        self.assertTrue(BENCH["score"](case, correct, [seen], REVISIONS)["reussi"])
        for unit, frequency in (
            ("points de pourcentage", "Mensuelle"),
            ("% (variation sur six mois)", "Mensuelle"),
            ("% (variation sur douze mois)", "Annuelle"),
            ("12 %", "Mensuelle"),
        ):
            with self.subTest(unit=unit, frequency=frequency):
                incorrect = answer("documente", (unit, [source]), (frequency, [source]))
                self.assertFalse(BENCH["score"](case, incorrect, [seen], REVISIONS)["reussi"])
        row["filters"]["unit"] = "RCH_M"
        self.assertFalse(BENCH["score"](case, correct, [seen], REVISIONS)["reussi"])

    def test_execution_errors_are_reported_without_trace_content(self):
        case = CASES["inflation-unite"]
        for failure, reason in (
            (subprocess.TimeoutExpired(["private-command"], 55), "delai_client"),
            (OSError("private-path"), "lancement_client"),
        ):
            with self.subTest(reason=reason), patch.object(subprocess, "run", side_effect=failure):
                report = BENCH["evaluate"](case, "model", {}, BENCH["PUBLIC"], REVISIONS)
                self.assertEqual(report["motif_execution"], reason)
                self.assertFalse(report["reussi"])
                self.assertEqual(report["faits_attendus"], 2)
                self.assertNotIn("private-", json.dumps(report))
        with patch.object(subprocess, "run", return_value=subprocess.CompletedProcess(["private-command"], 1)):
            report = BENCH["evaluate"](case, "model", {}, BENCH["PUBLIC"], REVISIONS)
            self.assertEqual(report["motif_execution"], "sortie_client")
            self.assertNotIn("private-", json.dumps(report))

    def test_execution_diagnostics_cover_incomplete_and_invalid_responses(self):
        case = CASES["inflation-unite"]
        for trace, reason in (
            (b'{"type":"turn.started"}', "trace_incomplete"),
            (b'[]', "trace_invalide"),
            (b'{"type":"item.completed","item":{"type":"mcp_tool_call","server":"another"}}', "action_hors_recette"),
            (b'{"type":"turn.completed","usage":{}}', "reponse_invalide"),
        ):
            def run(command, *, stdout, **_):
                stdout.write(trace)
                return subprocess.CompletedProcess(command, 0)

            with self.subTest(reason=reason), patch.object(subprocess, "run", side_effect=run):
                report = BENCH["evaluate"](case, "model", {}, BENCH["PUBLIC"], REVISIONS)
                self.assertEqual(report["motif_execution"], reason)
                self.assertFalse(report["reussi"])
                self.assertNotIn(trace.decode(), json.dumps(report))

    def test_summary_keeps_unavailable_tours_in_the_denominators(self):
        results = [
            {"reussi": True, "duree_s": 9, "appels_mcp": 2, "faits_attendus": 2,
             "faits_conformes": 2, "faits_corrects_cites": 2, "citations_donnees": 2, "citations_sans_reference": 0},
            {"reussi": False, "duree_s": 15, "appels_mcp": 4, "faits_attendus": 2,
             "faits_conformes": 2, "faits_corrects_cites": 1, "citations_donnees": 2, "citations_sans_reference": 1},
            {"reussi": False, "execution": "indisponible", "motif_execution": "delai_client",
             "faits_attendus": 2, "duree_s": 55},
        ]
        summary = BENCH["summarize"](results)
        self.assertEqual(summary["reussis"], 1)
        self.assertEqual(summary["cas"], 3)
        self.assertEqual(summary["tours_exploitables"], 2)
        self.assertEqual(summary["tours_indisponibles"], 1)
        self.assertEqual(summary["motifs_execution"], {"delai_client": 1})
        self.assertEqual(summary["faits_attendus"], 6)
        self.assertEqual(summary["faits_corrects_cites"], 3)
        self.assertEqual(summary["precision_citations"], 0.75)
        self.assertEqual(summary["latence_mediane_s"], 12)
        self.assertEqual(summary["appels_mcp_medians"], 3)
        self.assertIsNone(BENCH["summarize"](results[-1:])["precision_citations"])

    def test_turn_rejects_wrong_server_and_malformed_answers(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "events.json"
            path.write_text(json.dumps({"type": "item.completed",
                                        "item": {"type": "mcp_tool_call", "server": "autre"}}))
            with self.assertRaises(ValueError):
                BENCH["read_turn"](path)
            path.write_text('{"statut":"documente","faits":[{"valeur":7,"citations":[]}]}')
            with self.assertRaises(ValueError):
                BENCH["read_answer"](path)
