"""Public installation templates must stay independent of host settings."""
import base64
import gzip
import io
from pathlib import Path
import runpy
import tarfile
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]


def site_archive(directory, files, filename='site.tar.gz'):
    path = Path(directory) / filename
    with tarfile.open(path, 'w:gz') as archive:
        for name, body in files.items():
            member = tarfile.TarInfo(name)
            member.size = len(body)
            archive.addfile(member, io.BytesIO(body))
    return path


class DistributionLayout(unittest.TestCase):
    def test_public_documentation_and_templates(self):
        guard = runpy.run_path(ROOT / 'scripts/check-distribution.py')
        guard['check_docs']()

    def test_rejects_host_details_without_echoing_them(self):
        check = runpy.run_path(ROOT / 'scripts/check-distribution.py')['check']
        for payload in (b'/var/example/private', b'%2Fhome%2Fexample', b'node.internal',
                        b'file:///tmp/example', b'usage sur ExampleMachine',
                        b'example%40example%2Eiam.gserviceaccount.com', b'/run/example.sock'):
            with self.assertRaises(ValueError) as rejected:
                check('index.html', payload)
            self.assertNotIn(payload.decode(), str(rejected.exception))
        with self.assertRaises(ValueError):
            check('sub/layout.json', b'{}')
        with self.assertRaises(ValueError):
            check('program', b'/var/example/polradar-private', binary=True)
        check('index.html', b'https://example.org/home/page /api/v1/corpus')

    def test_profile_is_not_a_package_input(self):
        layout = runpy.run_path(ROOT / 'deploy/layout.py')
        launcher = (ROOT / 'deploy/operations/activer.sh').read_text()
        self.assertEqual(launcher.count(layout['PROFILE_SHA256']), 1)
        stats = runpy.run_path(ROOT / 'scripts/package-stats.py')['FILES']
        operations = runpy.run_path(ROOT / 'deploy/operations/package.py')
        for files in (stats, operations['MCP'], operations['GSC']):
            self.assertNotIn('layout.json', files)

    def test_public_text_and_private_names_are_checked_in_every_directory(self):
        guard = runpy.run_path(ROOT / 'scripts/check-distribution.py')
        with tempfile.TemporaryDirectory() as root:
            for name in ('api/economie.json', 'en/briefs/index.html', 'rss.xml', '_astro/app.js',
                         'style.css', 'diagram.svg', 'texte.txt'):
                with self.subTest(name=name), self.assertRaisesRegex(ValueError, '^Review deployment details in publication$'):
                    guard['check_site_archives']([site_archive(root, {name: b'node.internal'})])
            for name in ('config/.env.local', 'backup.PFX', 'keys.P12', 'sub/.GIT/config', 'private.KEY'):
                with self.subTest(name=name), self.assertRaisesRegex(ValueError, '^Private file in publication$'):
                    guard['check_site_archives']([site_archive(root, {name: b''})])
            guard['check_site_archives']([site_archive(root, {
                'api/economie.json': b'{"url":"https://example.org/home/page"}',
                'en/briefs/index.html': b'Public information',
                'api/recherche-compacte.bin': gzip.compress(b'[]'),
            })])

    def test_partition_check_uses_reconstructed_order(self):
        guard = runpy.run_path(ROOT / 'scripts/check-distribution.py')
        with tempfile.TemporaryDirectory() as root:
            first = site_archive(root, {'api/corpus-parts/000.txt': b'{"name":"node.'}, 'one.tar.gz')
            second = site_archive(root, {'api/corpus-parts/001.txt': b'internal"}'}, 'two.tar.gz')
            with self.assertRaisesRegex(ValueError, '^Review deployment details in publication$'):
                guard['check_site_archives']([second, first])
            with self.assertRaisesRegex(ValueError, 'Invalid corpus partitions'):
                guard['check_site_archives']([first, first])

    def test_public_indexes_are_checked_after_bounded_decompression(self):
        guard = runpy.run_path(ROOT / 'scripts/check-distribution.py')
        for name in ('api/recherche-compacte.bin', 'api/index-preuves.txt'):
            with tempfile.TemporaryDirectory() as root, patch.dict(guard['INDEX_LIMITS'], {name: 32}):
                for body, message in [(b'node.internal', 'Review deployment details'), (b'x' * 33, 'Oversized search index')]:
                    payload = gzip.compress(body)
                    if name.endswith('.txt'):
                        payload = base64.b64encode(payload)
                    with self.subTest(name=name, message=message), self.assertRaisesRegex(ValueError, message):
                        guard['check_site_archives']([site_archive(root, {name: payload})])
                with self.assertRaisesRegex(ValueError, '^Invalid compressed search index$'):
                    guard['check_site_archives']([site_archive(root, {name: b'invalid'})])

    def test_documentation_must_be_a_regular_file(self):
        guard = runpy.run_path(ROOT / 'scripts/check-distribution.py')
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'page.md').symlink_to(root / 'other.md')
            (root / 'other.md').write_text('test')
            with (patch.dict(guard['check_docs'].__globals__, ROOT=root),
                  patch('subprocess.check_output', return_value=b'page.md\0'),
                  self.assertRaisesRegex(ValueError, '^Unexpected documentation entry$')):
                guard['check_docs']()

    def test_encoded_markers_are_rejected_without_echoing_values(self):
        check = runpy.run_path(ROOT / 'scripts/check-distribution.py')['check']
        for data in (b'\\u002Fhome\\u002Fexample', b'%5C%2Fhome%5C%2Fexample',
                     b'ghp_' + b'x' * 36, b'C:\\Users\\example', b'user@example.lan'):
            with self.assertRaisesRegex(ValueError, '^Review deployment details in publication$'):
                check('page.html', data)
