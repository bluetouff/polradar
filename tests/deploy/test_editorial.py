import importlib.util
import json
import sys
import unittest
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

path = Path(__file__).resolve().parents[2] / "scripts/editorial-collect.py"
spec = importlib.util.spec_from_file_location("editorial_collector", path)
ed = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ed)


class EditorialCollection(unittest.TestCase):
    def test_targeted_retry_cannot_produce_a_publishable_report(self):
        catalogue = {
            'sources': [
                {'id': 'source-a', 'url': 'https://campagne.example/a', 'kind': 'campagne'},
                {'id': 'source-b', 'url': 'https://campagne.example/b', 'kind': 'campagne'},
            ],
            'candidates': [],
            'events': [],
            'campaign-agenda': {'events': []},
            'editorial-reviews': [],
        }
        settings = {
            'candidates': {},
            'sections': {'agenda': {'sources': ['source-a', 'source-b'], 'query': 'agenda'}},
            'announcements': {'agenda': ['source-a']},
            'reviewOrigins': [catalogue['sources'][1]],
        }
        with TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'scripts').mkdir()
            (root / 'scripts/editorial-origins.json').write_text(json.dumps(settings))
            source = catalogue['sources'][0]
            check = {'source': source['id'], 'url': source['url'], 'ok': False, 'publications': [], 'proposals': []}
            with patch.object(ed, 'ROOT', root), patch.object(ed, 'read', side_effect=catalogue.__getitem__), patch.object(ed, 'examine', return_value=check) as examine, patch.object(ed, 'search') as search:
                with patch.object(sys, 'argv', ['editorial-collect.py', '--origin', 'source-a']):
                    ed.main()
                search.assert_not_called()
                examine.assert_called_once()
                self.assertEqual(examine.call_args.args[0][0], source)
                path = root / 'artifacts/editorial/reprise-origine.json'
                collected = json.loads(path.read_text())
                self.assertEqual(collected['scope'], 'origine')
                self.assertEqual(collected['requestedSource'], 'source-a')
                self.assertEqual(collected['checks'], [check])
                self.assertFalse((path.parent / 'edition.json').exists())
                with patch.object(sys, 'argv', ['editorial-collect.py', '--origin', 'source-a', '--out', str(path.parent / 'edition.json')]), self.assertRaises(SystemExit) as rejected:
                    ed.main()
                self.assertEqual(rejected.exception.code, 2)
                with patch.object(sys, 'argv', ['editorial-collect.py', '--origin', 'source-a', '--out', str(root / 'publique.json')]), self.assertRaises(SystemExit) as rejected:
                    ed.main()
                self.assertEqual(rejected.exception.code, 2)

    def test_primary_date_and_identity(self):
        today = date(2026, 11, 22)
        page = ed.Page(
            b'<h1>Un meeting de campagne</h1><meta property="article:published_time" content="2026-11-21T23:30:00Z">'
        )
        url = "https://campagne.example/article"
        item, _ = ed.article_at(page, url, {"campagne.example"}, "", None, today, today)
        self.assertEqual(item["date"], "2026-11-22")
        self.assertIsNone(item["event"])
        no_date = ed.Page(
            b'<h1>Un meeting de campagne</h1><meta property="article:modified_time" content="2026-11-22">'
        )
        self.assertIsNone(
            ed.article_at(
                no_date, url, {"campagne.example"}, "Autre titre", today, today, today
            )
        )
        self.assertTrue(
            ed.article_at(
                no_date,
                url,
                {"campagne.example"},
                "Un meeting de campagne",
                today,
                today,
                today,
            )
        )
        other = ed.Page(
            b'<h1>Titre du document</h1><link rel="canonical" href="https://autre.example/article">'
        )
        self.assertIsNone(
            ed.article_at(
                other,
                url,
                {"campagne.example"},
                "Titre du document",
                today,
                today,
                today,
            )
        )

    def test_plain_data_and_same_publisher_links(self):
        with self.assertRaises(ValueError):
            ed.feed_items(b"<!DOCTYPE rss><rss/>")
        self.assertIsNone(
            ed.url_for(
                "https://campagne.example/",
                "//elsewhere.example/n",
                {"campagne.example"},
            )
        )
        self.assertIsNone(
            ed.url_for(
                "https://campagne.example/", "/r?next=anything", {"campagne.example"}
            )
        )
        self.assertIsNone(
            ed.url_for("https://campagne.example/", "/%2fsecret", {"campagne.example"})
        )
        self.assertEqual(
            ed.url_for(
                "https://campagne.example/",
                "/nouveau?utm_source=test",
                {"campagne.example"},
            ),
            "https://campagne.example/nouveau",
        )
        self.assertIsNone(ed.pubday("2026-02-31"))
        self.assertEqual(
            ed.feed_items(
                b"<rss><channel><item><title>Document</title><link>https://campagne.example/a</link><pubDate>Sun, 22 Nov 2026 12:00:00 GMT</pubDate></item></channel></rss>"
            )[0][2],
            date(2026, 11, 22),
        )

    def test_empty_unavailable_and_out_of_window_search(self):
        today = date(2026, 11, 22)
        task = ("personne", '"Exemple Nom"', "Exemple Nom")
        for status, body, count in [
            (503, b"", None),
            (200, b"<html>erreur</html>", None),
            (200, b"<rss><channel/></rss>", 0),
            (
                200,
                b"<rss><channel><item><pubDate>2019-01-01</pubDate></item></channel></rss>",
                0,
            ),
        ]:
            with patch.object(
                ed.watch, "fetch", return_value=(status, "application/xml", body)
            ):
                self.assertEqual(
                    ed.search(task, today, today),
                    {
                        "id": "personne",
                        "count": count,
                        "engine": "google" if count is not None else None,
                        "leads": [],
                    },
                )

    def test_announcement_requires_the_identified_performer(self):
        today = date(2026, 11, 22)
        url = "https://campagne.example/meeting"
        obj = {
            "@type": "Event",
            "name": "Meeting à Paris",
            "datePublished": "2026-11-21",
            "startDate": "2026-12-06T14:30:00+01:00",
            "location": {
                "name": "Salle",
                "address": {"addressCountry": "FR", "addressLocality": "Paris"},
            },
            "performer": {"@type": "Person", "name": "Exemple Nom"},
        }

        def extract(event):
            page = ed.Page(
                (
                    '<h1>Meeting à Paris</h1><meta property="article:published_time" content="2026-11-21"><script type="application/ld+json">'
                    + json.dumps(event)
                    + "</script>"
                ).encode()
            )
            return ed.article_at(
                page, url, {"campagne.example"}, "", None, date(2026, 11, 20), today
            )[0]

        self.assertEqual(extract(obj)["event"]["performer"], "Exemple Nom")
        for status in ("EventRescheduled", "EventPostponed"):
            self.assertIsNone(extract({**obj, "eventStatus": status})["event"])
        del obj["performer"]
        self.assertIsNone(extract(obj)["event"])

    def test_bing_takes_over_a_failed_index_without_opening_its_redirects(self):
        today = date(2026, 11, 22)
        rss = b"<rss><channel><item><title>Exemple Nom en meeting</title><link>https://www.bing.com/news/apiclick.aspx?url=https%3A%2F%2Fcampagne.example%2Fnews</link><pubDate>2026-11-22</pubDate></item></channel></rss>"
        with patch.object(
            ed.watch,
            "fetch",
            side_effect=[(503, "text/html", b""), (200, "application/rss+xml", rss)],
        ) as fetch:
            result = ed.search(("personne", "Exemple Nom", "Exemple Nom"), today, today)
        self.assertEqual([result["engine"], result["count"]], ["bing", 1])
        self.assertEqual(result["leads"][0]["publisher"], "campagne.example")
        self.assertIsNone(result["leads"][0]["article"])
        self.assertEqual(fetch.call_count, 2)

    def test_catches_up_an_individual_search_after_outage(self):
        recent = {
            "checkedAt": "2026-11-21T18:00:00Z",
            "hosted": {
                "queries": [{"id": "alpha", "count": 0}, {"id": "beta", "count": None}],
                "checks": [{"ok": True}],
            },
        }
        older = {
            "checkedAt": "2026-11-18T18:00:00Z",
            "candidates": ["alpha", "beta"],
            "sections": [],
        }
        self.assertEqual(
            ed.research_start(date(2026, 11, 22), [recent, older], ["alpha", "beta"]),
            date(2026, 11, 16),
        )

    def test_numbered_headings_ignore_conflicting_or_zero_numbers(self):
        source = {
            "id": "programme",
            "url": "https://campagne.example/droit",
            "kind": "parti",
        }
        page = ed.Page(
            b"<h2>Proposition 1 : Conserver le texte</h2><h2>Proposition 1 : Conserver le texte</h2><h2>Proposition 2 : Texte A</h2><h2>Proposition 2 : Texte B</h2><h2>Proposition 0 : Invalide</h2>"
        )
        today = date(2026, 11, 22)
        with patch.object(ed, "page_at", return_value=(page, source["url"])):
            self.assertEqual(
                ed.examine((source, [], [], True), today, today, {})["proposals"],
                [{"number": 1, "title": "Conserver le texte"}],
            )

    def test_completed_replay_requires_a_source_date_and_keeps_diffusion_separate(self):
        source = {
            "id": "diffuseur",
            "pathPrefix": "/video/episode/",
        }
        url = "https://diffuseur.example/video/episode/le-debat"
        today = date(2026, 12, 5)
        feed = '<h1>Le débat présidentiel</h1><meta property="og:title" content="Le débat présidentiel en replay">'

        def find(markup):
            return ed.review_findings(
                ed.Page((feed + markup).encode()), url, {"diffuseur.example"},
                None, source, [("exemple", "Exemple Nom")], today.replace(day=4), today,
            )

        recommendations = '<a href="/video/episode/autre"><span>Diffusé le</span> <span>03/12/2026</span></a>'
        self.assertEqual(find("<div><span>Diffusé le</span> <span>04/12/2026 à 20:30</span></div>" + recommendations), [
            ("replays", {
                "source": "diffuseur",
                "url": url,
                "title": "Le débat présidentiel",
                "published": None,
                "candidates": [],
                "broadcastDate": "2026-12-04",
            }),
        ])
        self.assertEqual(find(recommendations), [])
        self.assertEqual(find("<div>Diffusé le 07/12/2026 à 20:30</div>"), [])
        self.assertEqual(find("<p>Direct le lundi 7 décembre</p>"), [])
        self.assertEqual(find(
            '<div>Diffusé le 04/12/2026</div><meta name="description" content="Le replay sera disponible le 7 décembre">'
        ), [])

    def test_third_party_release_separates_distinct_events_and_ignores_cancellation(self):
        url = "https://organisateur.example/communiques/deux-grands-oraux"
        page = ed.Page("""
            <h1>Les candidats face à la presse présidentielle en direct</h1>
            <p>Un grand oral des candidats lundi 7 décembre, en direct.</p>
            <h2>Le Grand Oral de la Jeunesse</h2>
            <p>Faute de réunir l’ensemble des candidats ce lundi 7 décembre,
            le Grand Oral de la Jeunesse est reporté au vendredi 15 janvier prochain.</p>
            <h2>La rencontre avec la presse régionale</h2>
            <p>La rencontre est annulée.</p>
            <span>Publié le</span><time>Vendredi 4 décembre 2026</time>
        """.encode())
        findings = ed.review_findings(
            page, url, {"organisateur.example"}, None, {"id": "organisateur"}, [],
            date(2026, 12, 4), date(2026, 12, 5),
        )
        self.assertEqual(findings, [("reports", {
            "source": "organisateur",
            "url": url,
            "title": "Le Grand Oral de la Jeunesse",
            "published": "2026-12-04",
            "candidates": [],
            "status": "reprogramme",
            "previousDate": "2026-12-07",
            "newDate": "2027-01-15",
        })])

    def test_structured_reschedule_does_not_send_new_date_to_public_agenda(self):
        url = "https://campagne.example/meeting"
        today = date(2026, 12, 5)
        name = "Meeting de campagne présidentielle"
        event = {
            "@type": "Event",
            "name": name,
            "startDate": "2026-12-07",
            "location": {"address": {"addressCountry": "FR", "addressLocality": "Paris"}},
            "performer": {"@type": "Person", "name": "Exemple Nom"},
        }
        postponed = {
            **event,
            "startDate": "2027-01-15",
            "previousStartDate": "2026-12-07",
            "eventStatus": "https://schema.org/EventRescheduled",
        }
        page = ed.Page((
            '<meta property="article:published_time" content="2026-12-05">'
            f'<h1>{name}</h1><script type="application/ld+json">'
            + json.dumps([event, postponed]) + '</script>'
        ).encode())
        hosts = {"campagne.example"}
        article, _ = ed.article_at(page, url, hosts, "", None, today, today)
        self.assertIsNone(article["event"])
        findings = ed.review_findings(page, url, hosts, article, {"id": "campagne"}, [], today, today)
        self.assertEqual(
            [(kind, row["previousDate"], row["newDate"]) for kind, row in findings],
            [("reports", "2026-12-07", "2027-01-15")],
        )

    def test_review_uses_same_publisher_and_deduplicates_canonical_urls(self):
        today = date(2026, 12, 5)
        source = {
            "id": "diffuseur",
            "kind": "presse",
            "url": "https://diffuseur.example/index",
            "pathPrefix": "/videos/",
        }
        url = "https://diffuseur.example/videos/debat"
        index = ed.Page(("""
            <a href="/videos/debat?utm_source=index">Le débat présidentiel en replay</a>
            <a href="/videos/debat">Le débat présidentiel en replay</a>
            <a href="/hors-perimetre">Un autre débat présidentiel en replay</a>
            <a href="https://tiers.example/videos/erreur">Le débat présidentiel en replay</a>
        """).encode())
        article = ed.Page(("""
            <link rel="canonical" href="/videos/debat">
            <h1>Le débat présidentiel en replay</h1>
            <meta property="article:published_time" content="2026-12-05">
        """).encode())
        findings = []
        with patch.object(ed, "page_at", side_effect=[(index, source["url"]), (article, url)]) as fetch:
            row = ed.examine((source, [], [], False), today, today, {}, review=findings)
        self.assertEqual(fetch.call_count, 2)
        self.assertEqual(row["publications"][0]["url"], url)
        self.assertEqual(len(findings), 1)
        duplicate = {**findings[0][1], "url": url.replace("://", "://www.") + "/"}
        publications = ed.media_publications([*findings, ("replays", duplicate)])
        self.assertEqual(publications["replays"], [findings[0][1]])
        self.assertEqual(publications["reports"], [])

    def test_only_complete_mode_collects_media_for_publication(self):
        datasets = {"candidates": [], "sources": [], "campaign-agenda": {"events": []}, "editorial-reviews": [], "events": []}
        config = {
            "sections": {}, "candidates": {}, "announcements": {},
            "reviewOrigins": [{"id": "diffuseur", "url": "https://diffuseur.example/", "kind": "presse"}],
        }
        for announcements_only in (True, False):
            with self.subTest(announcements_only=announcements_only), TemporaryDirectory() as folder:
                root = Path(folder)
                target = root / "edition-test.json"
                (root / "scripts").mkdir()
                (root / "scripts/editorial-origins.json").write_text(json.dumps(config))
                args = ["editorial-collect.py", "--out", str(target)]
                if announcements_only:
                    args.append("--announcements-only")
                response = {"source": "diffuseur", "url": config["reviewOrigins"][0]["url"], "ok": False}
                with patch.object(sys, "argv", args), patch.object(ed, "ROOT", root), patch.object(
                    ed, "read", side_effect=datasets.__getitem__,
                ), patch.object(
                    ed.watch, "configure_cache"
                ), patch.object(ed.watch.STATE, "save"), patch.object(ed, "examine", return_value=response) as examine:
                    ed.main()
                self.assertEqual(examine.call_count, 0 if announcements_only else 1)
                self.assertTrue(target.is_file())
                edition = json.loads(target.read_text())
                self.assertEqual(edition["checks"], [])
                self.assertEqual("media" in edition, not announcements_only)
                if not announcements_only:
                    self.assertEqual(edition["media"], {"replays": [], "reports": []})
