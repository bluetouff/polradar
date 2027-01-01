import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from test_release import SHA, deployment, partitioned_release


REPOSITORY = 'bluetouff/polradar'
TAG = f'site-{SHA}'
ASSETS_URL = f'https://github.com/{REPOSITORY}/releases/download/{TAG}/'
PACKAGER = Path(__file__).resolve().parents[2] / 'scripts/package-release.py'


def segment(family, files, index=0):
    tar = io.BytesIO()
    with tarfile.open(fileobj=tar, mode='w') as output:
        for name, body in files:
            entry = tarfile.TarInfo(name)
            entry.mode = 0o644
            entry.size = len(body)
            output.addfile(entry, io.BytesIO(body))
    archive = gzip.compress(tar.getvalue(), mtime=0)
    return {
        'file': deployment.segment_name(family, index),
        'family': family,
        'sha256': hashlib.sha256(archive).hexdigest(),
        'bytes': len(archive),
        'expandedBytes': len(tar.getvalue()),
        'files': len(files),
    }, archive


def encoded_manifest(*entries):
    return json.dumps({'version': 1, 'sourceCommit': SHA, 'segments': list(entries)}).encode()


def github_asset(name, data):
    return {'name': name, 'browser_download_url': ASSETS_URL + name,
            'digest': 'sha256:' + hashlib.sha256(data).hexdigest(), 'state': 'uploaded',
            'size': len(data)}


