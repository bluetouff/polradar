"""Public installation templates must stay independent of host settings."""
from pathlib import Path
import runpy
import unittest

ROOT = Path(__file__).resolve().parents[2]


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
