import json
import runpy
import tempfile
import unittest
from pathlib import Path


passages = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts/build-search-passages.py'))


class PublishedPassagesTest(unittest.TestCase):
    def test_english_vocabulary_only_uses_visible_reviewed_prose(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'api').mkdir()
            article = root / 'en/explainers/canals'
            article.mkdir(parents=True)
            edition = root / 'api/presentations-en.json'
            record = dict(id='canals', url='/en/explainers/canals/', title='Canals')
            edition.write_text(json.dumps(dict(explainers=[record])))
            (article / 'index.html').write_text("""
                <nav><p>Menu</p></nav><article class="prose"><h2>Waterways</h2>
                <p>Lock &amp; <a href="https://example.org/">bridge</a> lock.</p>
                <p hidden>draft</p><script>hidden</script><section class="article-sources">
                <p>Credits</p></section></article>""")
            index = passages['index_english_stories']
            index(root)
            data = edition.read_bytes()
            self.assertEqual(json.loads(data)['explainers'],
                             [dict(record, searchTerms='bridge lock waterways')])
            index(root)
            self.assertEqual(edition.read_bytes(), data)
            (article / 'index.html').write_text('<article class="prose"><p hidden>draft</p></article>')
            with self.assertRaises(ValueError):
                index(root)
            (article / 'index.html').write_text('<article class="prose"><p>' + 'a' * 32769 + '</p></article>')
            with self.assertRaises(ValueError):
                index(root)
            for bad in [dict(record, id='../canals'), dict(record, url='/en/explainers/other/')]:
                edition.write_text(json.dumps(dict(explainers=[bad])))
                with self.assertRaises(ValueError):
                    index(root)

    def test_english_brief_indexes_body_and_milestones_only_for_complete_copy(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'api').mkdir()
            article = root / 'en/briefs/canals'
            article.mkdir(parents=True)
            edition = root / 'api/presentations-en.json'
            record = dict(id='canals', url='/en/briefs/canals/', coverage='full')
            draft = dict(id='draft', url='/en/briefs/draft/', coverage='summary')
            edition.write_text(json.dumps(dict(explainers=[], briefs=[record, draft])))
            (article / 'index.html').write_text("""
                <article><ol data-search-body><li><strong>July</strong><p>Works</p></li></ol>
                <div data-search-body><p>Locks repaired</p><p hidden>draft</p></div>
                <p>Original brief</p></article>""")
            index = passages['index_english_stories']
            index(root)
            self.assertEqual(json.loads(edition.read_bytes())['briefs'],
                             [dict(record, searchTerms='july locks repaired works'), draft])
            edition.write_text(json.dumps(dict(explainers=[], briefs=[dict(record, url='/en/explainers/canals/')])))
            with self.assertRaises(ValueError):
                index(root)

    def test_article_table_notes_links_and_private_controls(self):
        html = '''<article class="prose"><h2 id="secteur">Secteur nord</h2>
        <p>Les <b>chenaux</b> sont ouverts. <a href="https://example.org/registre#r">Registre</a></p>
        <script>confidentiel</script><nav><p>Navigation</p></nav><p hidden>Inédit</p>
        <table aria-describedby="note"><caption>Durée en heures</caption>
        <tr><th>Zone</th><th>Hiver</th></tr><tr><th scope="row">Est</th><td>12</td></tr>
        <tr><th scope="row">Ouest</th><td>18</td></tr></table>
        <p id="note">Sauf en cas de crue. <a href="https://example.org/acte#annexe">Annexe</a></p></article>'''
        rows = list(passages['page_passages'](html, 'dossier'))
        self.assertEqual(len(rows), 4)
        self.assertIn('Les chenaux sont ouverts.', rows[0][2])
        self.assertEqual(rows[0][3][0]['url'], 'https://example.org/registre#r')
        self.assertIn('Zone : Est | Hiver : 12', rows[1][2])
        self.assertIn('Durée en heures', rows[1][2])
        self.assertIn('Sauf en cas de crue.', rows[2][2])
        self.assertEqual(rows[1][3][0]['url'], 'https://example.org/acte#annexe')
        self.assertEqual(rows[1][1], 'secteur')

    def test_future_collection_is_indexed_and_a_link_does_not_supply_text(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for path in ('api', 'data', 'cahiers/nord'):
                (root / path).mkdir(parents=True)
            def save(path, data):
                (root / path).write_text(json.dumps(data))
            sources = [{'id': 'exemple', 'url': 'https://example.org/original', 'title': 'Le registre', 'kind': 'institution'}]
            save('data/sources.json', sources)
            save('data/proposal-evolution.json', {'states': []})
            save('data/economic-statements.json', [])
            save('api/recherche.json', [dict(id='cahier-nord', title='Cahier nord', type='cahier', url='/cahiers/nord/'),
                                       dict(id='source-exemple', title='Le registre', type='source', url=sources[0]['url'])])
            (root / 'cahiers/nord/index.html').write_text('<main><article><p>Marais salants.</p></article></main>')
            build = lambda: passages['build'](root, root / 'data')
            first = build()
            self.assertEqual(first, build())
            manifest = lambda: json.loads((root / 'api/passages/catalogue.json').read_bytes())
            self.assertEqual((manifest()['passages'], manifest()['sourcesNoticeSeule']), (1, 1))
            (root / 'data/passages-sources').mkdir()
            save('data/passages-sources/exemple.json', {'couverture':'extraits','passages':[
                {'texte':'Les salicornes sont recensées.', 'repere':'Annexe B', 'fragment':'annexe-b'}]})
            self.assertNotEqual(first, build())
            self.assertEqual((manifest()['passages'], manifest()['sourcesAvecExtrait']), (2,1))

    def test_public_urls(self):
        for value in ('javascript:alert(1)', 'https://example.org@127.0.0.1/a', 'https://secret.internal/a', 'https://abc.org/a\n'):
            self.assertFalse(passages['public_url'](value))
