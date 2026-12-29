from contextlib import closing
from datetime import datetime, timezone
import gzip
import importlib.util
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import tempfile
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[2]
def module(name):
    spec=importlib.util.spec_from_file_location(name,ROOT/'deploy/goaccess'/f'{name}.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
generator=module('generate');installer=module('install');native=module('native')

class GoAccessTests(unittest.TestCase):
    def test_restrictive_operator_umask_preserves_service_and_apache_traversal(self):
        import os,stat
        with tempfile.TemporaryDirectory() as temp:
            previous=os.umask(0o077)
            try:
                for name,mode in [('code',0o755),('static',0o755),('state',0o750),('logs',0o750),('backup',0o700)]:
                    path=Path(temp)/name;installer.make_directory(path,mode)
                    self.assertEqual(stat.S_IMODE(path.stat().st_mode),mode)
            finally:
                os.umask(previous)

    def row(self,label,hits=2):
        return {'data':label,'hits':{'count':hits},'visitors':{'count':1},'bytes':{'count':120}}

    def raw(self):
        return {'general':{'valid_requests':2,'unique_visitors':1},'visitors':{'data':[self.row('20261118')]},'requests':{'data':[self.row('/mesures/?secret=test#fragment')]},'referring_sites':{'data':[self.row('example.org'),self.row('name:password@example.org/private'),self.row('192.0.2.1')]}}

    def test_allowlist_removes_raw_identifiers_queries_and_credentials(self):
        raw=self.raw();raw['hosts']={'data':[self.row('192.0.2.1')]};raw['referrers']={'data':[self.row('https://example.org/?token=test')]}
        result=generator.qualify(raw)
        self.assertEqual(result['requests'],2)
        self.assertEqual(result['panels']['requests'][0]['label'],'/mesures/')
        encoded=json.dumps(result)
        for value in ['192.0.2.1','password','secret','token','fragment']:
            self.assertNotIn(value,encoded)

    def test_bad_metrics_and_dates_fail_closed(self):
        for value in [-1,float('inf'),float('nan'),True,'2',2**54]:
            with self.assertRaises(ValueError):generator.count(value)
        raw=self.raw();raw['visitors']['data'][0]['data']='20260230'
        with self.assertRaises(ValueError):generator.qualify(raw)

    def test_rebuild_is_idempotent_and_failure_keeps_last_report(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);logs=root/'logs';logs.mkdir();(logs/'access.log').write_text('fixture-only\n');runtime=root/'run';runtime.mkdir();report=root/'report.json'
            with patch.object(generator,'run_aggregate'), \
                    patch.object(generator,'read_aggregate',return_value=generator.qualify(self.raw())):
                a=generator.generate(logs,report,runtime);b=generator.generate(logs,report,runtime)
            self.assertEqual(a['all'],b['all'])
            previous=report.read_bytes()
            with patch.object(generator,'run_aggregate',side_effect=ValueError('failed')):
                with self.assertRaises(ValueError):generator.generate(logs,report,runtime)
            self.assertEqual(report.read_bytes(),previous)

    def test_waiting_is_missing_not_fabricated_zero_and_symlinks_are_refused(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);logs=root/'logs';logs.mkdir();runtime=root/'run';runtime.mkdir()
            result=generator.generate(logs,root/'report.json',runtime)
            self.assertIsNone(result['all']);self.assertEqual(result['status'],'waiting')
            (logs/'access.log').symlink_to(root/'report.json')
            with self.assertRaises(ValueError):generator.generate(logs,root/'report.json',runtime)

    def test_interrupted_publication_does_not_block_the_next_report(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            logs = root / 'logs'
            logs.mkdir()
            report = root / 'report.json'
            report.write_text('last complete report')
            old_pending = report.with_suffix('.tmp')
            old_pending.write_text('interrupted legacy report')
            abandoned = root / '.publish-interrupted'
            abandoned.mkdir(mode=0o700)
            (abandoned / report.name).write_text('interrupted staging')

            with patch.object(generator.os, 'replace', side_effect=OSError('publish failed')):
                with self.assertRaises(OSError):
                    generator.generate(logs, report, root)
            self.assertEqual(report.read_text(), 'last complete report')
            self.assertEqual(list(root.glob('.publish-*')), [abandoned])

            payload = generator.generate(logs, report, root)
            self.assertEqual(json.loads(report.read_text()), payload)
            self.assertEqual(report.stat().st_mode & 0o777, 0o640)
            self.assertEqual(old_pending.read_text(), 'interrupted legacy report')
            self.assertEqual(list(root.glob('.publish-*')), [abandoned])

    def test_log_compression_or_rotation_during_capture_is_refused(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            logs = root / 'logs'
            logs.mkdir()
            live = logs / 'access.log'
            live.write_text('fixture')
            files = generator.access_logs(logs)
            live.rename(logs / 'access.log.1')
            live.write_text('after rotation')
            with tempfile.TemporaryFile(dir=root) as spool, self.assertRaisesRegex(ValueError, 'rotated'):
                generator.spool_logs(logs, files, spool)
            (logs / 'access.log.1.gz').touch()
            with self.assertRaisesRegex(ValueError, 'Unexpected access-log set'):
                generator.access_logs(logs)

    def test_collection_ceiling_counts_expanded_bytes_and_keeps_last_report(self):
        self.assertEqual(generator.MAX_BYTES, 1024**3)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            logs = root / 'logs'
            logs.mkdir()
            journal = logs / 'access.log'
            journal.write_bytes(b'current\n')
            (logs / 'access.log.1.gz').write_bytes(gzip.compress(b'archive\n' * 8))
            files = generator.access_logs(logs)
            with tempfile.TemporaryFile(dir=root) as spool, patch.object(generator, 'MAX_BYTES', 72):
                self.assertEqual(generator.spool_logs(logs, files, spool), 72)
                spool.seek(0)
                self.assertEqual(len(spool.read()), 72)
                journal.write_bytes(b'current\n!')
                report = root / 'report.json'
                report.write_bytes(b'last-valid-report')
                with patch.object(generator, 'run_aggregate') as aggregate:
                    with self.assertRaises(generator.AccessLogLimitExceeded):
                        generator.generate(logs, report, root)
                aggregate.assert_not_called()
                self.assertEqual(report.read_bytes(), b'last-valid-report')

    def test_apache_patch_is_scoped_and_existing_routing_fails_before_change(self):
        original='<IfModule mod_ssl.c>\n<VirtualHost *:443>\nServerName polradar.fr\nDocumentRoot @@SITE@@\n</VirtualHost>\n</IfModule>\n'
        changed=installer.patched_vhost(original)
        self.assertEqual(changed.replace('    Include @@STATS_CONF@@\n',''),original)
        for text in [changed,original.replace('polradar.fr','example.org'),original+original,original.replace('</VirtualHost>','CustomLog /other combined\n</VirtualHost>')]:
            with self.assertRaises(ValueError):installer.patched_vhost(text)
        self.assertIn('Require valid-user',installer.APACHE)
        self.assertIn('AuthUserFile @@AUTH@@',installer.APACHE)
        self.assertNotIn('l0g-stats.htpasswd',installer.APACHE)
        self.assertNotIn('unsafe-inline',installer.CSP);self.assertNotIn('unsafe-eval',installer.CSP)
        self.assertIn('%m %U %H',installer.APACHE)
        self.assertIn('env=!polradar_stats_request',installer.APACHE)
        self.assertIn('AddType text/javascript .mjs',installer.APACHE)
        self.assertIn('AddType text/css .css',installer.APACHE)
        self.assertIn('AddType application/json .json',installer.APACHE)

    def test_manifest_rejects_extra_paths_or_mismatched_script(self):
        import hashlib
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            for name in installer.BUNDLE:(root/name).write_text('fixture')
            manifest={'sourceCommit':'a'*40,'files':{name:hashlib.sha256(b'fixture').hexdigest() for name in installer.BUNDLE}}
            (root/'manifest.json').write_text(json.dumps(manifest));installer.verify_bundle(root)
            (root/'generate.py').write_text('modified')
            with self.assertRaises(ValueError):installer.verify_bundle(root)


class GoAccessHistoryTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        self.logs = root / 'logs'
        self.runtime = root / 'run'
        self.report = root / 'report.json'
        self.logs.mkdir()
        self.runtime.mkdir()
        self.log = self.logs / 'access.log'
        self.log.write_text(
            '192.0.2.1 - - [30/Mar/2026:00:10:00 +0200] '
            '"GET /chemin-prive HTTP/1.1" 200 240 '
            '"https://example.org/referrer-private" "raw-test-user-agent"\n'
        )
        self.now = datetime(2026, 3, 29, 22, 30, tzinfo=timezone.utc)

    def qualified(self, dates):
        rows = [
            {
                'data': day.replace('-', ''),
                'hits': {'count': hits},
                'visitors': {'count': profiles},
                'bytes': {'count': size},
            }
            for day, (hits, profiles, size) in dates.items()
        ]
        if not rows:
            return {
                'requests': 0,
                'dailyProfiles': 0,
                'bytes': 0,
                'panels': {panel: [] for panel in generator.PANELS},
            }
        return generator.qualify({
            'general': {
                'valid_requests': sum(row['hits']['count'] for row in rows),
                'unique_visitors': sum(row['visitors']['count'] for row in rows),
            },
            'visitors': {'data': rows},
        })

    def collect(self, all_dates, filtered_dates):
        reports = self.qualified(all_dates), self.qualified(filtered_dates)
        with patch.object(generator, 'cached_reports', return_value=reports):
            return generator.generate(self.logs, self.report, self.runtime, now=self.now)

    def test_calendar_window_excludes_older_days_and_archives_them_once(self):
        result = self.collect(
            {
                '2025-03-30': (2, 1, 240),
                '2025-03-31': (3, 2, 360),
                '2026-03-30': (4, 3, 480),
            },
            {'2025-03-31': (1, 1, 120), '2026-03-30': (2, 1, 240)},
        )
        history = result['history']
        self.assertEqual(history['startDate'], '2025-03-31')
        self.assertEqual(history['endDate'], '2026-03-30')
        self.assertEqual([row['date'] for row in history['days']], ['2025-03-31', '2026-03-30'])
        self.assertEqual([row['date'] for row in history['archived']], ['2025-03-30'])
        self.assertEqual(
            history['archived'][0]['withoutKnownBots'],
            {'hits': 0, 'profiles': 0, 'bytes': 0},
        )

        self.log.unlink()
        self.now = datetime(2026, 3, 30, 22, 30, tzinfo=timezone.utc)
        result = generator.generate(self.logs, self.report, self.runtime, now=self.now)
        history = result['history']
        self.assertEqual(history['startDate'], '2025-04-01')
        self.assertEqual(history['endDate'], '2026-03-31')
        self.assertEqual([row['date'] for row in history['days']], ['2026-03-30'])
        self.assertEqual([row['date'] for row in history['archived']], ['2025-03-30', '2025-03-31'])
        self.assertEqual(
            generator.generate(self.logs, self.report, self.runtime, now=self.now)['history'],
            history,
        )

    def test_rotation_and_retry_keep_the_most_complete_observation(self):
        day = '2026-03-30'
        first = self.collect({day: (12, 8, 1200)}, {day: (10, 6, 1000)})
        expected = [{
            'date': day,
            'all': {'hits': 12, 'profiles': 8, 'bytes': 1200},
            'withoutKnownBots': {'hits': 10, 'profiles': 6, 'bytes': 1000},
        }]
        self.assertEqual(first['history']['days'], expected)
        self.assertEqual(
            self.collect({day: (12, 8, 1200)}, {day: (10, 6, 1000)})['history']['days'],
            expected,
        )
        self.assertEqual(
            self.collect({day: (5, 4, 500)}, {day: (4, 3, 400)})['history']['days'],
            expected,
        )
        newer = self.collect({day: (14, 9, 1400)}, {day: (11, 7, 1100)})
        self.assertEqual(newer['history']['days'][0]['all'], {'hits': 14, 'profiles': 9, 'bytes': 1400})
        self.assertEqual(newer['history']['days'][0]['withoutKnownBots'], {'hits': 11, 'profiles': 7, 'bytes': 1100})

    def test_invalid_calendar_observations_keep_the_report_and_history(self):
        day = '2026-03-30'
        first = self.collect({day: (5, 4, 500)}, {day: (2, 1, 200)})
        previous = self.report.read_bytes()
        for all_dates, filtered_dates in [
            ({'2026-03-31': (5, 4, 500)}, {}),
            ({day: (5, 4, 500)}, {'2026-03-29': (2, 1, 200)}),
            (
                {'2026-03-29': (5, 4, 500), day: (2, 1, 200)},
                {day: (3, 1, 200)},
            ),
        ]:
            with self.subTest(all_dates=all_dates, filtered_dates=filtered_dates):
                with self.assertRaises(ValueError):
                    self.collect(all_dates, filtered_dates)
                self.assertEqual(self.report.read_bytes(), previous)
        self.log.unlink()
        restored = generator.generate(self.logs, self.report, self.runtime, now=self.now)
        self.assertEqual(restored['history'], first['history'])

    def test_daily_storage_omits_raw_log_and_detailed_panel_identifiers(self):
        view = self.qualified({'2026-03-30': (2, 1, 240)})
        view['panels']['requests'] = [
            {'label': '/chemin-prive', 'hits': 2, 'profiles': 1, 'bytes': 240},
        ]
        with patch.object(generator, 'cached_reports', return_value=(view, view)):
            report = generator.generate(self.logs, self.report, self.runtime, now=self.now)
        private_dir = self.report.parent / 'history'
        self.assertTrue((private_dir / 'daily.sqlite3').is_file())
        self.assertEqual(private_dir.stat().st_mode & 0o777, 0o700)
        stored = [path.read_bytes() for path in private_dir.iterdir() if path.is_file()]
        stored.append(json.dumps(report['history']).encode())
        for blob in stored:
            for raw in [b'192.0.2.1', b'/chemin-prive', b'referrer-private', b'raw-test-user-agent']:
                self.assertNotIn(raw, blob)


class GoAccessUpdateTests(unittest.TestCase):
    def test_daily_summary_mismatch_duplicates_and_missing_totals_fail_closed(self):
        raw=GoAccessTests().raw()
        for mutate in [lambda d:d['general'].update(unique_visitors=2),lambda d:d['general'].update(valid_requests=3),lambda d:d['visitors']['data'].append(d['visitors']['data'][0]),lambda d:d['general'].pop('unique_visitors')]:
            item=json.loads(json.dumps(raw));mutate(item)
            with self.assertRaises((ValueError,KeyError)):generator.qualify(item)

    def test_datetime_command_keeps_apache_offset_for_paris(self):
        from types import SimpleNamespace
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);spool=root/'input';spool.write_text('fixture');out=root/'raw.json';out.write_text(json.dumps(GoAccessTests().raw()))
            with spool.open('rb') as spool_input, patch.object(generator.subprocess,'run',return_value=SimpleNamespace(returncode=0)) as run:
                generator.run_aggregate(spool_input,out,False)
            command=run.call_args.args[0]
            self.assertIn('--datetime-format=%d/%b/%Y:%H:%M:%S %z',command)
            self.assertIn('--log-format=%h %^[%x] "%r" %s %b "%R" "%u"',command)
            self.assertFalse(any(c.startswith('--date-format=') or c.startswith('--time-format=') for c in command))
            self.assertIn('--anonymize-ip',command)

    def test_paris_timestamp_keeps_the_request_bytes_and_explicit_offset(self):
        body = b' "GET /test/ HTTP/1.1" 200 15 "-" "Fixture"\n'
        prefix = b'192.0.2.1 - - ['
        for stamp, local in [
            (b'24/Oct/2026:23:15:00 +0000', b'20261025:01:15:00'),
            (b'25/Oct/2026:02:30:00 +0200', b'20261025:02:30:00'),
            (b'25/Oct/2026:02:30:00 +0100', b'20261025:02:30:00'),
            (b'18/Dec/2026:20:49:00 -0330', b'20261219:01:19:00'),
        ]:
            with self.subTest(stamp=stamp):
                self.assertEqual(generator.paris_line(prefix + stamp + b']' + body),
                                 (prefix + local + b']' + body, local[:8]))
        for stamp in (b'31/Feb/2026:23:00:00 +0000', b'18/Dec/2026:20:49:00 +0260'):
            with self.subTest(stamp=stamp), self.assertRaises(generator.UnsupportedLogTimestamp):
                generator.paris_line(prefix + stamp + b']' + body)

    def test_nonstandard_input_replays_the_entire_original_snapshot(self):
        valid = b'192.0.2.1 - - [18/Nov/2026:01:00:00 +0100] "GET / HTTP/1.1" 200 15 "-" "Fixture"\n'
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            logs = root / 'logs'
            logs.mkdir()
            (logs / 'access.log').write_bytes(valid)
            archive = b'archive without canonical Apache timestamp'
            (logs / 'access.log.1.gz').write_bytes(gzip.compress(archive))
            inputs = []

            def qualified_original(spool, output, without_bots, *, deadline, paris_dates=False):
                self.assertFalse(paris_dates)
                self.assertEqual(os.fstat(spool.fileno()).st_nlink, 0)
                inputs.append(spool)
                spool.seek(0)
                self.assertEqual(spool.read(), valid + archive)
                output.write_text(json.dumps(GoAccessTests().raw()))

            read_aggregate = generator.read_aggregate

            def read_after_closing_spool(output, without_bots):
                self.assertEqual(len(inputs), 2)
                self.assertTrue(all(spool.closed for spool in inputs))
                return read_aggregate(output, without_bots)

            with patch.object(generator, 'run_aggregate', side_effect=qualified_original), \
                    patch.object(generator, 'read_aggregate', side_effect=read_after_closing_spool):
                report = generator.generate(logs, root / 'report.json', root, now=datetime(2026, 11, 18, 12, tzinfo=timezone.utc))
            self.assertEqual(report['all']['requests'], 2)

    def test_normalization_ceiling_counts_original_bytes(self):
        line = b'192.0.2.1 - - [18/Nov/2026:01:00:00 +0100] "GET / HTTP/1.1" 200 15 "-" "Fixture"\n'
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / 'access.log.1.gz'
            path.write_bytes(gzip.compress(line))
            with self.assertRaises(generator.AccessLogLimitExceeded):
                generator.index_log(path, path.lstat(), len(line) - 1, float('inf'))

    def test_batch_materialization_uses_the_indexed_prefix_during_live_appends(self):
        line = b'192.0.2.1 - - [18/Nov/2026:01:00:00 +0100] "GET / HTTP/1.1" 200 15 "-" "Fixture"\n'
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            path = root / 'access.log'
            path.write_bytes(line)
            indexed = path.lstat()
            _, days = generator.index_log(path, indexed, generator.MAX_BYTES, float('inf'))
            with path.open('ab') as active:
                active.write(line)
            with tempfile.TemporaryFile(dir=root) as spool:
                generator.spool_day('20261118', [(path, indexed, days['20261118'])], spool, float('inf'))
                spool.seek(0)
                self.assertEqual(spool.read(), generator.paris_line(line)[0])

    def test_passes_share_the_existing_budget_and_keep_history_on_timeout(self):
        from types import SimpleNamespace

        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            logs = root / 'logs'
            logs.mkdir()
            (logs / 'access.log').write_text('fixture\n')
            report = root / 'report.json'
            now = datetime(2026, 11, 18, 12, tzinfo=timezone.utc)
            with patch.object(generator, 'run_aggregate'), \
                    patch.object(generator, 'read_aggregate', return_value=generator.qualify(GoAccessTests().raw())):
                generator.generate(logs, report, root, now=now)
            original = report.read_bytes()
            history = next((root / 'history').glob('*.sqlite3')).read_bytes()

            def first_succeeds(command, **kwargs):
                if '--ignore-crawlers' in command:
                    raise subprocess.TimeoutExpired('goaccess', kwargs['timeout'])
                output = next(c.split('=', 1)[1] for c in command if c.startswith('--output='))
                Path(output).write_text(json.dumps(GoAccessTests().raw()))
                return SimpleNamespace(returncode=0)

            with patch.object(generator.time, 'monotonic', side_effect=[1000, 1001, 1003, 1150]), \
                    patch.object(generator.subprocess, 'run', side_effect=first_succeeds) as run:
                with self.assertRaises(subprocess.TimeoutExpired):
                    generator.generate(logs, report, root, now=now)
                self.assertEqual([call.kwargs['timeout'] for call in run.call_args_list], [277, 130])
            self.assertEqual(report.read_bytes(), original)
            self.assertEqual(next((root / 'history').glob('*.sqlite3')).read_bytes(), history)

    def test_duplicate_panel_rows_survive_refresh_without_replaying_other_days(self):
        fixture = GoAccessTests()
        line = b'192.0.2.1 - - [18/Nov/2026:12:00:00 +0100] "GET / HTTP/1.1" 200 15 "-" "Fixture"\n'
        now = datetime(2026, 11, 18, 15, tzinfo=timezone.utc)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            logs = root / 'logs'
            logs.mkdir()
            live = logs / 'access.log'
            old = line.replace(b'18/Nov', b'17/Nov')
            (logs / 'access.log.1.gz').write_bytes(gzip.compress(old))
            live.write_bytes(line)
            report = root / 'report.json'
            engine = root / 'engine'
            engine.write_bytes(b'engine')
            invalid_filtered = False

            def aggregate(spool, output, filtered, *, daily, paris_dates, deadline):
                self.assertTrue(daily and paris_dates)
                spool.seek(0)
                records = spool.readlines()
                day = records[0].split(b'[')[1][:8].decode()
                hits = len(records)
                if filtered and hits > 1:
                    hits -= 1
                visitor = fixture.row(day, hits)
                visitor['bytes']['count'] = hits * 15
                paths = [fixture.row('/same', 1) for _ in range(hits)]
                for path in paths:
                    path['bytes']['count'] = 15
                if filtered and invalid_filtered:
                    paths[-1]['hits']['count'] = -1
                raw = {'general': {'valid_requests': hits, 'unique_visitors': 1},
                       'visitors': {'metadata': {'data': {'total': {'value': 1}}}, 'data': [visitor]},
                       'requests': {'metadata': {'data': {'total': {'value': hits}}}, 'data': paths}}
                output.write_text(json.dumps(raw))

            def collect():
                return generator.generate(logs, report, root, now=now)

            def metrics():
                cache = root / 'history' / 'goaccess-rollup-v1.sqlite3'
                with closing(sqlite3.connect(cache)) as db:
                    return db.execute('SELECT * FROM metric ORDER BY day, scope, panel, identity').fetchall()

            with patch.object(generator, 'GOACCESS', engine), \
                    patch.object(generator, 'run_aggregate', side_effect=aggregate) as run, \
                    patch.object(generator, 'full_reports', side_effect=AssertionError('unexpected full replay')):
                previous = collect()
                self.assertEqual(len(previous['all']['panels']['requests']), 1)
                original = metrics()
                live.write_bytes(line * 3)
                invalid_filtered = True
                with self.assertRaisesRegex(ValueError, 'Invalid GoAccess metric'):
                    collect()
                self.assertEqual(json.loads(report.read_text()), previous)
                self.assertEqual(metrics(), original)

                invalid_filtered = False
                run.reset_mock()
                result = collect()
                self.assertEqual([call.args[2] for call in run.call_args_list], [False, True])
                self.assertEqual(result['history']['days'][0], previous['history']['days'][0])
                for scope, hits in [('all', 3), ('withoutKnownBots', 2)]:
                    view = result[scope]
                    self.assertEqual(view['requests'], 1 + hits)
                    self.assertEqual(view['dailyProfiles'], 2)
                    self.assertEqual(view['bytes'], (1 + hits) * 15)
                    self.assertEqual(result['history']['days'][1][scope],
                                     {'hits': hits, 'profiles': 1, 'bytes': hits * 15})
                    self.assertEqual(view['panels']['requests'],
                                     [{'label': '/same', 'hits': 1, 'profiles': 1, 'bytes': 15}] * (1 + hits))
                self.assertEqual(json.loads(report.read_text()), result)
                refreshed = metrics()
                run.reset_mock()
                self.assertEqual(collect(), result)
                self.assertEqual(metrics(), refreshed)
                run.assert_not_called()

    def test_duplicate_keys_are_local_to_their_panel_and_day(self):
        fixture = GoAccessTests()
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp) / 'daily.json'
            raw = {'general': {'valid_requests': 0, 'unique_visitors': 0}}
            first = dict(fixture.row('/test/?private=value', 3), method='GET', protocol='HTTP/1.1')
            second = dict(first, hits={'count': 2})
            other = dict(first, method='HEAD')
            raw['requests'] = {'metadata': {'data': {'total': {'value': 3}}}, 'data': [first, second, other]}
            raw['static_requests'] = {'metadata': {'data': {'total': {'value': 1}}}, 'data': [first]}
            output.write_text(json.dumps(raw))
            rows = list(generator.batch_records(output, '20261118', 0))
            following = list(generator.batch_records(output, '20261119', 0))
            self.assertEqual([r[5] for r in rows], [3, 2, 3, 3])
            self.assertEqual(len({r[3] for r in rows}), 4)
            self.assertTrue({r[3] for r in rows[:2]}.isdisjoint(r[3] for r in following))
            self.assertEqual(rows[2][3], following[2][3])
            self.assertEqual(rows[3][3], following[3][3])
            self.assertTrue(all(r[4] == '/test/' and b'private' not in r[3] for r in rows))

    def test_partial_warmup_keeps_the_report_and_resumes_at_the_next_day(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            logs = root / 'logs'
            logs.mkdir()
            engine = root / 'engine'
            engine.write_bytes(b'engine')
            report = root / 'report.json'
            report.write_bytes(b'previous report')
            (logs / 'access.log').write_bytes(b''.join(
                f'192.0.2.1 - - [{day}/Nov/2026:12:00:00 +0100] "GET / HTTP/1.1" 200 15 "-" "Fixture"\n'.encode()
                for day in (18, 19)
            ))
            now = datetime(2026, 11, 19, 16, tzinfo=timezone.utc)
            attempts = []
            available = False

            def batch(spool, output, filtered, **kwargs):
                spool.seek(0)
                day = spool.read().split(b'[')[1][:8].decode()
                attempts.append((day, filtered))
                if day == '20261119' and not available:
                    raise subprocess.TimeoutExpired('goaccess', 1)
                raw = {'general': {'valid_requests': 1, 'unique_visitors': 1}, 'visitors': {
                    'metadata': {'data': {'total': {'value': 1}}}, 'data': [GoAccessTests().row(day, 1)],
                }}
                output.write_text(json.dumps(raw))

            with patch.object(generator, 'GOACCESS', engine), patch.object(generator, 'run_aggregate', side_effect=batch):
                self.assertIsNone(generator.generate(logs, report, root, now=now))
                self.assertEqual(report.read_bytes(), b'previous report')
                marker = root / 'history' / 'warmup.json'
                self.assertEqual(json.loads(marker.read_text()), {'completedDays': 1, 'totalDays': 2})
                self.assertFalse((root / 'history' / 'daily.sqlite3').exists())
                self.assertEqual(attempts, [('20261118', False), ('20261118', True), ('20261119', False)])
                attempts.clear()
                available = True
                payload = generator.generate(logs, report, root, now=now)
                self.assertEqual(attempts, [('20261119', False), ('20261119', True)])
                self.assertEqual(payload['all']['requests'], 2)
                self.assertFalse(marker.exists())

    @unittest.skipUnless(shutil.which('goaccess'), 'GoAccess 1.12 is required for native parity')
    def test_native_goaccess_qualified_panels_and_history_match_the_original(self):
        executable = shutil.which('goaccess')
        version = subprocess.check_output([executable, '--version'], text=True, timeout=5)
        if 'GoAccess - 1.12.' not in version:
            self.skipTest('GoAccess 1.12 is required for native parity')

        def line(ip, stamp, request, status, size, referrer, agent):
            return f'{ip} - - [{stamp}] "{request}" {status} {size} "{referrer}" "{agent}"\n'.encode()

        firefox = 'Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0'
        bot = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
        referrer = 'https://www.example.org/page?fixture=1'
        old = [
            line('192.0.2.1', '24/Oct/2026:23:10:00 +0000', 'GET /question/?fixture=2 HTTP/1.1', 200, 187, referrer, firefox),
            line('192.0.2.1', '25/Oct/2026:02:15:00 +0200', 'GET /question/ HTTP/1.1', 200, 92, referrer, firefox),
            line('192.0.2.1', '25/Oct/2026:02:15:00 +0100', 'GET /question/ HTTP/1.1', 304, 0, '-', firefox),
            line('192.0.2.2', '25/Oct/2026:02:30:00 +0200', 'GET /assets/site.css HTTP/2.0', 200, 300, '-', bot),
        ]
        live = [
            line('2001:db8::1', '25/Oct/2026:11:30:00 +0530', 'HEAD /problem/ HTTP/1.1', 404, 5, '-', 'curl/8.14.1'),
            line('192.0.2.1', '25/Oct/2026:11:30:00 +0530', 'HEAD /question/ HTTP/1.1', 200, 5, referrer, firefox),
            line('192.0.2.1', '25/Oct/2026:11:30:00 +0530', 'GET /question/ HTTP/2.0', 200, 5, referrer, firefox),
            line('192.0.2.3', '26/Oct/2026:01:45:00 +0100', 'GET /other/ HTTP/1.1', 200, 20, referrer, bot),
        ]
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            logs = root / 'logs'
            logs.mkdir()
            (logs / 'access.log').write_bytes(b''.join(live))
            (logs / 'access.log.1.gz').write_bytes(gzip.compress(b''.join(old)))
            source_log = root / 'original.log'
            source_log.write_bytes(b''.join(live + old))
            now = datetime(2026, 10, 26, 12, tzinfo=timezone.utc)
            baseline = {}
            for name, args in [('all', []), ('withoutKnownBots', ['--ignore-crawlers'])]:
                result = root / f'{name}.json'
                command = [
                    executable, '-', '--no-global-config',
                    '--log-format=%h %^[%x] "%r" %s %b "%R" "%u"',
                    '--datetime-format=%d/%b/%Y:%H:%M:%S %z', '--no-query-string',
                    '--anonymize-ip', '--max-items=10000', '--tz=Europe/Paris',
                    *['--ignore-panel=' + panel for panel in ('HOSTS', 'REFERRERS', 'REMOTE_USER', 'GEO_LOCATION', 'ASN')],
                    *args, f'--output={result}',
                ]
                with source_log.open('rb') as spool:
                    subprocess.run(command, stdin=spool, check=True, timeout=15, capture_output=True)
                baseline[name] = generator.qualify(json.loads(result.read_text()))
            report = root / 'report.json'
            with patch.object(generator, 'GOACCESS', executable), \
                    patch.object(generator, 'run_aggregate', wraps=generator.run_aggregate) as aggregate, \
                    patch.object(generator, 'index_log', wraps=generator.index_log) as index:
                payload = generator.generate(logs, report, root, now=now)
                self.assertEqual(aggregate.call_count, 4)
                aggregate.reset_mock()
                index.reset_mock()
                self.assertEqual(generator.generate(logs, report, root, now=now), payload)
                aggregate.assert_not_called()
                index.assert_not_called()
                # The same bytes in another rotation slot still cover the same dates.
                (logs / 'access.log.1.gz').rename(logs / 'access.log.2.gz')
                self.assertEqual(generator.generate(logs, report, root, now=now), payload)
                aggregate.assert_not_called()
                index.reset_mock()
                with (logs / 'access.log').open('ab') as stream:
                    stream.write(live[-1])
                extended = generator.generate(logs, report, root, now=now)
                self.assertEqual(aggregate.call_count, 2)
                self.assertEqual([call.args[0].name for call in index.call_args_list], ['access.log'])
                self.assertEqual(extended['all']['requests'], payload['all']['requests'] + 1)
                self.assertEqual(extended['all']['dailyProfiles'], payload['all']['dailyProfiles'])
                self.assertEqual(extended['withoutKnownBots'], payload['withoutKnownBots'])
            for key, expected in baseline.items():
                self.assertEqual({k: v for k, v in payload[key].items() if k != 'panels'},
                                 {k: v for k, v in expected.items() if k != 'panels'})
                for panel in generator.PANELS:
                    with self.subTest(scope=key, panel=panel):
                        self.assertCountEqual(payload[key]['panels'][panel], expected['panels'][panel])
            observed = generator.daily_observations(baseline['all'], baseline['withoutKnownBots'], '2026-10-26')
            self.assertEqual(payload['history']['days'], [json.loads(day[2]) for day in observed])
            self.assertEqual(payload['history']['days'][-1]['withoutKnownBots']['hits'], 0)
            cache = (root / 'history' / 'goaccess-rollup-v1.sqlite3').read_bytes()
            for private_value in [b'192.0.2.1', b'2001:db8::1', firefox.encode(), b'?fixture=', b'/page?']:
                self.assertNotIn(private_value, cache)

    def test_empty_filtered_panel_requires_a_real_zero_summary(self):
        with tempfile.TemporaryDirectory() as temp:
            out = Path(temp) / 'raw.json'
            for requests,profiles in [(1,0),(0,1)]:
                out.write_text(json.dumps({'general':{'valid_requests':requests,'unique_visitors':profiles}}))
                with self.assertRaises(ValueError):
                    generator.read_aggregate(out, True)
            out.write_text(json.dumps({'general':{'valid_requests':0,'unique_visitors':0}}))
            self.assertEqual(generator.read_aggregate(out, True)['dailyProfiles'],0)

    def test_file_guards_reject_links_and_group_writable_paths(self):
        import os
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);file=root/'safe';file.write_text('fixture');file.chmod(0o640)
            installer.checked_file(file,os.getuid());installer.checked_directory(root,os.getuid())
            link=root/'link';link.symlink_to(file)
            with self.assertRaises(ValueError):installer.checked_file(link,os.getuid())
            file.chmod(0o660)
            with self.assertRaises(ValueError):installer.checked_file(file,os.getuid())
            root.chmod(0o770)
            with self.assertRaises(ValueError):installer.checked_directory(root,os.getuid())

    def update_fixture(self,root):
        import hashlib,os
        from types import SimpleNamespace
        bundle=root/'bundle';bundle.mkdir();share=root/'share';share.mkdir();lib=root/'lib';lib.mkdir();state=root/'state';state.mkdir(mode=0o750);units=root/'units';units.mkdir();backups=root/'backups';backups.mkdir()
        for name in installer.BUNDLE:(bundle/name).write_text('new-'+name)
        targets={name:share/name for name in ['index.html','viewer.mjs','viewer.css']};targets['generate.py']=lib/'generate.py'
        for name,path in targets.items():path.write_text('old-'+name)
        for name in ['polradar-stats.service','polradar-stats.timer']:(units/name).write_bytes((bundle/name).read_bytes())
        vhost=root/'vhost';include=root/'include';auth=root/'auth'
        for path in [vhost,include,auth]:path.write_text('unchanged')
        include.write_text(installer.APACHE)
        auth.chmod(0o640)
        report=state/'report.json';report.write_text(json.dumps({'schemaVersion':1,'status':'ready','marker':'old-report'}));report.chmod(0o640)
        manifest={'sourceCommit':'b'*40,'files':{name:hashlib.sha256((bundle/name).read_bytes()).hexdigest() for name in installer.BUNDLE}}
        (bundle/'manifest.json').write_text(json.dumps(manifest))
        patches=[patch.object(installer,k,v) for k,v in dict(SHARE=share,LIB=lib,STATE=state,UNITS=units,BACKUPS=backups,VHOST=vhost,INCLUDE=include,AUTH=auth).items()]
        patches += [patch.object(installer.os,'geteuid',return_value=0),patch.object(installer.pwd,'getpwnam',return_value=SimpleNamespace(pw_uid=os.getuid())),patch.object(installer,'checked_file'),patch.object(installer,'checked_directory'),patch.object(installer.os,'chown')]
        return bundle,targets,report,patches

    def test_update_is_scoped_and_failure_rolls_back_files_and_report(self):
        from contextlib import ExitStack
        from itertools import product
        for fail_new,timer in product([False,True,'interrupt','stale'],['active','inactive']):
            with self.subTest(fail_new=fail_new,timer=timer),tempfile.TemporaryDirectory() as temp,ExitStack() as stack:
                root=Path(temp);bundle,targets,report,patches=self.update_fixture(root)
                for p in patches:stack.enter_context(p)
                commands = []

                def run(args, **kwargs):
                    commands.append(args)
                    if args==['/usr/bin/goaccess','--version']:return 'GoAccess - 1.12.'
                    if args[1:3] == ['show', 'polradar-stats.timer']:
                        return timer + '\n'
                    if args[1:3] == ['show', 'polradar-stats.service']:
                        return 'ActiveState=failed\nMainPID=0\nJob=\n'
                    if args==['/bin/systemctl','start','polradar-stats.service']:
                        self.assertEqual(targets['generate.py'].read_text(), 'new-generate.py')
                        if fail_new == 'stale':
                            return ''
                        fresh = report.with_suffix('.new')
                        fresh.write_text(json.dumps({'schemaVersion': 1, 'status': 'ready', 'marker': 'new-report'}))
                        fresh.chmod(0o640)
                        fresh.replace(report)
                        if fail_new:
                            pending = report.parent / 'report.tmp'
                            pending.write_text('incomplete')
                            pending.chmod(0o640)
                        if fail_new == 'interrupt':
                            raise KeyboardInterrupt()
                        if fail_new:
                            raise ValueError('generation failed')
                    return ''
                stack.enter_context(patch.object(installer,'run',side_effect=run))
                if fail_new:
                    with self.assertRaises(ValueError):installer.update(bundle)
                else:installer.update(bundle)
                self.assertEqual(commands.count(['/bin/systemctl', 'start', 'polradar-stats.service']), 1)
                for name,path in targets.items():self.assertEqual(path.read_text(),('old-' if fail_new else 'new-')+name)
                for name in ('native.py', 'native-templates.json', 'GOACCESS-LICENSE.txt'):
                    added = root / 'lib' / name
                    if fail_new:
                        self.assertFalse(added.exists())
                    else:
                        self.assertEqual(added.read_text(), 'new-'+name)
                self.assertEqual(json.loads(report.read_text())['marker'],'old-report' if fail_new else 'new-report')
                self.assertFalse((report.parent/'report.tmp').exists())
                for name in ['vhost','auth']:self.assertEqual((root/name).read_text(),'unchanged')
                self.assertEqual((root/'include').read_text(),installer.APACHE)
                self.assertEqual(['/bin/systemctl','start','polradar-stats.timer'] in commands,timer=='active')
                self.assertFalse(any('daemon-reload' in a or 'enable' in a or 'reload' in a for a in commands))

    def test_native_alias_preserves_stats_policy_and_restores_apache_after_reload_failure(self):
        from contextlib import ExitStack
        fragment = installer.NATIVE_ALIAS + '\n' + installer.NATIVE_TYPES + '\n'
        previous = installer.APACHE.replace(fragment, '')
        for fail_reload in (False, True):
            with self.subTest(fail_reload=fail_reload), tempfile.TemporaryDirectory() as temp, ExitStack() as stack:
                root = Path(temp)
                bundle, targets, report, patches = self.update_fixture(root)
                include = root / 'include'
                include.write_text(previous)
                for patcher in patches:
                    stack.enter_context(patcher)
                calls = []
                def run(args, **kwargs):
                    calls.append(args)
                    if args == ['/usr/bin/goaccess', '--version']:
                        return 'GoAccess - 1.12.'
                    if args[1:3] == ['show', 'polradar-stats.timer']:
                        return 'active\n'
                    if args[1:3] == ['show', 'polradar-stats.service']:
                        return 'ActiveState=inactive\nMainPID=0\nJob=\n'
                    if args == ['/bin/systemctl', 'start', 'polradar-stats.service']:
                        fresh = report.with_suffix('.new')
                        fresh.write_text(json.dumps({'schemaVersion': 1, 'status': 'ready', 'marker': 'new'}))
                        fresh.chmod(0o640)
                        fresh.replace(report)
                    if args == ['/bin/systemctl', 'reload', 'apache2'] and fail_reload and calls.count(args) == 1:
                        raise ValueError('Fixture Apache reload failed')
                    return ''
                stack.enter_context(patch.object(installer, 'run', side_effect=run))
                if fail_reload:
                    with self.assertRaises(ValueError):
                        installer.update(bundle)
                else:
                    installer.update(bundle)
                self.assertEqual(include.read_text(), previous if fail_reload else installer.APACHE)
                self.assertEqual(json.loads(report.read_text())['marker'], 'old-report' if fail_reload else 'new')
                self.assertEqual(calls.count(['/bin/systemctl', 'reload', 'apache2']), 2 if fail_reload else 1)
        self.assertIn(installer.PRIVATE_LOCATION, previous)
        self.assertEqual(installer.native_config(previous), installer.APACHE)
        old_case = installer.APACHE.replace(installer.NATIVE_ALIAS, installer.LEGACY_NATIVE_ALIAS)
        self.assertEqual(installer.native_config(old_case), installer.APACHE)
        self.assertIn('^/stats/GoAccess[.]html$', installer.NATIVE_ALIAS)
        google = 'AliasMatch "^/stats/google[.]html$" /example/google.html'
        with_google = previous.replace(installer.REPORT_ALIAS, google + '\n' + installer.REPORT_ALIAS)
        self.assertIn(google, installer.native_config(with_google))
        with self.assertRaises(ValueError):
            installer.native_config(previous.replace('Require valid-user', 'Require all granted'))

    @unittest.skipUnless(shutil.which('goaccess'), 'GoAccess 1.12 is required for native HTML')
    def test_real_native_report_is_precompiled_qualified_and_separates_assets(self):
        binary = shutil.which('goaccess')
        if 'GoAccess - 1.12.' not in generator.subprocess.check_output([binary, '--version'], text=True):
            self.skipTest('GoAccess 1.12 is required for native HTML')
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            logs = root / 'logs'
            logs.mkdir()
            line = (b'192.0.2.230 - private-user [18/Dec/2026:15:12:07 +0000] '
                    b'"GET /<unsafe>?secret=private-query HTTP/1.1" 200 901 '
                    b'"https://example.net/private-referer?secret=ref-marker" "private-agent"\n')
            (logs / 'access.log').write_bytes(line)
            report = root / 'report.json'
            deadline = generator.time.monotonic() + 20
            with patch.object(generator, 'GOACCESS', binary):
                native.publish_native(report, logs, generator.access_logs, generator.spool_logs,
                                      generator.run_aggregate, generator.PANELS, generator.qualified_label, deadline)
            page = root / 'native' / 'goaccess.html'
            document = native.NativeDocument()
            document.feed(page.read_text())
            self.assertEqual(document.scripts, [{'src': 'goaccess.js'}])
            self.assertEqual(len(document.templates), 13)
            script = (page.parent / 'goaccess.js').read_text()
            self.assertIn("new Hogan.Template(polradarTemplates['tpl-chart-tooltip'])", script)
            self.assertIn('"total_requests":1', script)
            data, _ = json.JSONDecoder().raw_decode(script.split(native.DATA_MARKER, 1)[1])
            data_string = json.dumps(data)
            self.assertIn('/&lt;unsafe&gt;', data_string)
            self.assertIn('example.net', data_string)
            for raw in ('192.0.2.230', 'private-user', 'private-query', 'private-agent', 'private-referer', 'ref-marker'):
                self.assertNotIn(raw, data_string)
            self.assertTrue((page.parent / 'goaccess.woff').read_bytes().startswith(b'wOFF'))

    def test_update_waits_for_queued_and_running_jobs_and_backs_up_last_report(self):
        from contextlib import ExitStack

        with tempfile.TemporaryDirectory() as temporary, ExitStack() as stack:
            root = Path(temporary)
            bundle, targets, report, patches = self.update_fixture(root)
            for fixture_patch in patches:
                stack.enter_context(fixture_patch)
            commands = []
            states = iter([
                'ActiveState=inactive\nMainPID=0\nJob=42\n',
                'ActiveState=activating\nMainPID=1234\nJob=42\n',
                'ActiveState=failed\nMainPID=0\nJob=\n',
            ])
            latest = {'schemaVersion': 1, 'status': 'ready', 'marker': 'finished-in-flight'}
            pending = report.with_suffix('.tmp')

            def run(args, **kwargs):
                commands.append(args)
                if args == ['/usr/bin/goaccess', '--version']:
                    return 'GoAccess - 1.12.'
                if args[1:3] == ['show', 'polradar-stats.timer']:
                    return 'active\n'
                if args[1:3] == ['show', 'polradar-stats.service']:
                    self.assertIn(['/bin/systemctl', 'stop', 'polradar-stats.timer'], commands)
                    self.assertEqual(targets['generate.py'].read_text(), 'old-generate.py')
                    self.assertLessEqual(kwargs['timeout'], 5)
                    status = next(states)
                    if status.startswith('ActiveState=failed'):
                        report.write_text(json.dumps(latest))
                        pending.write_text('incomplete before update')
                        pending.chmod(0o640)
                    return status
                if args[1:3] == ['start', 'polradar-stats.service']:
                    self.assertFalse(pending.exists())
                    self.assertEqual(targets['generate.py'].read_text(), 'new-generate.py')
                    pending.write_text(json.dumps({'schemaVersion': 1, 'status': 'ready'}))
                    pending.chmod(0o640)
                    pending.replace(report)
                return ''

            stack.enter_context(patch.object(installer, 'run', side_effect=run))
            sleep = stack.enter_context(patch.object(installer.time, 'sleep'))
            installer.update(bundle)
            self.assertEqual(sleep.call_count, 2)
            backup = next((root / 'backups').iterdir())
            self.assertEqual(json.loads((backup / 'report.json').read_text()), latest)
            self.assertEqual((backup / 'previous-report.tmp').read_text(), 'incomplete before update')
            self.assertEqual(commands[-1], ['/bin/systemctl', 'start', 'polradar-stats.timer'])

    def test_update_accepts_fresh_cache_progress_with_active_timer(self):
        from contextlib import ExitStack
        from io import StringIO

        for fresh, timer in ((True, 'active'), (False, 'active'), (True, 'inactive')):
            with self.subTest(fresh=fresh, timer=timer), tempfile.TemporaryDirectory() as temp, ExitStack() as stack:
                bundle, targets, report, patches = self.update_fixture(Path(temp))
                for fixture_patch in patches:
                    stack.enter_context(fixture_patch)
                marker = report.parent / 'history' / 'warmup.json'
                marker.parent.mkdir(mode=0o700)
                marker.write_text('{"completedDays":1,"totalDays":2}')
                marker.chmod(0o640)
                old_report = report.read_bytes()

                def run(args, **kwargs):
                    if args == ['/usr/bin/goaccess', '--version']:
                        return 'GoAccess - 1.12.'
                    if args[1:3] == ['show', 'polradar-stats.timer']:
                        return timer + '\n'
                    if args[1:3] == ['show', 'polradar-stats.service']:
                        return 'ActiveState=inactive\nMainPID=0\nJob=\n'
                    if args[1:3] == ['start', 'polradar-stats.service'] and fresh:
                        progress = marker.with_suffix('.next')
                        progress.write_bytes(marker.read_bytes())
                        progress.chmod(0o640)
                        progress.replace(marker)
                    return ''

                stack.enter_context(patch.object(installer, 'run', side_effect=run))
                out = stack.enter_context(patch('sys.stdout', new_callable=StringIO))
                if fresh and timer == 'active':
                    installer.update(bundle)
                    result = json.loads(out.getvalue())
                    self.assertFalse(result['reportReady'])
                    self.assertEqual(result['warmup'], {'completedDays': 1, 'totalDays': 2})
                    self.assertEqual(targets['generate.py'].read_text(), 'new-generate.py')
                else:
                    with self.assertRaises(ValueError):
                        installer.update(bundle)
                    self.assertEqual(targets['generate.py'].read_text(), 'old-generate.py')
                self.assertEqual(report.read_bytes(), old_report)

    def test_update_aborts_without_changes_if_writer_does_not_settle_or_report_is_invalid(self):
        from contextlib import ExitStack

        for writer_busy in (False, True):
            with self.subTest(writer_busy=writer_busy), tempfile.TemporaryDirectory() as temporary, ExitStack() as stack:
                bundle, targets, report, patches = self.update_fixture(Path(temporary))
                for fixture_patch in patches:
                    stack.enter_context(fixture_patch)
                if not writer_busy:
                    report.write_text(json.dumps({'schemaVersion': True, 'status': 'ready'}))
                previous = report.read_bytes()
                commands = []

                def run(args, **kwargs):
                    commands.append(args)
                    if args == ['/usr/bin/goaccess', '--version']:
                        return 'GoAccess - 1.12.'
                    if args[1:3] == ['show', 'polradar-stats.timer']:
                        return 'active\n'
                    if args[1:3] == ['show', 'polradar-stats.service']:
                        if writer_busy:
                            return 'ActiveState=activating\nMainPID=1234\nJob=42\n'
                        return 'ActiveState=inactive\nMainPID=0\nJob=\n'
                    return ''

                stack.enter_context(patch.object(installer, 'run', side_effect=run))
                stack.enter_context(patch.object(installer.time, 'sleep'))
                stack.enter_context(patch.object(installer.time, 'monotonic', side_effect=[0, 0, 1, 310]))
                with self.assertRaisesRegex(ValueError, 'previous files retained/restored'):
                    installer.update(bundle)
                self.assertNotIn(['/bin/systemctl', 'start', 'polradar-stats.service'], commands)
                self.assertEqual(targets['generate.py'].read_text(), 'old-generate.py')
                self.assertEqual(report.read_bytes(), previous)
                self.assertEqual(commands[-1], ['/bin/systemctl', 'start', 'polradar-stats.timer'])

    def test_atomic_copy_rejects_changed_source_before_replacing_target(self):
        import os
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);source=root/'source';source.write_text('new');target=root/'target';target.write_text('old')
            with self.assertRaises(ValueError):installer.atomic_copy(source,target,uid=os.getuid(),gid=os.getgid(),expected_digest='0'*64)
            self.assertEqual(target.read_text(),'old')
            self.assertEqual(sorted(p.name for p in root.iterdir()),['source','target'])

    def test_failed_service_stop_does_not_resume_timer_or_claim_rollback(self):
        from contextlib import ExitStack
        with tempfile.TemporaryDirectory() as temp,ExitStack() as stack:
            root=Path(temp);bundle,targets,report,patches=self.update_fixture(root)
            for p in patches:stack.enter_context(p)
            commands = []

            def run(args, **kwargs):
                commands.append(args)
                if args==['/usr/bin/goaccess','--version']:return 'GoAccess - 1.12.'
                if args[1:3] == ['show', 'polradar-stats.timer']:
                    return 'active\n'
                if args[1:3] == ['show', 'polradar-stats.service']:
                    return 'ActiveState=failed\nMainPID=0\nJob=\n'
                if args==['/bin/systemctl','start','polradar-stats.service']:
                    raise ValueError('new generation failed')
                if args==['/bin/systemctl','stop','polradar-stats.service']:raise ValueError('could not stop')
                return ''
            stack.enter_context(patch.object(installer,'run',side_effect=run))
            with self.assertRaisesRegex(ValueError,'rollback requires review; timer remains stopped'):
                installer.update(bundle)
            self.assertNotIn(['/bin/systemctl','start','polradar-stats.timer'],commands)

if __name__=='__main__':unittest.main()
