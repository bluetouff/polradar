from copy import deepcopy
from pathlib import Path
import runpy
import unittest


ROOT = Path(__file__).resolve().parents[2]
RENDERER = runpy.run_path(str(ROOT / "scripts/assistant_fact_rendering.py"))
render_answer = RENDERER["render_answer"]
SOURCE = "https://example.org/reglement.pdf#page=7"
COVERAGE = "https://polradar.fr/mesures/majoration-garde/#version-2"


def answer(value, citations, status="documente"):
    return {"statut": status, "faits": [{"valeur": value, "citations": citations}]}


def call(data, **options):
    return {"tool": "polradar_answer", "envelope": {"donnees": data}, **options}


def facts(*proofs):
    return call({"resultats": [{"chiffres": list(proofs)}]})


def factor(source=SOURCE, condition="Majoration des gardes après 22 h et avant 5 h."):
    return {"valeurCitable": "×3", "urlSource": source, "condition": condition}


def absence(source=SOURCE, coverage=COVERAGE):
    return {
        "absence": {"portee": "document", "valeur": "Plafond non indiqué", "urlSource": source},
        "couverture": {"url": coverage},
    }


class CitableFactRendering(unittest.TestCase):
    def test_context_reuses_a_reference_only_for_the_identical_url(self):
        other = SOURCE.replace("#page=7", "#page=11")
        unverified = {**factor("https://example.org/annexe.pdf"), "etatPreuve": "repere_ambigu"}
        insecure = factor("http://example.org/annexe.pdf")
        data = {"resultats": [{"chiffres": [factor(), factor(other), unverified, insecure], "sources": [{"url": SOURCE}]}]}
        context, urls = RENDERER["citation_context"](data)
        item = context["resultats"][0]
        self.assertEqual(urls, {"cite-1": SOURCE, "cite-2": other})
        self.assertEqual(item["sources"][0]["url"], "cite-1")
        self.assertEqual(item["chiffres"], [factor("cite-1"), factor("cite-2"), unverified, insecure])
        self.assertEqual(data["resultats"][0]["chiffres"][0], factor())

    def test_detaches_an_attested_qualifier_and_keeps_its_locator(self):
        for value in ("×3 (après 22h et avant 5 h)", "×3 après 22 h et avant 5 h", "×3, après 22 h et avant 5 h"):
            with self.subTest(value=value):
                selected = answer(value, [SOURCE.split("#")[0]])
                calls = [facts(factor())]
                original = deepcopy((selected, calls))
                self.assertEqual(render_answer(selected, calls), answer("×3", [SOURCE]))
                self.assertEqual((selected, calls), original)

    def test_does_not_infer_values_or_strip_qualifiers_from_other_sources(self):
        proof = facts(factor())
        for value, citation in [
            ("×4 (après 22 h et avant 5 h)", SOURCE),
            ("×3 (après 23 h et avant 5 h)", SOURCE),
            ("×3 (avant 5 h)", SOURCE),  # Only a suffix of the documented interval.
            ("×3 (après 22 h et avant 5 h)", SOURCE.replace("#page=7", "#page=8")),
            ("(après 22 h et avant 5 h)", SOURCE),
            ("×3 euros", SOURCE),
        ]:
            with self.subTest(value=value, citation=citation):
                selected = answer(value, [citation])
                self.assertEqual(render_answer(selected, [proof]), selected)
        selected = answer("×3 (après 22 h et avant 5 h)", [SOURCE])
        negative = facts(factor(condition="La majoration ne s’applique jamais après 22 h et avant 5 h."))
        self.assertEqual(render_answer(selected, [negative]), selected)
        self.assertEqual(render_answer(selected, [{**proof, "error": True}]), selected)

    def test_keeps_an_already_citable_value_and_rejects_competing_locators(self):
        other = SOURCE.replace("#page=7", "#page=11")
        proof = facts(factor(), factor(source=other))
        selected = answer("×3 (après 22 h et avant 5 h)", [SOURCE.split("#")[0]])
        self.assertEqual(render_answer(selected, [proof]), selected)
        already_short = answer("3 jours pour les stagiaires", [SOURCE])
        shorter = {"valeurCitable": "3 jours", "condition": "Pour les stagiaires.", "urlSource": SOURCE}
        exact = {"valeurCitable": "3 jours pour les stagiaires", "urlSource": SOURCE}
        self.assertEqual(render_answer(already_short, [facts(shorter, exact)]), already_short)

    def test_deduplicates_an_attested_reading_link_beside_the_original_source(self):
        calls = [call({"resultats": [{"url": COVERAGE, "chiffres": [factor()]}]})]
        self.assertEqual(render_answer(answer("×3", [SOURCE, COVERAGE]), calls), answer("×3", [SOURCE]))
        for links in ([COVERAGE], [SOURCE, COVERAGE.replace("version-2", "version-1")],
                      [SOURCE, COVERAGE, "https://example.org/autre-preuve"]):
            selected = answer("×3", links)
            self.assertEqual(render_answer(selected, calls), selected)

    def test_uses_the_source_of_an_explicit_absence_in_the_same_scope(self):
        selected = answer("Plafond non indiqué", [COVERAGE], "indisponible")
        expected = answer("Plafond non indiqué", [SOURCE], "indisponible")
        self.assertEqual(render_answer(selected, [call(absence())]), expected)
        self.assertEqual(render_answer(selected, [call({"volets": [absence()]})]), expected)
        mismatched_scope = call({"couverture": {"url": COVERAGE}, "volets": [absence(coverage="https://polradar.fr/registres/")]})
        self.assertEqual(render_answer(selected, [mismatched_scope]), selected)

    def test_only_uses_an_absence_that_is_unique_and_actually_observed(self):
        selected = answer("Plafond non indiqué", [COVERAGE], "indisponible")
        conflicting = [call(absence()), call(absence(source="https://example.org/annexe.pdf"))]
        self.assertEqual(render_answer(selected, conflicting), selected)
        self.assertEqual(render_answer(selected, [call(absence(source="http://example.org/"))]), selected)
        self.assertEqual(render_answer(selected, [call(absence(), error=True)]), selected)
        extra_citation = answer("Plafond non indiqué", [COVERAGE, "https://example.org/message"], "indisponible")
        self.assertEqual(render_answer(extra_citation, [call(absence())]), extra_citation)
        positive = answer("Plafond non indiqué", [COVERAGE])
        self.assertEqual(render_answer(positive, [call(absence())]), positive)