class SegmentedReleaseTests(unittest.TestCase):
    def test_only_bounded_segments_use_memory_and_check_the_complete_gzip(self):
        entry, raw = segment('api', [('api/data.json', b'{}')])
        length = entry['expandedBytes']
        budget = deployment.segment_budget()
        with patch.object(tempfile, 'TemporaryFile', side_effect=AssertionError('unexpected disk TAR')):
            with deployment.bounded_tar(raw, budget=budget, expanded_bytes=length) as (bundle, _):
                self.assertEqual(bundle.getnames(), ['api/data.json'])
            for size in (False, 0, length - 1, length + 1, deployment.SEGMENT_MAX_EXPANDED + 1):
                with self.subTest(size=size), self.assertRaisesRegex(ValueError, 'expanded size'):
                    with deployment.bounded_tar(raw, budget=budget, expanded_bytes=size):
                        self.fail('unexpected segment size accepted')
            with self.assertRaisesRegex(ValueError, 'expanded size'):
                with deployment.bounded_tar(raw + gzip.compress(b'x'), budget=budget, expanded_bytes=length):
                    self.fail('trailing gzip data accepted')
            with self.assertRaises(EOFError):
                with deployment.bounded_tar(raw[:-1], budget=budget, expanded_bytes=length):
                    self.fail('truncated gzip trailer accepted')
        with patch.object(tempfile, 'TemporaryFile', wraps=tempfile.TemporaryFile) as disk:
            with deployment.bounded_tar(raw, budget=budget):
                disk.assert_called_once()

    def test_segment_disk_reserve_remains_mandatory(self):
        entry, raw = segment('api', [('api/data.json', b'{}')])
        space = SimpleNamespace(free=2 * entry['expandedBytes'] - 1)
        with tempfile.TemporaryDirectory() as tmp, patch.object(deployment.shutil, 'disk_usage', return_value=space):
            with self.assertRaisesRegex(ValueError, 'Insufficient staging disk'):
                deployment.extract_segmented([entry], Path(tmp), SHA, lambda _: raw)
            self.assertEqual(list(Path(tmp).iterdir()), [])

    def test_shared_directories_permissions_and_exclusive_creation(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            directories = set()
            names = ['api/a/one.json', 'api/a/two.json', 'api/b/three.json', 'index.html']
            previous = os.umask(0o077)
            try:
                for name in names:
                    deployment.extract_members([name], lambda _: io.BytesIO(b'x'), root, directories)
            finally:
                os.umask(previous)
            self.assertEqual(root.stat().st_mode & 0o777, 0o700)
            self.assertEqual(directories, {'api', 'api/a', 'api/b'})
            for name in directories:
                self.assertEqual((root / name).stat().st_mode & 0o777, 0o755)
            for name in names:
                self.assertEqual((root / name).stat().st_mode & 0o777, 0o644)
            fs = os.statvfs(root)
            self.assertEqual(deployment.installed_space(dict.fromkeys(names, 1), root),
                             7 * (fs.f_frsize or fs.f_bsize))
            (root / 'link').symlink_to(root / 'api', target_is_directory=True)
            for name in ('api/a/one.json', 'link/other.json', 'index.html/other.json'):
                with self.subTest(name=name), self.assertRaises(FileExistsError):
                    deployment.extract_members([name], lambda _: io.BytesIO(b'y'), root, directories)
            self.assertEqual((root / names[0]).read_bytes(), b'x')
            self.assertFalse((root / 'api/other.json').exists())

    def test_reader_exceptions_only_apply_to_named_segmented_exports(self):
        for path, limit in [('api/dossiers.json', 20 << 20), ('api/presentations-en.json', 12 << 20),
                            ('api/relations-documentaires.json', 12 << 20)]:
            with self.subTest(path=path):
                self.assertEqual(deployment.file_limit(path), 10 << 20)
                self.assertEqual(deployment.file_limit(path, partitioned=True),
                                 (16 if path == deployment.DOSSIERS else 10) << 20)
                self.assertEqual(deployment.file_limit('autre/' + path, segmented=True), 10 << 20)
                member = tarfile.TarInfo(path)
                member.size = limit
                self.assertIn(path, deployment.static_members([member], deployment.segment_budget(), segmented=True))
                member.size += 1
                with self.assertRaisesRegex(ValueError, 'Static file too large'):
                    deployment.static_members([member], deployment.segment_budget(), segmented=True)

    def test_aggregate_limits_are_inclusive_without_changing_segment_limits(self):
        entry, _ = segment('api', [('api/data.json', b'{}')])
        self.assertEqual(deployment.segment_budget().expanded, 32 << 20)
        self.assertEqual(deployment.segment_budget().compressed, 33 << 20)
        self.assertEqual(deployment.SEGMENTED_MAX_ARCHIVE, 320 << 20)
        entries = [dict(entry, file=deployment.segment_name('api', i), bytes=5 << 20, expandedBytes=32 << 20)
                   for i in range(64)]
        self.assertEqual(deployment.parse_segments(encoded_manifest(*entries), SHA), entries)
        extra = dict(entry, file=deployment.segment_name('api', len(entries)))
        for field in ('bytes', 'expandedBytes'):
            with self.subTest(field=field):
                over = entries + [extra]
                other = 'bytes' if field == 'expandedBytes' else 'expandedBytes'
                over[0] = dict(over[0], **{other: over[0][other] - extra[other]})
                with self.assertRaisesRegex(ValueError, 'Aggregate'):
                    deployment.parse_segments(encoded_manifest(*over), SHA)

    def test_packaging_roundtrip_and_unchanged_families(self):
        corpus = b'{"meta":{"edition":"essai"},"mesures":[]}'
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            dist = base / 'dist'
            dist.mkdir()
            deployment.extract_static(partitioned_release(corpus), dist, SHA)
            (dist / deployment.CORPUS_PARTS_MANIFEST).unlink()
            (dist / 'api/recherche-compacte.bin').write_bytes(gzip.compress(b'[]', mtime=0))
            (dist / 'docs').mkdir()
            (dist / 'docs/index.html').write_text('<p>Documents</p>')
            report_path = base / 'artifacts/site-capacity.json'
            env = {**os.environ, 'GITHUB_SHA': SHA, 'GSC_VERIFICATION_FILE': '',
                   'POLRADAR_CAPACITY_BASELINE': ''}

            def package(profile, environment):
                return subprocess.run([sys.executable, str(PACKAGER), '--format', profile],
                                      cwd=base, env=environment, capture_output=True)

            result = package('partitioned', env)
            self.assertEqual(result.returncode, 0, result.stderr)
            baseline = base / 'baseline.json'
            baseline.write_bytes(report_path.read_bytes())
            (report_path.parent / 'site.tar.gz').unlink()
            (report_path.parent / 'site.sha256').unlink()
            result = package('segmented', {**env, 'POLRADAR_CAPACITY_BASELINE': str(baseline)})
            self.assertEqual(result.returncode, 0, result.stderr)
            manifest = report_path.with_name(deployment.SEGMENTS_MANIFEST)
            entries = deployment.parse_segments(manifest.read_bytes(), SHA)
            report = json.loads(report_path.read_bytes())
            self.assertEqual(report['limits']['Segments']['used'], len(entries))
            self.assertEqual(report['limits']['TAR complet (octets)']['used'],
                             sum(entry['expandedBytes'] for entry in entries))
            installed = base / 'installed'
            installed.mkdir()
            deployment.extract_release(manifest, installed, SHA)
            for path in dist.rglob('*'):
                if path.is_file():
                    self.assertEqual(path.read_bytes(), (installed / path.relative_to(dist)).read_bytes())
            self.assertTrue((installed / deployment.CORPUS_PARTS_MANIFEST).is_file())
            self.assertFalse((installed / deployment.CORPUS_PARTS_PREFIX).exists())
            self.assertFalse((manifest.parent / 'site.tar.gz').exists())

            (dist / 'docs/index.html').write_text('<p>Documents mis à jour</p>')
            result = package('segmented', env)
            self.assertEqual(result.returncode, 0, result.stderr)
            first = {entry['family']: entry['sha256'] for entry in entries}
            second = {entry['family']: entry['sha256']
                      for entry in deployment.parse_segments(manifest.read_bytes(), SHA)}
            self.assertEqual({family for family in first if first[family] != second[family]}, {'docs'})

    def test_search_size_exception_is_specific_to_profile_and_path(self):
        payload = b' ' * (deployment.MAX_FILE + 1)
        _, raw = segment('api', [(deployment.SEARCH_INDEX, payload)])
        for segmented, allowed in [(False, False), (True, True)]:
            with self.subTest(segmented=segmented), tempfile.TemporaryDirectory() as temporary:
                with deployment.bounded_tar(raw, budget=deployment.segment_budget()) as (bundle, budget):
                    if allowed:
                        self.assertEqual(deployment.static_members(bundle, budget, segmented=True)[deployment.SEARCH_INDEX].size, len(payload))
                    else:
                        with self.assertRaisesRegex(ValueError, 'Static file too large'):
                            deployment.static_members(bundle, budget)
        for name, size in [('api/other.json', len(payload)),
                           (deployment.SEARCH_INDEX, deployment.SEGMENTED_MAX_SEARCH + 1)]:
            member = tarfile.TarInfo(name)
            member.size = size
            with self.assertRaisesRegex(ValueError, 'Static file too large'):
                deployment.static_members([member], deployment.segment_budget(), segmented=True)
        self.assertEqual(deployment.file_limit(deployment.SEARCH_INDEX, segmented=True), 24 << 20)

    def test_full_segment_splits_family_without_blocking_release(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            dist = base / 'dist'
            dist.mkdir()
            deployment.extract_static(partitioned_release(b'{"meta":{}}'), dist, SHA)
            (dist / deployment.CORPUS_PARTS_MANIFEST).unlink()
            family = dist / 'archives-test'
            family.mkdir()
            for i in range(deployment.SEGMENT_MAX_FILES + 1):
                (family / f'{i:05d}.txt').write_bytes(b'fixture\n')
            result = subprocess.run([sys.executable, str(PACKAGER), '--format', 'segmented'], cwd=base,
                                    env={**os.environ, 'GITHUB_SHA': SHA, 'GSC_VERIFICATION_FILE': '',
                                         'POLRADAR_CAPACITY_BASELINE': ''}, capture_output=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertNotIn(b'::warning::Plus grand segment (fichiers)', result.stdout)
            manifest = base / 'artifacts' / deployment.SEGMENTS_MANIFEST
            prepared = deployment.parse_segments(manifest.read_bytes(), SHA)
            self.assertEqual([entry['files'] for entry in prepared if entry['family'] == 'archives-test'],
                             [deployment.SEGMENT_MAX_FILES, 1])

    def test_live_search_size_budget_matches_extraction(self):
        sha256 = lambda raw: hashlib.sha256(raw).hexdigest()
        marker = {'sourceCommit': SHA, 'sha256': dict.fromkeys(deployment.PUBLIC_SURFACES, sha256(b'{}'))}

        def request(path, limit, output=None, *, timeout=deployment.LOCAL_REQUEST_TIMEOUT):
            self.assertEqual(timeout, deployment.LOCAL_REQUEST_TIMEOUT)
            if path == 'build.json':
                return json.dumps(marker).encode()
            if path == deployment.SEARCH_INDEX:
                self.assertEqual(limit, deployment.SEGMENTED_MAX_SEARCH)
            output.write(b'{}')

        with patch.object(deployment, 'local_request', side_effect=request) as local:
            deployment.check_live(SHA, segmented=True)
        self.assertEqual(local.call_count, 5)

    def test_bounded_manifest_and_unsafe_segment_rejections(self):
        entry, raw = segment('api', [('api/one.json', b'{}')])
        for replacement in ({'file': '../test.tar.gz'}, {'expandedBytes': 1}, {'files': True},
                            {'family': '../api'}, {'bytes': deployment.SEGMENT_MAX_ARCHIVE + 1}):
            with self.subTest(replacement=replacement), self.assertRaises(ValueError):
                deployment.parse_segments(encoded_manifest({**entry, **replacement}), SHA)
        bad_json = encoded_manifest(entry).replace(b'"version": 1', b'"version": 1, "version": 1')
        with self.assertRaisesRegex(ValueError, 'Duplicate manifest key'):
            deployment.parse_segments(bad_json, SHA)
        with patch.object(deployment, 'SEGMENTED_MAX_FILES', 1), self.assertRaisesRegex(ValueError, 'Aggregate'):
            deployment.parse_segments(encoded_manifest(entry, {**entry, 'file': deployment.segment_name('api', 1)}), SHA)
        cross, cross_raw = segment('api', [('docs/one.json', b'{}')])
        traversal, traversal_raw = segment('api', [('api/../outside.json', b'{}')])
        duplicate, duplicate_raw = segment('api', [('api/one.json', b'{}')], index=1)
        cases = [
            ([entry], [raw[:-1] + b'x'], 'Segment checksum'),
            ([{**entry, 'expandedBytes': entry['expandedBytes'] + tarfile.BLOCKSIZE}], [raw], 'expanded size'),
            ([cross], [cross_raw], 'Segment membership'),
            ([traversal], [traversal_raw], 'Unsafe archive path'),
            ([entry, duplicate], [raw, duplicate_raw], 'Duplicate path'),
        ]
        for entries, archives, error in cases:
            with self.subTest(error=error), tempfile.TemporaryDirectory() as directory:
                manifest = deployment.parse_segments(encoded_manifest(*entries), SHA)
                with self.assertRaisesRegex(ValueError, error):
                    deployment.extract_segmented(manifest, Path(directory), SHA, lambda _: archives.pop(0))

    def test_attestation_and_inventory_precede_segment_preparation(self):
        entry, raw = segment('api', [('api/one.json', b'{}')])
        named = {entry['file']: raw, deployment.SEGMENTS_MANIFEST: encoded_manifest(entry),
                 deployment.SEGMENTS_BUNDLE: b'test bundle'}
        release = {'assets': [github_asset(name, data) for name, data in named.items()]}

        def download(url, limit):
            data = named[url.removeprefix(ASSETS_URL)]
            self.assertLessEqual(len(data), limit)
            return data

        with patch.object(deployment, 'download', side_effect=download) as network:
            with patch.object(deployment, 'verify_site_attestation', side_effect=ValueError('Rejected attestation')):
                with self.assertRaisesRegex(ValueError, 'Rejected attestation'):
                    deployment.verified_segments(REPOSITORY, SHA, release)
            self.assertEqual(network.call_count, 2)
            with patch.object(deployment, 'verify_site_attestation') as verify:
                inventory, locations = deployment.verified_segments(REPOSITORY, SHA, release)
                verify.assert_called_once_with(named[deployment.SEGMENTS_MANIFEST], b'test bundle', REPOSITORY, SHA)
                self.assertEqual(inventory, [entry])
                self.assertEqual(locations[entry['file']], ASSETS_URL + entry['file'])
                with self.assertRaisesRegex(ValueError, 'Mixed release'):
                    deployment.verified_segments(REPOSITORY, SHA, {'assets': [*release['assets'], {'name': 'site.tar.gz'}]})
                with self.assertRaisesRegex(ValueError, 'Unattested segment inventory'):
                    deployment.verified_segments(REPOSITORY, SHA, {'assets': [*release['assets'], {'name': 'site-segment-old-000.tar.gz'}]})
                tampered_asset = {**release['assets'][0], 'digest': 'sha256:' + '1' * 64}
                with self.assertRaisesRegex(ValueError, 'Attested segment metadata mismatch'):
                    deployment.verified_segments(REPOSITORY, SHA, {'assets': [tampered_asset, *release['assets'][1:]]})

    def test_attestation_binds_workflow_source_and_runner(self):
        with patch.object(deployment.subprocess, 'run') as run:
            deployment.verify_site_attestation(b'manifest', b'bundle', REPOSITORY, SHA)
        command = run.call_args.args[0]
        self.assertEqual(command[:3], ['/usr/bin/gh', 'attestation', 'verify'])
        self.assertIn('--deny-self-hosted-runners', command)
        self.assertEqual(command[command.index('--signer-workflow') + 1], f'{REPOSITORY}/.github/workflows/site.yml')
        self.assertEqual(command[command.index('--source-ref') + 1], 'refs/heads/main')
        self.assertEqual(command[command.index('--source-digest') + 1], SHA)
        self.assertTrue(run.call_args.kwargs['check'])

    def test_large_release_inventory_has_bounded_pagination(self):
        first = [{'name': f'asset-{i}'} for i in range(100)]
        second = [{'name': f'asset-{i}'} for i in range(100, 200)]
        final = [{'name': deployment.SEGMENTS_MANIFEST}]
        release = {'id': 10, 'assets': first}
        with patch.object(deployment, 'api', side_effect=[first, second, final]) as remote:
            complete = deployment.complete_release_assets(REPOSITORY, release)
        self.assertTrue(deployment.has_segmented_assets(complete))
        self.assertEqual(len(complete['assets']), 201)
        self.assertEqual(remote.call_count, 3)
        with patch.object(deployment, 'api', side_effect=[first, second, final * 9]):
            with self.assertRaisesRegex(ValueError, 'Too many release assets'):
                deployment.complete_release_assets(REPOSITORY, release)

    def test_cache_reuses_verified_segment_and_replaces_invalid_copy(self):
        entry, raw = segment('api', [('api/one.json', b'{}')])
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            cache = deployment.segment_cache(root, [entry])
            self.assertIsNotNone(cache)
            old = cache / ('a' * 64)
            old.write_bytes(b'old segment')
            digest_path = cache / entry['sha256']
            with patch.object(deployment, 'download', return_value=raw) as download:
                self.assertEqual(deployment.load_release_segment(entry, 'url', cache), raw)
                self.assertEqual(deployment.load_release_segment(entry, 'url', cache), raw)
                self.assertEqual(download.call_count, 1)
                digest_path.write_bytes(b'x' * entry['bytes'])
                self.assertEqual(deployment.load_release_segment(entry, 'url', cache), raw)
                self.assertEqual(download.call_count, 2)
            self.assertEqual(deployment.segment_cache(root, [entry]), cache)
            self.assertFalse(old.exists())
            self.assertEqual(digest_path.read_bytes(), raw)

    def test_failed_later_segment_keeps_active_link_and_removes_staging(self):
        root_entry, root_raw = segment('', [('index.html', b'ok')])
        api_entry, api_raw = segment('api', [('api/one.json', b'{}')])
        named = {root_entry['file']: root_raw, api_entry['file']: api_raw,
                 deployment.SEGMENTS_MANIFEST: encoded_manifest(root_entry, api_entry),
                 deployment.SEGMENTS_BUNDLE: b'test bundle'}
        release = {'assets': [github_asset(name, data) for name, data in named.items()],
                   'tag_name': TAG, 'target_commitish': SHA, 'draft': False, 'prerelease': False}

        def metadata(repository, suffix):
            self.assertEqual(repository, REPOSITORY)
            if suffix == 'releases/latest':
                return release
            if suffix == 'commits/main':
                return {'sha': SHA}
            if suffix == f'git/ref/tags/{TAG}':
                return {'ref': f'refs/tags/{TAG}', 'object': {'type': 'commit', 'sha': SHA}}
            self.assertEqual(suffix, f'actions/workflows/site.yml/runs?head_sha={SHA}&per_page=10')
            return {'workflow_runs': [{
                'head_sha': SHA, 'head_branch': 'main', 'event': 'push',
                'status': 'completed', 'conclusion': 'success',
            }]}

        def download(url, _):
            if url == ASSETS_URL + api_entry['file']:
                return b'wrong segment'
            return named[url.removeprefix(ASSETS_URL)]

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            active = root / 'active'
            active.mkdir()
            (active / 'build.json').write_text(json.dumps({'sourceCommit': 'b' * 40}))
            document_root = root / 'site'
            document_root.symlink_to(active, target_is_directory=True)
            releases = root / 'releases'
            args = SimpleNamespace(repository=REPOSITORY, state_root=root / 'state',
                                   releases_root=releases, document_root=document_root)
            with (
                patch.object(deployment, 'api', side_effect=metadata),
                patch.object(deployment, 'download', side_effect=download),
                patch.object(deployment, 'verify_site_attestation'),
                patch.object(deployment, 'activate') as activate,
                self.assertRaisesRegex(ValueError, 'Segment checksum'),
            ):
                deployment.synchronize(args)
            activate.assert_not_called()
            self.assertEqual(document_root.resolve(), active.resolve())
            self.assertEqual(list(releases.iterdir()), [])


if __name__ == '__main__':
    unittest.main()
