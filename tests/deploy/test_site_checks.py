import runpy
import signal
import subprocess
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, call, patch

CHECKS = runpy.run_path(str(Path(__file__).resolve().parents[2] / '.github/site-checks.py'))
RUN = CHECKS['run_checks']


class SiteChecks(unittest.TestCase):
    def plan(self, *args, segmented=True):
        with patch.dict(CHECKS['main'].__globals__, run_checks=Mock()) as env:
            with patch('sys.argv', ['site-checks.py', *args]), patch('os.path.isfile', return_value=segmented):
                CHECKS['main']()
            return env['run_checks'].call_args.args[0]

    def test_existing_build_and_browser_suites_are_complete(self):
        build = self.plan('build')
        self.assertEqual([group[0][1:] for group in build],
                         [('npm', 'run', 'format:check'), ('npm', 'run', 'validate')])
        browser, checks = self.plan('archive')
        self.assertEqual(browser[0][1:], ('npm', 'run', 'test:e2e', '--', '--workers=2'))
        self.assertEqual([command[1:] for command in checks], [
            ('python3', 'scripts/test-mcp-release.py', 'artifacts/site-segments.json'),
            ('python3', 'scripts/test-mcp-compatibility.py', 'artifacts/site-segments.json'),
        ])

    def test_content_keeps_both_checks_on_the_same_legacy_archive(self):
        _, checks = self.plan('archive', '--no-race', segmented=False)
        self.assertEqual([command[1:] for command in checks], [
            ('python3', 'scripts/test-mcp-release.py', '--no-race', 'artifacts/site.tar.gz'),
            ('python3', 'scripts/test-mcp-compatibility.py', 'artifacts/site.tar.gz'),
        ])

    def test_split_suites_match_the_combined_checks_without_building(self):
        for segmented in (True, False):
            with self.subTest(segmented=segmented):
                browser, mcp = self.plan('archive', segmented=segmented)
                extract = Mock()
                with patch('runpy.run_path', return_value={'extract_release': extract}), \
                     patch('pathlib.Path.mkdir') as mkdir, \
                     patch.dict('os.environ', GITHUB_SHA='a' * 40):
                    self.assertEqual(self.plan('browser', segmented=segmented), [browser])
                mkdir.assert_called_once_with()
                extract.assert_called_once_with(Path(mcp[0][-1]), Path('dist'), 'a' * 40)
                self.assertEqual(self.plan('mcp', segmented=segmented), [mcp])
                content = self.plan('archive', '--no-race', segmented=segmented)
                self.assertEqual(self.plan('mcp', '--no-race', segmented=segmented), content[1:])

    def test_invalid_archive_blocks_browser_before_any_test_starts(self):
        extract = Mock(side_effect=ValueError('wrong revision'))
        with patch('runpy.run_path', return_value={'extract_release': extract}), \
             patch('pathlib.Path.mkdir'), patch.dict('os.environ', GITHUB_SHA='b' * 40), \
             patch('sys.argv', ['site-checks.py', 'browser']), \
             patch('subprocess.Popen') as spawn:
            with self.assertRaisesRegex(ValueError, 'wrong revision'):
                CHECKS['main']()
            spawn.assert_not_called()

    def test_success_waits_for_both_suites_and_orders_compatibility(self):
        browser, contract, compatible = Mock(), Mock(), Mock()
        browser.poll.side_effect = [None, None, 0]
        contract.poll.side_effect = [None, 0]
        compatible.poll.return_value = 0

        def start(argv, **kwargs):
            if argv[0] == 'compatibility':
                self.assertEqual(contract.poll.call_count, 2)
            return {'browser': browser, 'contract': contract, 'compatibility': compatible}[argv[0]]

        with patch('subprocess.Popen', side_effect=start) as spawn, patch('time.sleep'):
            RUN([[('A', 'browser')], [('B', 'contract'), ('C', 'compatibility')]])
        self.assertEqual(spawn.call_count, 3)
        self.assertEqual(browser.poll.call_count, 3)
        compatible.poll.assert_called_once()

    def test_either_failure_blocks_publication_and_stops_the_other_group(self):
        for failing in (0, 1):
            with self.subTest(failing=failing):
                children = [Mock(pid=i) for i in (101, 102)]
                children[failing].poll.return_value = 1
                children[1-failing].poll.return_value = None
                with patch('subprocess.Popen', side_effect=children) as spawn, \
                     patch('os.killpg') as stop, patch('time.sleep'):
                    with self.assertRaises(SystemExit):
                        RUN([[('A', 'browser')], [('B', 'contract'), ('C', 'compatibility')]])
                self.assertEqual(spawn.call_count, 2)
                self.assertIn(call(children[1-failing].pid, signal.SIGTERM), stop.call_args_list)
                children[1-failing].wait.assert_called_once()

    def test_failed_compatibility_is_fatal(self):
        children = [Mock() for _ in range(3)]
        for proc, code in zip(children, (0, 0, 2)):
            proc.poll.return_value = code
        with patch('subprocess.Popen', side_effect=children), patch('os.killpg'), patch('time.sleep'):
            with self.assertRaisesRegex(SystemExit, 'compatibility'):
                RUN([[('A', 'browser')], [('B', 'contract'), ('compatibility', 'legacy')]])


