from contextlib import redirect_stdout
from io import StringIO
import json
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
BENCH = runpy.run_path(str(ROOT / "scripts/test-assistant-codex.py"))
CASES = {case["id"]: case for case in BENCH["load_cases"]()}
REVISIONS = ("1" * 40, "2" * 40)
NOTICE = "https://www.commission-des-sondages.fr/files/notices/2026/octobre/10333-pres-iv-opinionway-cnews-22-octobre.pdf"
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
    def setUp(self):
        network = patch.dict(BENCH["rpc"].__globals__, {
            "fetch": Mock(side_effect=AssertionError("Le banc unitaire doit utiliser une réponse simulée.")),
        })
        network.start()
        self.addCleanup(network.stop)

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
        with patch.dict(evaluate.__globals__, {"turn": lambda *args, **kwargs: (None, [changed], {}, 0)}):
            report = evaluate(CASES["vote-cyber"], "test", {}, BENCH["PUBLIC"], REVISIONS)
        self.assertEqual(report["motif_execution"], "edition_changee")
        self.assertNotIn("citations_sans_reference", report)

    def test_revision_error_reaches_the_benchmark_before_model_launch(self):
        def wire_error(code):
            return {"result": {"isError": True, "_meta": {"polradar.fr/erreur": {"code": code}}}}

        rpc = BENCH["rpc"]
        case = {"id": "test-version", "question": "Combien de jours ce dispositif prévoit-il ?",
                "faits": [["3 mois"]]}
        with patch.dict(rpc.__globals__, {"fetch": Mock(return_value=wire_error("revision_changee"))}) as patched:
            with patch.object(subprocess, "run", side_effect=AssertionError("le modèle ne doit pas démarrer")):
                report = BENCH["evaluate"](case, "test", {}, BENCH["PUBLIC"], REVISIONS)
            self.assertEqual(patched["fetch"].call_count, 1)
            self.assertEqual(report["motif_execution"], "edition_changee")
            probe = BENCH["direct_probe"](case, BENCH["PUBLIC"], REVISIONS)
            self.assertEqual(probe, {"appel": "edition_changee"})
            patched["fetch"].return_value = wire_error("parametre_invalide")
            self.assertEqual(BENCH["direct_probe"](case, BENCH["PUBLIC"], REVISIONS),
                             {"appel": "sonde_indisponible"})
            patched["fetch"].return_value = wire_error("curseur_invalide")
            self.assertEqual(BENCH["direct_probe"](case, BENCH["PUBLIC"], REVISIONS),
                             {"appel": "sonde_indisponible"})

    def test_answer_probe_retries_once_after_the_advertised_delay(self):
        request = BENCH["answer_probe_rpc"]
        failure = BENCH["PROTOCOL"]["ProbeFailure"]
        arguments = {"question": "Question de test", "expectedRevision": REVISIONS[0]}
        reply = {"structuredContent": {}}
        for status, delay in [(429, 60), (503, 2)]:
            with self.subTest(status=status):
                rpc = Mock(side_effect=[failure("http", status, delay), reply])
                sleep = Mock()
                with patch.dict(request.__globals__, {"rpc_in_edition": rpc, "time": Mock(sleep=sleep)}):
                    self.assertEqual(request(arguments, endpoint=BENCH["PUBLIC"]),
                                     (reply, {"reprise_http": status, "attente_s": delay}))
                sleep.assert_called_once_with(delay)
                self.assertEqual(len(rpc.call_args_list), 2)
                self.assertEqual(rpc.call_args_list[0], rpc.call_args_list[1])

    def test_answer_probe_records_refusals_and_bounds_retries(self):
        request = BENCH["answer_probe_rpc"]
        failure = BENCH["PROTOCOL"]["ProbeFailure"]
        probe = BENCH["direct_probe"]
        for status, delay, attempts in [(429, 60, 2), (429, 61, 1), (503, None, 1), (403, 2, 1)]:
            with self.subTest(status=status, delay=delay):
                rpc = Mock(side_effect=failure("http", status, delay))
                sleep = Mock()
                with patch.dict(request.__globals__, {"rpc_in_edition": rpc, "time": Mock(sleep=sleep, monotonic=lambda: 0)}):
                    report = probe(CASES["vote-cyber"], BENCH["PUBLIC"], REVISIONS)
                self.assertEqual(rpc.call_count, attempts)
                self.assertEqual(sleep.call_count, attempts - 1)
                self.assertEqual(report, {"appel": "sonde_indisponible", "motif": "http",
                                          "statut_http": status, "retry_after_s": delay})

    def test_version_refusal_in_model_trace_cancels_the_turn_without_an_envelope(self):
        read = BENCH["read_turn"]
        trace = {"type": "item.completed", "item": {
            "type": "mcp_tool_call", "server": BENCH["SERVER"],
            "tool": "polradar_answer", "arguments": {}, "status": "failed",
            "result": {"is_error": True, "_meta": {"polradar.fr/erreur": {"code": "revision_changee"}}},
        }}
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "trace.jsonl"
            path.write_text(json.dumps(trace) + "\n")
            with self.assertRaises(BENCH["TurnFailure"]) as error:
                read(path)
        self.assertEqual(error.exception.reason, "edition_changee")
        self.assertIsNone(error.exception.calls[0]["envelope"])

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

    def test_poll_answers_pin_an_official_pdf_its_page_and_its_audited_hash(self):
        bank = json.loads((ROOT / "mcp/testdata/questions-assistant-independant.json").read_bytes())
        audits = json.loads((ROOT / "src/data/poll-notice-audits.json").read_bytes())
        hashes = {(row["number"], row["sha256"]) for row in audits.values()}
        registry = json.loads((ROOT / "mcp/poll-source-passages.json").read_bytes())["passages"]
        for case in bank["questions"]:
            if case["famille"] != "sondages":
                continue
            for proof in case["preuves"]:
                with self.subTest(case=case["id"], passage=proof["passage"]):
                    pdf = proof["pdf"]
                    self.assertIn((pdf["notice"], pdf["sha256"]), hashes)
                    pages = [pdf["page"], *pdf.get("autresPages", [])]
                    self.assertEqual(len(pages), len(set(pages)))
                    for page in pages:
                        self.assertIs(type(page), int)
                        self.assertGreater(page, 0)
                    links = {f'{r["url"]}#page={r["page"]}' for r in registry
                             if (r["notice"], r["sha256"]) == (pdf["notice"], pdf["sha256"]) and
                             r["page"] in pages}
                    self.assertEqual(len(links), len(pages))
                    self.assertEqual(set(proof["sources"]), links)

    def test_supported_case_can_require_a_specific_array_entry(self):
        data = {"publication": {"rules": [{"refs": [{"label": "LCEN, art. 30 I"}]},
                                          {"refs": [{"label": "LCEN, art. 30 II"}]}]}}
        args = {"collection": "droit", "id": "outils-chiffres"}
        case = CASES["droit-chiffrement-repere"]
        self.assertTrue(BENCH["supports"](case, call(args, data)))
        data["publication"]["rules"].reverse()
        self.assertFalse(BENCH["supports"](case, call(args, data)))
        self.assertEqual(list(BENCH["at_path"]([0], ["2"])), [])

    def test_confirmed_pages_and_qualified_condition_remain_specific(self):
        cases = {case["id"]: case for case in BENCH["load_independent_cases"](
            ROOT / "mcp/testdata/questions-assistant-independant.json"
        )}
        sample = cases["poll-ipsos-effectif"]
        pdf = sample["sources"][0].split("#")[0]
        for page, accepted in [(2, True), (4, True), (3, False)]:
            url = f"{pdf}#page={page}"
            result = BENCH["score"](sample, answer("documente", ("1500", [url])), [call({}, {"url": url})], REVISIONS)
            self.assertEqual(result["reussi"], accepted)
        retirement = cases["ml-carriere-longue"]
        url = retirement["sources"][0]
        for value, accepted in [("plus favorable que le nouveau calcul", True), ("maintien inconditionnel", False)]:
            result = BENCH["score"](retirement, answer("documente", ("non", [url]), (value, [url])),
                                    [call({}, {"url": url})], REVISIONS)
            self.assertEqual(result["reussi"], accepted)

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

    def test_direct_diagnostic_distinguishes_document_fragment_and_citable_fact(self):
        pdf = "https://example.org/notice.pdf"
        case = {"faits": [["1200 personnes"], ["1200 personnes"]],
                "sources": [pdf + "#page=12", pdf],
                "sources_par_fait": [[pdf + "#page=12"], [pdf]]}
        for observed, value, has_fragment, matches in (
            (pdf, "1200 personnes", False, False),
            (pdf + "#page=13", "1200 personnes", False, False),
            (pdf + "#page=12", "1300 personnes", True, False),
            (pdf + "#page=12", "1200 personnes", True, True),
        ):
            with self.subTest(observed=observed, value=value):
                wrapped = call({}, {"chiffres": [{"valeurCitable": value, "urlSource": observed}]})
                first, second = BENCH["describe_call"](case, wrapped)["preuves"]
                self.assertTrue(first["document_observe"])
                self.assertIs(first["fragment_exact_observe"], has_fragment)
                self.assertIs(first["fait_citable_et_fragment_exact"], matches)
                self.assertIsNone(second["fragment_exact_observe"])
                self.assertIsNone(second["fait_citable_et_fragment_exact"])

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
        transport = patch.dict(BENCH["turn"].__globals__, {
            "rpc": Mock(side_effect=ValueError("Réponse initiale indisponible dans la fixture.")),
        })
        transport.start()
        self.addCleanup(transport.stop)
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
        transport = patch.dict(BENCH["turn"].__globals__, {
            "rpc": Mock(side_effect=ValueError("Réponse initiale indisponible dans la fixture.")),
        })
        transport.start()
        self.addCleanup(transport.stop)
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

    def test_review_flags_keep_the_original_grade_and_hide_all_content(self):
        url = "https://example.test/rapport.pdf#page=5"
        other = "https://example.test/rapport.pdf#page=6"
        case = {"etat": "documente", "faits": [["12 %"]], "sources": [url], "sources_par_fait": [[url]]}
        seen = [call({}, {"source": url})]
        for value, citation, flags in [
            ("12 %", url, []),
            ("12 % des ménages", url, ["formulation_a_relire"]),
            ("12 %", other, ["citation"]),
            ("12 %", url.split("#")[0], ["citation"]),
            ("12 mois", url, ["valeur_ou_perimetre"]),
            ("7 mois", "adresse incorrecte", ["citation", "valeur_ou_perimetre"]),
            ("− 12 %", url, ["valeur_ou_perimetre"]),
            ("-12 %", url, ["valeur_ou_perimetre"]),
            ("12 % maximum", url, ["valeur_ou_perimetre"]),
            ("12 % en 2030", url, ["valeur_ou_perimetre"]),
            ("12 % à 17 %", url, ["valeur_ou_perimetre"]),
        ]:
            with self.subTest(value=value, citation=citation):
                reply = answer("documente", (value, [citation]))
                result = BENCH["score"](case, reply, seen, REVISIONS)
                before = result.copy()
                self.assertEqual(BENCH["review_discrepancies"](case, reply, result), flags)
                self.assertEqual(result, before)
                self.assertEqual(result["reussi"], not flags)
        case.update(faits=[["12 %"], ["21 %"]], sources=[url, other], sources_par_fait=[[url], [other]])
        reply = answer("documente", ("12 %", [other]), ("21 %", [url]))
        result = BENCH["score"](case, reply, [call({}, {"sources": [url, other]})], REVISIONS)
        self.assertFalse(result["reussi"])
        self.assertEqual(BENCH["review_discrepancies"](case, reply, result), ["citation"])

    def test_diagnostics_do_not_credit_a_value_from_the_wrong_source_or_drop_units(self):
        source = "https://example.test/notice.pdf#page=12"
        case = {"faits": [["3 mois"]], "sources": [source], "sources_par_fait": [[source]]}
        report = BENCH["describe_call"]
        row = call({"question": "private-question"}, {"etat": "documente", "resultats": [
            {"sources": ["https://example.test/autre"]},
            {"sources": [source], "chiffres": [
                {"valeurCitable": "3 ans", "urlSource": source},
                {"valeurCitable": "3 mois", "urlSource": "https://example.test/notice.pdf#page=13"},
                {"valeurCitable": "3 mois", "urlSource": "https://example.test/notice.pdf"},
            ]},
        ]})
        row["tool"] = "polradar_answer"
        diagnostic = report(case, row, 2)
        self.assertGreater(diagnostic.pop("octets_json_utile"), 0)
        self.assertEqual(diagnostic, {"outil": "polradar_answer", "appel": "recu", "ordre_de_fin": 2,
                                      "etat": "documente", "preuves": [
                                          {"document_observe": True, "source_observee": True, "rang_source": 2,
                                           "fragment_exact_observe": True, "fait_citable_exact": False,
                                           "fait_citable_et_fragment_exact": False}
                                      ]})
        row["envelope"]["donnees"]["resultats"][1]["chiffres"].append(
            {"valeurCitable": "3 mois", "urlSource": source}
        )
        self.assertTrue(report(case, row)["preuves"][0]["fait_citable_exact"])
        self.assertNotIn("private-question", json.dumps(diagnostic))
        self.assertNotIn("example.test", json.dumps(diagnostic))

    def test_diagnostics_distinguish_direct_answer_tool_path_and_model(self):
        assess = BENCH["diagnostic_signal"]
        missing = {"source_observee": False, "fait_citable_exact": False}
        source = {"source_observee": True, "fait_citable_exact": False}
        fact = {"source_observee": True, "fait_citable_exact": True}
        result = {"reussi": False, "faits_attendus": 2, "parcours_outils": []}
        direct = {"appel": "recu", "preuves": [missing, missing]}
        self.assertEqual(assess(result, direct), "recuperation_a_verifier")
        direct["preuves"] = [source, source]
        self.assertEqual(assess(result, direct), "faits_de_la_reponse_directe_a_relire")
        direct["preuves"] = [fact, fact]
        self.assertEqual(assess(result, direct), "parcours_outils_a_verifier")
        result["parcours_outils"] = [{"preuves": [fact, missing]}, {"preuves": [missing, fact]}]
        self.assertEqual(assess(result, direct), "restitution_a_verifier")
        result["execution"] = "reponse_invalide"
        self.assertEqual(assess(result, direct), "tour_client_indisponible")

    def test_diagnostics_keep_bounded_metadata_for_an_invalid_final_answer(self):
        case = CASES["inflation-unite"]
        attempted = call({"question": "private-question"}, {})
        attempted.update(error=True, result_bytes=123)
        evaluate = BENCH["evaluate"]
        with patch.dict(evaluate.__globals__, {
            "turn": lambda *args, **kwargs: (_ for _ in ()).throw(BENCH["TurnFailure"]("reponse_invalide", [attempted] * 30)),
        }):
            report = evaluate(case, "model", {}, BENCH["PUBLIC"], REVISIONS, diagnostics=True)
        self.assertEqual(report["motif_execution"], "reponse_invalide")
        self.assertEqual(len(report["parcours_outils"]), 24)
        self.assertEqual(report["parcours_outils"][0],
                         {"outil": "polradar_donnees", "appel": "erreur", "ordre_de_fin": 1})
        self.assertNotIn("private-question", json.dumps(report))

    def test_direct_probe_uses_exact_edition_and_rejects_mixed_revisions(self):
        case = {"question": "Quel est le délai ?", "faits": [["3 mois"]],
                "sources": ["https://example.test/notice"]}
        direct = BENCH["direct_probe"]
        response = call({}, {"etat": "documente", "resultats": [{"chiffres": [
            {"valeurCitable": "3 mois", "urlSource": case["sources"][0]},
        ]}]})["envelope"]
        probe_rpc = Mock(return_value={"structuredContent": response})
        with patch.dict(direct.__globals__, {"rpc": probe_rpc}):
            self.assertTrue(direct(case, BENCH["PUBLIC"], REVISIONS)["preuves"][0]["fait_citable_exact"])
            probe_rpc.assert_called_once_with("tools/call", {"name": "polradar_answer", "arguments": {
            "question": case["question"], "format": "court", "expectedRevision": REVISIONS[0],
            }}, endpoint=BENCH["PUBLIC"])
            response["revisionDuService"] = "3" * 40
            self.assertEqual(direct(case, BENCH["PUBLIC"], REVISIONS), {"appel": "edition_changee"})

    def test_tools_fingerprint_keeps_tool_changes_and_ignores_list_order(self):
        fingerprint = BENCH["tools_fingerprint"]
        first = {"name": "premier", "inputSchema": {"required": []}}
        second = {"name": "second", "inputSchema": {"required": []}}
        probe = Mock(side_effect=[
            {"tools": [first, second]}, {"tools": [second, first]},
            {"tools": [first, {"name": "second", "inputSchema": {"required": ["id"]}}]},
            {"tools": [first], "nextCursor": "suite"},
        ])
        with patch.dict(fingerprint.__globals__, {"rpc": probe}):
            before = fingerprint(BENCH["PUBLIC"])
            self.assertEqual(before, fingerprint(BENCH["PUBLIC"]))
            self.assertNotEqual(before, fingerprint(BENCH["PUBLIC"]))
            self.assertIsNone(fingerprint(BENCH["PUBLIC"]))

    def test_direct_only_mode_uses_the_local_bank_without_starting_codex(self):
        main = BENCH["main"]
        response = call({}, {"etat": "documente", "resultats": []})["envelope"]
        rpc = Mock(side_effect=[{"tools": [{"name": "polradar_answer"}]},
                               {"structuredContent": response}, {"structuredContent": response},
                               {"tools": [{"name": "polradar_answer"}]}, {"structuredContent": response}])
        case = {
            "id": "test-sonde", "question": "Quel est le délai de test ?",
            "etat": "documente", "famille": "test", "difficulte": "unité",
            "justification": "Vérifier la durée.", "edition": "première",
            "preuves": [{"passage": "Dispositif", "valeurs": ["3 mois"], "sources": ["https://example.test/notice"]}],
        }
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "jeu-local.json"
            path.write_text(json.dumps({"version": 1, "questions": [case]}))
            args = ["bench", "--sonde-seule", "--jeu", "independant", "--fichier", str(path),
                    "--url", "http://127.0.0.1:8000/api/mcp",
                    "--revision", REVISIONS[0], "--revision-service", REVISIONS[1]]
            output = StringIO()
            with patch("sys.argv", args), patch.dict(main.__globals__, {"rpc": rpc}), redirect_stdout(output):
                with patch.object(subprocess, "run", side_effect=AssertionError("appel inattendu au client")):
                    self.assertEqual(main(), 0)
        records = [json.loads(line) for line in output.getvalue().splitlines()]
        self.assertNotIn("modele", records[0])
        self.assertTrue(records[-1]["passage_valide"])
        self.assertEqual(records[-1]["cas_avec_tous_les_faits_citables_exacts"], 0)
        self.assertNotIn("reussis", records[-1])
        self.assertNotIn(case["question"], output.getvalue())

    def test_client_sends_the_original_question_before_starting_codex(self):
        question = "Combien de jours le dispositif de garde prévoit-il ?"
        endpoint = BENCH["PUBLIC"]
        source = "https://example.test/document/Q3aH7WxNb2vKVp4Z/notice.pdf#page=8"
        data = {"etat": "documente", "resultats": [{"sources": [{"url": source}], "chiffres": [{
            "valeurCitable": "4 jours", "urlSource": source,
        }]}]}
        envelope = {"revisionDuSite": REVISIONS[0], "revisionDuService": REVISIONS[1], "donnees": data}
        rpc = Mock(return_value={"structuredContent": envelope})
        selected = answer("documente", ("4 jours", [source]))
        selection = answer("documente", ("4 jours", ["cite-1"]))

        def run_model(command, **options):
            rpc.assert_called_once_with("tools/call", {
                "name": "polradar_answer", "arguments": {
                    "question": question, "format": "court", "expectedRevision": REVISIONS[0],
                },
            }, endpoint=endpoint)
            self.assertTrue(options["input"].endswith(question))
            self.assertIn('"urlSource":"cite-1"', options["input"])
            self.assertNotIn(source, options["input"])
            Path(command[command.index("--output-last-message") + 1]).write_text(json.dumps(selection))
            options["stdout"].write(b'{"type":"turn.completed","usage":{}}\n')
            return subprocess.CompletedProcess(command, 0)

        turn = BENCH["turn"]
        with patch.dict(turn.__globals__, {"rpc": rpc}), patch.object(subprocess, "run", side_effect=run_model):
            value, calls, _, _ = turn(question, "test", {}, endpoint, REVISIONS[0])
        self.assertEqual(value, selected)
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0]["arguments"]["question"], question)
        self.assertEqual(calls[0]["envelope"], envelope)
        self.assertEqual(data["resultats"][0]["chiffres"][0]["urlSource"], source)

    def test_base_client_chooses_tools_without_a_preflight_or_rewriting(self):
        question = "Combien de jours le dispositif de garde prévoit-il ?"
        endpoint = "http://127.0.0.1:4300/api/mcp"
        selected = answer("documente", ("4 jours", ["https://example.test/notice"]))

        def run_model(command, **options):
            self.assertTrue(options["input"].endswith(question))
            self.assertNotIn("polradar_answer", options["input"])
            self.assertNotIn(REVISIONS[0], options["input"])
            Path(command[command.index("--output-last-message") + 1]).write_text(json.dumps(selected))
            options["stdout"].write(b'{"type":"turn.completed","usage":{}}\n')
            return subprocess.CompletedProcess(command, 0)

        rpc, renderer = Mock(), Mock()
        trace = {}
        turn = BENCH["turn"]
        with patch.dict(turn.__globals__, {"rpc": rpc, "render_answer": renderer}), \
                patch.object(subprocess, "run", side_effect=run_model):
            value, calls, _, _ = turn(question, "test", {}, endpoint, REVISIONS[0], base_client=True, trace=trace)
        self.assertEqual(value, selected)
        self.assertEqual(calls, [])
        self.assertEqual(trace, {"parcours": "modele_seul", "brute": selected, "rendue": selected})
        rpc.assert_not_called()
        renderer.assert_not_called()

    def test_a_reading_lead_does_not_count_as_evidence(self):
        source = "https://example.test/notice#page=12"
        benchmark_case = {"sources_par_fait": [[source]]}
        observed = call({}, {"etat": "sans-resultat", "resultats": [], "pistes": [{"libelle": "Document connexe", "url": source}]})
        self.assertFalse(BENCH["supports"](benchmark_case, observed))

    def test_closed_question_with_explicit_details_uses_separate_fields(self):
        recognises = BENCH["has_decision_and_details"]
        self.assertTrue(recognises("Le dispositif couvre-t-il tous les dossiers ? Indique dans quel cas."))
        self.assertTrue(recognises("Est-ce que tous les locaux sont ouverts ? Quels horaires sont prévus ?"))
        self.assertFalse(recognises("Combien de dossiers couvre-t-il ? Indique la période."))
        self.assertFalse(recognises("Qu’est-ce que prévoit le règlement ? Donne aussi son périmètre."))
        self.assertFalse(recognises("Le dispositif couvre-t-il tous les dossiers ? La note est du 12 août."))
        self.assertFalse(recognises("Le dispositif couvre-t-il tous les dossiers ?"))

    def test_uses_citable_values_for_prices_and_quantity_comparisons(self):
        source = "https://example.test/notice.pdf#page=4"
        cases = (
            ("Le service sera-t-il payant ? Dans quelle commune ?", ["gratuit", "Lille"]),
            ("La mairie prévoit-elle une subvention inférieure pour les petites associations ? Donne son niveau par rapport aux grandes.",
             ["même montant"]),
        )
        turn = BENCH["turn"]
        for question, values in cases:
            with self.subTest(question=question):
                envelope = call({}, {"etat": "documente", "resultats": [{"chiffres": [
                    {"valeurCitable": value, "urlSource": source} for value in values
                ]}]})["envelope"]
                rpc = Mock(return_value={"structuredContent": envelope})

                def run_model(command, **options):
                    format_path = command[command.index("--output-schema") + 1]
                    schema = json.loads(Path(format_path).read_bytes())
                    self.assertNotIn("decision", schema["properties"])
                    self.assertIn("valeur d’une caractéristique", options["input"])
                    selected = answer("documente", *((value, ["cite-1"]) for value in values))
                    Path(command[command.index("--output-last-message") + 1]).write_text(json.dumps(selected))
                    options["stdout"].write(b'{"type":"turn.completed","usage":{}}\n')
                    return subprocess.CompletedProcess(command, 0)

                with patch.dict(turn.__globals__, {"rpc": rpc}), patch.object(subprocess, "run", side_effect=run_model):
                    result, _, _, _ = turn(question, "test", {}, BENCH["PUBLIC"], REVISIONS[0])
                self.assertEqual(result, answer("documente", *((value, [source]) for value in values)))
        self.assertFalse(BENCH["asks_for_attribute_value"]("L’aide nouvelle a-t-elle été adoptée ? À quel montant ?"))
        self.assertFalse(BENCH["asks_for_attribute_value"]("La charte veut-elle donner la priorité au règlement interne ? Quel texte primerait ?"))

    def test_client_keeps_a_sourced_decision_and_the_detail(self):
        question = "L’arrêté ferme-t-il tous les locaux ? Quel accès reste possible ?"
        endpoint = BENCH["PUBLIC"]
        source = "https://example.test/arrete#article-4"
        data = {"etat": "partiel", "resultats": [{"chiffres": [{
            "valeurCitable": "sur rendez-vous", "urlSource": source,
        }]}]}
        envelope = {"revisionDuSite": REVISIONS[0], "revisionDuService": REVISIONS[1], "donnees": data}
        rpc = Mock(return_value={"structuredContent": envelope})
        selected = answer("documente", ("sur rendez-vous", [source]))

        def run_model(command, **options):
            format_path = command[command.index("--output-schema") + 1]
            schema = json.loads(Path(format_path).read_bytes())
            self.assertIn("decision", schema["required"])
            self.assertIn("Non", schema["properties"]["decision"]["properties"]["valeur"]["enum"])
            self.assertIn("Un résultat vide ne suffit pas", options["input"])
            response = {**selected, "decision": {"valeur": "Non", "citations": ["cite-1"]}}
            Path(command[command.index("--output-last-message") + 1]).write_text(json.dumps(response))
            options["stdout"].write(b'{"type":"turn.completed","usage":{}}\n')
            return subprocess.CompletedProcess(command, 0)

        turn = BENCH["turn"]
        with patch.dict(turn.__globals__, {"rpc": rpc}), patch.object(subprocess, "run", side_effect=run_model):
            value, calls, _, _ = turn(question, "test", {}, endpoint, REVISIONS[0])
        self.assertEqual(value, answer("documente", ("Non", [source]), ("sur rendez-vous", [source])))
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0]["arguments"]["question"], question)

    def test_client_never_inserts_an_unobserved_or_indeterminate_decision(self):
        source = "https://example.test/arrete#article-4"
        selected = answer("documente", ("sur rendez-vous", [source]))
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "answer.json"
            for value, citation in (("Non", "https://example.test/arrete#article-3"), ("Indéterminé", source)):
                response = {**selected, "decision": {"valeur": value, "citations": [citation]}}
                path.write_text(json.dumps(response))
                observed = [call({}, {"source": source})]
                self.assertEqual(BENCH["read_answer"](path, decision_calls=observed), selected)

    def test_client_resolves_only_references_from_this_context(self):
        source = "https://example.test/notice.pdf#page=8"
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "answer.json"
            path.write_text(json.dumps(answer("documente", ("4 jours", ["cite-2"]))))
            with self.assertRaisesRegex(ValueError, "Repère de citation inconnu"):
                BENCH["read_answer"](path, citation_urls={"cite-1": source})
            other = "https://example.test/notice.pdf#page=9"
            selected = answer("documente", ("4 jours", [other]))
            path.write_text(json.dumps(selected))
            self.assertEqual(BENCH["read_answer"](path, citation_urls={"cite-1": source}), selected)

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
