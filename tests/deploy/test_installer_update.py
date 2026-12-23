import hashlib
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

source = Path(__file__).resolve().parents[2] / 'deploy' / 'install-user.py'


class InstallerUpdateTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        directory = Path(temporary.name)
        profile = directory / 'layout.json'
        profile.write_text(json.dumps({'settings': {'SITE': '/example/site', 'RELEASES': '/example/releases'}}))
        profile.chmod(0o600)
        digest = hashlib.sha256(profile.read_bytes()).hexdigest()
        layout = source.with_name('layout.py')
        pin = runpy.run_path(layout)['PROFILE_SHA256']
        (directory / layout.name).write_text(layout.read_text().replace(pin, digest))
        self.installer = directory / source.name
        self.installer.write_bytes(source.read_bytes())
        (directory / 'pull-release.py').write_bytes(source.with_name('pull-release.py').read_bytes())

    def test_update_keeps_cron_and_replaces_the_executable_atomically(self):
        with tempfile.TemporaryDirectory() as scratch:
            home = Path(scratch)
            target = home / '.local/share/polradar/pull-release.py'
            target.parent.mkdir(parents=True)
            target.write_text('previous')
            with target.open() as opened, patch.object(Path, 'home', return_value=home), patch.object(os, 'geteuid', return_value=1000), patch.object(sys, 'argv', [str(self.installer), '--update-only']), patch.object(subprocess, 'run') as cron:
                with self.assertRaises(SystemExit) as stopped:
                    runpy.run_path(self.installer)
                self.assertEqual(stopped.exception.code, 0)
                self.assertEqual(opened.read(), 'previous')
                self.assertIn(b'/example/site', target.read_bytes())
                self.assertIn(b'/example/releases', target.read_bytes())
                self.assertNotIn(b'@@', target.read_bytes())
                self.assertEqual(target.stat().st_mode & 0o777, 0o600)
                cron.assert_not_called()

    def test_missing_or_interrupted_install_leaves_previous_file_intact(self):
        with tempfile.TemporaryDirectory() as scratch:
            home = Path(scratch)
            target = home / '.local/share/polradar/pull-release.py'
            with patch.object(Path, 'home', return_value=home), patch.object(os, 'geteuid', return_value=1000), patch.object(sys, 'argv', [str(self.installer), '--update-only']), patch.object(subprocess, 'run') as cron:
                with self.assertRaisesRegex(SystemExit, 'No installed deployer'):
                    runpy.run_path(self.installer)
                self.assertFalse(target.exists())
                target.write_text('previous')
                with patch('os.replace', side_effect=OSError('Interruption')):
                    with self.assertRaises(OSError):
                        runpy.run_path(self.installer)
                self.assertEqual(target.read_text(), 'previous')
                self.assertEqual(list(target.parent.iterdir()), [target])
                cron.assert_not_called()

    def test_profile_fails_closed_before_installation(self):
        load = runpy.run_path(self.installer.with_name('layout.py'))['load']
        profile = self.installer.with_name('layout.json')
        render = load(profile)
        with self.assertRaises(KeyError):
            render('@@UNDEFINED@@')
        profile.chmod(0o644)
        with self.assertRaises(ValueError):
            load(profile)
        profile.chmod(0o600)
        profile.write_text('{}')
        with self.assertRaises(ValueError):
            load(profile)
        link = profile.with_suffix('.link')
        link.symlink_to(profile)
        with self.assertRaises(OSError):
            load(link)

    def test_minute_schedule_replaces_only_the_managed_entry(self):
        with tempfile.TemporaryDirectory() as scratch:
            home = Path(scratch)
            existing = '0 1 * * * other-task\n*/5 * * * * previous # polradar-public-deploy\n'
            with patch.object(Path, 'home', return_value=home), patch.object(os, 'geteuid', return_value=1000), \
                 patch.object(sys, 'argv', [str(self.installer)]), patch.object(subprocess, 'run') as cron:
                cron.return_value = subprocess.CompletedProcess([], 0, stdout=existing)
                runpy.run_path(self.installer)
                lines = cron.call_args.kwargs['input'].splitlines()
                self.assertEqual(len(lines), 2)
                self.assertEqual(lines[0], '0 1 * * * other-task')
                self.assertTrue(lines[1].startswith('* * * * * /usr/bin/python3 '))
                self.assertIn(' --scheduled >> ', lines[1])
                self.assertTrue(lines[1].endswith(' # polradar-public-deploy'))