class MainPublication(unittest.TestCase):
    def test_only_exact_remote_main_matches(self):
        current = runpy.run_path(str(Path(CHECKS['__file__']).with_name('site-head.py')))['current']
        sha = 'a' * 40
        ref = sha + '\trefs/heads/main\n'
        with patch('subprocess.check_output', return_value=ref) as git:
            self.assertTrue(current(sha))
            self.assertFalse(current('b' * 40))
            for invalid in ('', ref * 2, ref.replace('main', 'other'), ref[1:]):
                git.return_value = invalid
                with self.assertRaises(ValueError):
                    current(sha)
            with self.assertRaises(ValueError):
                current(sha + '\n')
            timeout = subprocess.TimeoutExpired('git', 10)
            git.side_effect = [timeout, ref]
            self.assertTrue(current(sha))
            git.side_effect = timeout
            with self.assertRaises(subprocess.TimeoutExpired):
                current(sha)

    def test_superseded_suite_stops_its_children_and_never_completes(self):
        child = Mock(pid=123)
        child.poll.return_value = None
        current = Mock(side_effect=[True, False])
        with patch('subprocess.Popen', return_value=child) as spawn, patch('os.killpg') as stop, \
             patch('time.monotonic', side_effect=[1, 1, 2, 20, 92]), patch('time.sleep'):
            self.assertFalse(RUN([[('first', 'test'), ('next', 'test')]], current))
        spawn.assert_called_once()
        self.assertIn(call(child.pid, signal.SIGTERM), stop.call_args_list)
        child.wait.assert_called_once()
        self.assertEqual(current.call_count, 2)

    def test_only_finished_stages_set_their_own_output(self):
        with TemporaryDirectory() as tmp:
            output = Path(tmp) / 'outputs'
            for stage, key in [('build', 'build'), ('browser', 'navigateur'), ('mcp', 'mcp')]:
                for finished in (False, True):
                    output.write_text('')
                    with self.subTest(stage=stage, finished=finished), \
                         patch.dict(CHECKS['main'].__globals__, run_checks=Mock(return_value=finished)), \
                         patch.dict('os.environ', GITHUB_EVENT_NAME='push', GITHUB_OUTPUT=str(output), GITHUB_SHA='a' * 40), \
                         patch('sys.argv', ['site-checks.py', stage, '--watch-main']), \
                         patch('pathlib.Path.mkdir'), \
                         patch('runpy.run_path', return_value={'extract_release': Mock(), 'current': Mock()}):
                        CHECKS['main']()
                        self.assertEqual(output.read_text(), f'{key}=success\n' if finished else '')

    def test_release_depends_on_both_complete_suites_and_current_revision(self):
        workflows = Path(CHECKS['__file__']).parent / 'workflows'
        workflow = (workflows / 'site.yml').read_text()
        self.assertIn("cancel-in-progress: ${{ github.event_name != 'push' }}", workflow)
        self.assertIn("steps.compilation.outputs.build == 'success'", workflow)
        self.assertIn("needs.validate.outputs.archived == 'success'", workflow)
        publish = workflow.split('\n  publish:\n')[1]
        for suite in ('mcp', 'navigateur'):
            self.assertIn(f"needs.verify_archive.outputs.{suite} == 'success'", publish)
        self.assertLess(publish.index('python3 ../.github/site-head.py'), publish.index('gh release create'))
        self.assertIn('github.event.workflow_run.head_sha == github.sha', (workflows / 'verify-site.yml').read_text())