class PreciseAnswers(unittest.TestCase):
    def test_recovers_a_single_pdf_page_and_never_switches_a_cited_page(self):
        base = SOURCE.split("#")[0]
        other = SOURCE.replace("#page=7", "#page=11")
        self.assertEqual(render_answer(answer("×3", [base]), [facts(factor())]), answer("×3", [SOURCE]))
        for selected, calls in [
            (answer("×3", [other]), [facts(factor())]),
            (answer("×3", [base]), [facts(factor(), factor(other))]),
            (answer("×3", [base]), [facts(factor(base + "#section"))]),
        ]:
            self.assertEqual(render_answer(selected, calls), selected)

    def test_single_duel_score_requires_two_unambiguous_names_and_proofs(self):
        def row(name, value):
            return {"libelle": name, "valeurCitable": value, "urlSource": SOURCE, "unite": "%"}

        a = row("Camille Durand", "52 %")
        b = row("Claude Martin", "48 %")
        scenario = {"titre": "Second tour · Duel", "chiffres": [b, a]}
        info = {"etat": "documente", "intention": "sondage", "resultats": [scenario]}
        report = answer("48 %", [SOURCE])
        report["faits"] += answer("52 %", [SOURCE])["faits"]
        single = "Dans cette enquête, à combien est Durand contre Claude Martin ?"
        self.assertEqual(render_answer(report, [call(info)], question=single), answer("52 %", [SOURCE]))
        for prompt in [
            "Quels sont les scores de Durand et Martin ?",
            "Quel est le score de Durand contre Dupont ?",
            "Quel est le score de Martin et quel est le score de Durand contre Martin ?",
        ]:
            self.assertEqual(render_answer(report, [call(info)], question=prompt), report)
        self.assertEqual(render_answer(report, [call(info), call(info)], question=single), report)
        self.assertEqual(render_answer(report, [call(dict(info, etat="partiel"))], question=single), report)
        scenario["chiffres"] = [a, row("Alex Durand", "48 %")]
        self.assertEqual(render_answer(report, [call(info)], question=single), report)
