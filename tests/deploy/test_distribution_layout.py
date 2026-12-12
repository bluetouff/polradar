"""Public installation templates must stay independent of host settings."""
from pathlib import Path
import re
import runpy
import unittest

ROOT = Path(__file__).resolve().parents[2]


class DistributionLayout(unittest.TestCase):
    def test_operator_inputs_do_not_embed_an_installation(self):
        for folder in ('deploy', 'mcp/deploy'):
            for path in (ROOT / folder).rglob('*'):
                if not path.is_file() or path.suffix not in {'.py', '.service', '.socket', '.conf', '.sh', '.md'}:
                    continue
                with self.subTest(file=path.name):
                    text = path.read_text()
                    self.assertFalse(re.search(r'/(?:var|etc|srv|opt|home|Users|usr/local)/|/run/[^ ]+\.sock\b', text))
                    self.assertFalse(re.search(r'[a-z0-9.-]+(?:@|%40)[a-z0-9-]+\.iam\.gserviceaccount\.com', text))

    def test_profile_is_not_a_package_input(self):
        layout = runpy.run_path(ROOT / 'deploy/layout.py')
        launcher = (ROOT / 'deploy/operations/activer.sh').read_text()
        self.assertEqual(launcher.count(layout['PROFILE_SHA256']), 1)
        stats = runpy.run_path(ROOT / 'scripts/package-stats.py')['FILES']
        operations = runpy.run_path(ROOT / 'deploy/operations/package.py')
        for files in (stats, operations['MCP'], operations['GSC']):
            self.assertNotIn('layout.json', files)
