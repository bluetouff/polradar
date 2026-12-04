import datetime
from pathlib import Path
import runpy
import sys
import tempfile
import unittest

SCRIPTS = Path(__file__).resolve().parents[2] / 'scripts'
sys.path.insert(0, str(SCRIPTS))
import source_passage_text as passages

collector = runpy.run_path(str(SCRIPTS / 'collect-source-passages.py'))
build = runpy.run_path(str(SCRIPTS / 'build-search-passages.py'))


class FicheSourcePassages(unittest.TestCase):
    def test_undecorated_western_html_and_canonical_paragraph(self):
        body = '<html><head><link rel="canonical" href="/bulletin"></head><main><p>Le registre précise les conditions et les exceptions applicables à la récolte de l’année précédente.</p></main></html>'
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'source.html'
            path.write_bytes(body.encode('cp1252'))
            def excerpts(url):
                src=passages.SourceText(passages.segments(path,'text/html',url))
                return list(src.document_excerpts('Bulletin',[dict(title='Bilan trimestriel')]))
            self.assertIn('récolte',excerpts('https://example.org/bulletin')[0]['texte'])
            self.assertEqual(excerpts('https://example.org/autre'),[])
    def test_fragment_needs_one_occurrence_and_its_context(self):
        body = 'La salicorne mesure dix centimètres sauf en hiver.'
        blocks = [(1, 'Nord. '+body, ''), (2, 'Sud. '+body, '')]
        index = passages.SourceText(blocks)
        ref = dict(title=body, description=body, locator='page 2', fragment=':~:text=salicorne%20mesure,dix%20centim%C3%A8tres')
        self.assertIn('sauf en hiver', index.locate(ref)['texte'])
        self.assertIsNone(index.locate(dict(ref, locator='Observations')))
        self.assertIsNone(index.locate(dict(ref, fragment=':~:text=expression%20absente')))
        self.assertEqual(index.locate(dict(ref, fragment='page=1'))['page'], 1)

    def test_only_publisher_text_and_qualified_source_scope(self):
        html = passages.Publication()
        html.feed('<main><h1>Observations</h1><p>Le registre recense les salicornes de la rive ouest dans la zone inondée.</p>'
                  '<nav><p>Annonce salicornes de la rive ouest</p></nav></main>')
        html.close()
        index = passages.SourceText(html.segments)
        result = list(index.document_excerpts('Bulletin', [dict(title='Salicornes de la rive ouest')]))
        self.assertEqual(len(result), 1)
        self.assertIn('zone inondée', result[0]['texte'])
        self.assertNotIn('Annonce', result[0]['texte'])

    def test_future_revisions_get_priority_over_publisher_retries(self):
        doc = dict(source=dict(id='registre', url='https://example.org/registre'),links=[dict(version=1)])
        docs = {'registre':doc}
        state = {}
        collector['update_coverage'](state,docs,[dict(id='registre',etat='robots-excluded')],datetime.date(2026,1,1))
        def pending(day, limit=1):
            return collector['pending_documents'](docs,state,day,limit)
        self.assertEqual(pending('2026-01-02'),[])
        docs['nouveau'] = dict(source=dict(id='nouveau'),links=[])
        self.assertEqual(pending('2026-03-01'),['nouveau'])
        docs['registre']['links'][0]['version']=2
        self.assertEqual(set(pending('2026-01-02',2)),{'nouveau','registre'})

    def test_locator_only_and_edition_bound_original(self):
        src={'registre':dict(title='Relevé',url='https://example.org/releve')}
        m=dict(id='salicorne',title='Salicornes de la baie',revision=2,scope='campagne',
               sourceRefs=[dict(sourceId='registre',locator='Rive ouest',fragment='rive')])
        corpus={'measures':[m],'versions':[dict(measureId=m['id'],number=2,id='v2')]}
        key=('registre','salicorne',2,'Rive ouest','rive')
        match=({'texte':'La récolte est close en hiver.'},{'fragment':'page=4','termes':['hiver']})
        for rows, expected_natures in [({key:match},['citation-originale','texte-editorial']),
                                        ({(key[0],key[1],1,*key[3:]):match},['texte-editorial'])]:
            emitted=[]
            counts=build['measure_passages'](corpus,src,rows,lambda *a,**kw:emitted.append((a,kw)))
            self.assertEqual(counts,({'registre'},1))
            self.assertEqual([a[1] for a, _ in emitted],expected_natures)
            self.assertEqual(emitted[-1][1]['binding']['version'],'v2')
            self.assertEqual(emitted[-1][0][2], 'Rive ouest')
