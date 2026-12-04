import json
import runpy
import tempfile
import unittest
from pathlib import Path


passages = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts/build-search-passages.py'))


class PublishedPassagesTest(unittest.TestCase):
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
