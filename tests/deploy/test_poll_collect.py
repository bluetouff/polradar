import importlib.util
import json
from pathlib import Path
from datetime import date
import tempfile
from unittest.mock import Mock, patch
import unittest


def load(name, filename):
    scripts = Path(__file__).resolve().parents[2] / 'scripts'
    spec = importlib.util.spec_from_file_location(name, scripts / filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


polls = load('poll_collector', 'collect-polls.py')


class PollCollectorTests(unittest.TestCase):
    def ifop_inline_fixture(self):
        method = ("Ifop Notice technique Méthodologie\n"
                  "Etude réalisée par Ifop pour Journal exemple Echantillon\n"
                  "L'enquête a été menée auprès d'un échantillon de 300 personnes inscrites sur les listes électorales, "
                  "extrait d'un échantillon de 350 personnes. Méthode des quotas. "
                  "Les interviews ont été réalisées par questionnaire auto-administré en ligne du 14 au 16 décembre 2026.")
        def table(label, tour, rows, base, sure):
            return '\n'.join([
                "Les intentions de vote à l’élection présidentielle – Hypothèse " + label,
                f"Question : Si dimanche prochain se déroulait le {tour} tour de l'élection présidentielle ?",
                "En pourcentage des suffrages exprimés",
                "Base : Ensemble des personnes inscrites sur les listes",
                f"électorales ayant exprimé une intention de vote ({base}, dont    Résultats publiés    Marge d'erreur",
                f"{sure} certains d'aller voter)",
                "(%)    (± X,X points)",
                *rows,
                "TOTAL    100",
                "Ne sait pas    3,5",
                "Abstention    1,4",
                "Blanc ou nul    1,9",
            ])
        first = table('test premier', 'premier', [
            'Anne Cas    39,5    2,1',
            'Basile Cas    25,5    1,3',
            'Claire Cas    20    2,1',
            'Denis Cas    15    1,2',
            'Emma Cas    -    -',
            'Farid Cas    < 0,5    -',
        ], 240, 200)
        second = table('test second', 'second', [
            'Anne Cas    51    2,1',
            'Basile Cas    49    2,1',
        ], 230, 180)
        return [method, 'Tableau hors sondage\n' + first + '\n' + second]

    def test_ifop_inline_margins_distinguish_tables_on_the_same_page(self):
        pages = self.ifop_inline_fixture()
        item = {'number': '11101', 'institute': 'ifop', 'published': date(2026, 12, 16),
                'url': polls.notice_url('8101')}
        _, rows = polls.import_notice(item, pages, {}, date(2026, 12, 18))
        self.assertEqual([(r['id'],r['noticePage'],r['round']) for r in rows], [
            ('ifop-2026-12-16-11101-p2-h1', 2, 'premier'),
            ('ifop-2026-12-16-11101-p2-h2', 2, 'second'),
        ])
        self.assertEqual(rows[0]['results'][-2]['percentage'], None)
        self.assertNotIn('below', rows[0]['results'][-2])
        self.assertEqual(rows[0]['results'][-1]['below'], .5)
        self.assertEqual(rows[0]['margin'], {'min': 1.2, 'max': 2.1, 'confidence': None})
        self.assertIsNone(rows[0]['usefulSample'])
        self.assertIsNone(rows[0]['noIntention'])
        self.assertIn('240', rows[0]['uncertainty'])
        self.assertIn('200', rows[0]['uncertainty'])
        self.assertIn('Ne sait pas 3,5 %, Abstention 1,4 %, Blanc ou nul 1,9 %', rows[0]['uncertainty'])

    def test_ifop_inline_margins_reject_partial_or_misaligned_tables(self):
        method, tables = self.ifop_inline_fixture()
        for corrupt in [
            tables.replace('Marge d\'erreur', 'Autre colonne', 1),
            tables.replace('TOTAL    100', 'TOTAL    80', 1),
            tables.replace('240, dont', '100, dont', 1),
            tables.replace('test second', 'test premier', 1)
                  .replace('le second tour', 'le premier tour', 1),
            tables.replace("électorales ayant exprimé une intention de vote", "autre ensemble", 1),
        ]:
            with self.subTest(case=corrupt[:50]):
                with self.assertRaises((ValueError, StopIteration, IndexError)):
                    polls.ifop([method, corrupt], {})

    def test_catalogue_binds_day_and_download_to_commission(self):
        def entry(path, label, css='download-line'):
            return f'<p class="{css}"><a class="pdf_download" href="{path}">{label}</a> - Novembre 2026</p>'

        body = ''.join([
            entry('/medias/fichiers/open/2410', '10382 Pres IV YOUGOV Le Huffpost 19 novembre', 'download-line-alt'),
            entry('/notices/medias/fichiers/add/2410', '10382 Pres IV YOUGOV Le Huffpost 19 novembre'),
            entry('//example.org/medias/fichiers/open/123', '10390 Pres IV IFOP 19 novembre'),
            entry('/medias/fichiers/open/111?next=other', '10391 Pres IV IFOP 19 novembre'),
            entry('/medias/fichiers/open/112', '10392 Pres IV IFOP 20 novembre'),
            entry('/notices/medias/fichiers/add/113', '10393 Pres logement IFOP 19 novembre'),
        ]).encode()
        rows = polls.notices(body, date(2026, 11, 19))
        self.assertEqual(rows, [{
            'number': '10382',
            'downloadId': '2410',
            'url': polls.ORIGIN + '/medias/fichiers/open/2410',
            'published': date(2026, 11, 19),
            'institute': 'yougov',
        }])

    def test_inventory_keeps_opinion_old_and_undated_items_separate_from_import(self):
        row = lambda path, label, edition: f'<p class="download-line"><a class="pdf_download" href="{path}">{label}</a>{edition}</p>'
        body = (row('/medias/fichiers/open/2419', '10395 Pres barometre politique ODOXA', '- Novembre 2026') +
                row('/notices/medias/fichiers/add/2258', '9889A Pres IV', '- Septembre 2024') +
                row('/notices/medias/fichiers/add/2411', 'Libellé nouveau', '') +
                row('/notices/open/2445', '10416 Pres rapports PR et presse', '- Décembre 2026')).encode()
        inventory = polls.catalogue_rows(body)
        self.assertEqual([r['number'] for r in inventory], ['10395','9889a',None,'10416'])
        self.assertEqual([r['listedMonth'] for r in inventory], ['2026-11','2024-09',None,'2026-12'])
        self.assertEqual(polls.notices(body, date(2026,11,24)), [])
        with self.assertRaises(ValueError):
            polls.catalogue_rows(body + row('//example.org/other', 'Étranger', '').encode())
        with self.assertRaises(ValueError):
            polls.catalogue_rows(body + row('/notices/medias/fichiers/add/2419','Contradictoire','').encode())

    def test_short_notice_links_remain_relative_with_a_single_numeric_id(self):
        def row(path):
            return (f'<p class="download-line-alt"><a class="pdf_download" href="{path}">'
                    '10428 Pres Les Occitans et la laïcité</a> - Décembre 2026</p>').encode()

        valid = row('/notices/add/2458')
        self.assertEqual(polls.catalogue_rows(valid), [{
            'downloadId': '2458', 'number': '10428',
            'label': '10428 Pres Les Occitans et la laïcité', 'listedMonth': '2026-12',
        }])
        for path in ('//example.org/notices/add/2458', '/notices/add/2458?x=1',
                     '/notices/add/0', '/notices/add/2458/extra', '/notices/add/../2458'):
            with self.subTest(path=path), self.assertRaises(ValueError):
                polls.catalogue_rows(valid + row(path))

    def test_published_notices_keep_the_same_identity_across_commission_paths(self):
        rows = [
            {'id': 'ancienne', 'url': polls.ORIGIN + '/notices/medias/fichiers/add/2410'},
            {'id': 'recente', 'url': polls.ORIGIN + '/medias/fichiers/open/2440'},
            {'id': 'pdf-archive', 'url': polls.ORIGIN + '/notices/files/notices/2024/septembre/9889A-notice.pdf'},
            {'id': 'pdf-recente', 'url': polls.ORIGIN + '/files/notices/2026/decembre/10409-notice.pdf'},
            {'id': 'autre-site', 'url': 'https://example.org/medias/fichiers/open/2499'},
            {'id': 'hors-serie', 'url': polls.ORIGIN + '/medias/fichiers/open/2498'},
        ]
        displayed = [{'noticeSource': row['id']} for row in rows[:-1]]
        source_ids, download_ids = polls.published_notices(displayed, rows)
        self.assertEqual(download_ids, {'2410', '2440'})
        self.assertEqual(source_ids, {row['noticeSource'] for row in displayed} | {
            'notice-commission-9889a', 'notice-commission-10409',
        })

    def test_weighted_column_does_not_replace_raw_base_and_unknown_is_not_zero(self):
        base, rows = polls.yougov_table([
            'Base                          630           566',
            '',
            'Édouard Philippe - Horizons   40%           46%',
            'Marine Le Pen - RN            60%           54%',
            'Non pris en compte dans ce calcul : 399 répondants',
        ], True, {})
        self.assertEqual(base, 630)
        self.assertEqual([row['percentage'] for row in rows], [46, 54])
        self.assertIsNone(polls.result('Nathalie Arthaud', '-', {})['percentage'])
        with self.assertRaises(ValueError):
            polls.yougov_table(['Base       630       566', 'Marine Le Pen - RN     60%'], True, {})
        with self.assertRaises(ValueError):
            polls.check_results([{'id': 'a', 'percentage': 60}, {'id': 'b', 'percentage': 45}], 'second', whole=True)

    def test_legacy_yougov_explicit_raw_and_weighted_bases_are_not_interchanged(self):
        table = ['Base brute       725       725', 'Base pondérée       689       689',
                 'Marine Le Pen - RN         40%       36%', 'Édouard Philippe - Horizons         60%       64%']
        base, points = polls.yougov_table(table, True, {})
        self.assertEqual(base,725)
        self.assertEqual([r['percentage'] for r in points],[36,64])
        for replacement in ('Base pondérée   689   725','Base brute   689   689',''):
            with self.subTest(replacement=replacement), self.assertRaises(ValueError):
                polls.yougov_table([table[0],replacement,*table[2:]],True,{})

    def test_future_and_oversize_dates_are_not_admitted(self):
        self.assertEqual(polls.period('Terrain du 30 octobre au 2 novembre 2026'), (date(2026, 10, 30), date(2026, 11, 2)))
        with self.assertRaises(ValueError):
            polls.period('Terrain du 13 janvier au 16 novembre 2026')
        with self.assertRaises(ValueError):
            polls.layout(b'<html>not a notice</html>')

    def test_history_rotates_without_reopening_already_checked_or_new_documents(self):
        day = date(2026,11,24)
        def make(i):
            return {'number': str(10000 + i), 'downloadId': str(i), 'label': f'{10000+i} Pres IV YouGov 12 septembre', 'listedMonth': '2026-09'}
        rows = [make(i) for i in range(1,7)]
        rows[1].update(label='10002 Opinions sur les retraites')
        old = {**rows[2], 'backfill': {'at': '2026-11-23T22:05:00Z','status':'lecture-requise'}}
        args = ({'5':{}}, day, {'6'}, set(), set())
        select = lambda state: [job[0]['downloadId'] for job in polls.backfill_queue(rows, {'rows':state}, *args)]
        self.assertEqual(select([old]), ['4','1'])
        done = [{**rows[i], 'backfill':{'at':'2026-11-23T23:30:00Z','status':'indisponible'}} for i in (0,3)]
        self.assertEqual(select(done), [])
        self.assertEqual(select([old,done[0]]), ['4'])
        old['backfill'] = {'at':'2026-11-16T07:00:00Z','status':'indisponible'}
        self.assertTrue(any(job[0]['downloadId']=='3' for job in polls.backfill_queue([rows[2]],{'rows':[old]},*args)))
        self.assertEqual(polls.recent_notices(rows,day), [])
        self.assertEqual(polls.notice_metadata(rows[0],day,historical=True)['published'], date(2026,9,12))

    def test_historical_304_needs_matching_persisted_digest_and_partial_documents_never_duplicate_scenarios(self):
        row = {'number':'10004', 'downloadId':'4', 'label':'10004 Pres IV YouGov 12 septembre', 'listedMonth':'2026-09'}
        day = date(2026,11,24)
        item = polls.notice_metadata(row,day,historical=True)
        output = {'polls':[], 'sources':[]}
        state = Mock()
        data = b'%PDF-1.7 archived test fixture'
        digest = polls.hashlib.sha256(data).hexdigest()
        state.get.return_value = {'digest':digest, 'etag':'"archive"'}
        with patch.object(polls.transport,'STATE',state), patch.object(polls,'import_notice',side_effect=AssertionError):
            def read(status, content_type, body, last):
                with patch.object(polls.transport,'fetch_reliably',return_value=(status,content_type,body)) as transfer:
                    result = polls.process_backfill(row,item,True,last,{},day,output)
                    self.assertEqual(transfer.call_args.args[0], polls.ORIGIN + '/medias/fichiers/open/4')
                    return result,transfer.call_args.kwargs['conditional']
            result, condition = read(200,'application/pdf',data,None)
            self.assertEqual(result['status'],'lecture-requise')
            self.assertEqual(result['sha256'],digest)
            self.assertIsNone(condition)
            unchanged, condition = read(304,'',b'',result)
            self.assertEqual(result,unchanged)
            self.assertEqual(condition,state.get.return_value)
            state.get.return_value = {'digest':'a'*64}
            invalid, condition = read(304,'',b'',result)
            self.assertEqual(invalid['status'],'indisponible')
            self.assertIsNone(condition)
            self.assertEqual(read(200,'text/html',b'err',result)[0]['status'],'format')
            self.assertEqual(read(429,'',b'',result)[0]['status'],'indisponible')
            self.assertEqual(output, {'polls':[], 'sources':[]})



class DailyTransferTests(unittest.TestCase):
    def test_invalid_paths_and_payloads_are_rejected_before_writes(self):
        transfer = load('daily_data_files', 'daily-data-files.py')
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            artifact = root / 'artifact'
            artifact.mkdir()
            data = root / 'src/data'
            data.mkdir(parents=True)
            previous = data / 'polls.json'
            previous.write_text('[]')
            (artifact / 'polls.json').write_text('[1]')
            (artifact / 'extra.txt').write_text('outside allowlist')
            with patch.multiple(transfer, DATA=data, ARTIFACT=artifact, ROOT=root):
                with self.assertRaises(ValueError):
                    transfer.apply()
                self.assertEqual(previous.read_text(), '[]')
                (artifact / 'extra.txt').unlink()
                (artifact / 'polls.json').unlink()
                (artifact / 'polls.json').symlink_to(previous)
                with self.assertRaises(ValueError):
                    transfer.apply()
                self.assertEqual(previous.read_text(), '[]')

    def test_transfer_validates_commission_notice_origins_and_both_path_formats(self):
        transfer = load('daily_data_files', 'daily-data-files.py')
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            data, artifact = root / 'data', root / 'artifact'
            data.mkdir()
            artifact.mkdir()
            previous = data / 'sources.json'
            previous.write_text('[]')
            manifest = {'sources.json': {'hash': polls.hashlib.sha256(b'[]').hexdigest(), 'originalCount': 0}}
            (artifact / 'bases.json').write_text(json.dumps(manifest))
            targets = (polls.ORIGIN + '/medias/fichiers/open/2440', polls.ORIGIN + '/notices/medias/fichiers/add/2440')
            def propose(url):
                result = [{'id': 'notice-commission-10411', 'kind': 'institution', 'url': url}]
                (artifact / 'sources.json').write_text(json.dumps(result))
                return result
            with patch.multiple(transfer, DATA=data, ARTIFACT=artifact, ROOT=root), patch.object(transfer.subprocess, 'run') as stage:
                for url in (targets[0] + '?download=1', targets[0] + '#page=1', targets[0] + '/file.pdf',
                            targets[0].replace('commission-des-sondages.fr', 'example.org'), targets[0][:-4] + '0000'):
                    with self.subTest(url=url), self.assertRaises(ValueError):
                        propose(url)
                        transfer.apply()
                self.assertEqual(previous.read_text(), '[]')
                stage.assert_not_called()
                for url in targets:
                    with self.subTest(url=url):
                        result = propose(url)
                        transfer.apply()
                        self.assertEqual(json.loads(previous.read_text()), result)
                        previous.write_text('[]')


if __name__ == '__main__':
    unittest.main()
