from datetime import datetime, timezone
import fcntl
import json
from pathlib import Path
import tempfile
from threading import Event
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from test_release import SHA, deployment


REPO = 'bluetouff/polradar'
URL = f'https://github.com/{REPO}/releases/tag/site-{SHA}'


class ReleaseSchedule(unittest.TestCase):
    def test_only_exact_redirect_is_a_hint_and_is_never_followed(self):
        for status, location in [(302, URL), (301, URL), (200, URL), (302, None),
                                 (302, URL.replace('github.com', 'github.com.example')),
                                 (302, URL + '?extra'), (302, URL[:-1]), (302, URL.replace(REPO, 'other/repo'))]:
            with self.subTest(location=location, status=status), patch.object(deployment, 'HTTPSConnection') as connect:
                client = connect.return_value
                response = client.getresponse.return_value
                response.status = status
                response.getheader.return_value = location
                expected = SHA if (status, location) == (302, URL) else None
                self.assertEqual(deployment.release_hint(REPO), expected)
                connect.assert_called_once_with('github.com', timeout=6)
                client.request.assert_called_once()
                self.assertEqual(client.request.call_args.args, ('HEAD', f'/{REPO}/releases/latest'))
                client.close.assert_called_once()

    def test_timeout_keeps_periodic_fallback(self):
        with patch.object(deployment, 'HTTPSConnection') as connect:
            connect.return_value.request.side_effect = TimeoutError
            self.assertIsNone(deployment.release_hint(REPO))
            connect.return_value.close.assert_called_once()

    def test_unchanged_unavailable_and_repeated_hints_limit_api_calls(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(deployment, 'release_hint') as hint:
            state = Path(tmp)
            marker = state / 'build.json'
            marker.write_text(json.dumps({'sourceCommit': SHA}))

            def check(minute):
                return deployment.scheduled_poll(REPO, marker, state, datetime(2026, 1, 1, 12, minute, tzinfo=timezone.utc))

            for value in (SHA, None):
                hint.return_value = value
                self.assertEqual([m for m in range(60) if check(m)], list(range(0, 60, 5)))
            hint.return_value = 'b' * 40
            self.assertTrue(check(1))
            self.assertFalse(check(2))
            hint.return_value = 'c' * 40
            self.assertTrue(check(3))
            self.assertFalse(check(4))
            self.assertTrue(check(5))
            self.assertFalse(check(6))

    def test_hint_never_replaces_release_checks_or_lock(self):
        with tempfile.TemporaryDirectory() as tmp:
            state = Path(tmp)
            args = SimpleNamespace(scheduled=True, repository=REPO, document_root=state / 'site', state_root=state)
            with patch.object(deployment, 'scheduled_poll', return_value=True) as scheduled, \
                 patch.object(deployment, 'api', return_value={'tag_name': 'invalid'}) as api, \
                 patch.object(deployment, 'activate') as activate:
                with (state / 'deployment.lock').open('a') as lock:
                    fcntl.flock(lock, fcntl.LOCK_EX)
                    deployment.synchronize(args)
                    scheduled.assert_not_called()
                with self.assertRaisesRegex(ValueError, 'Invalid release tag'):
                    deployment.synchronize(args)
                api.assert_called_once_with(REPO, 'releases/latest')
                activate.assert_not_called()


class SegmentPrefetch(unittest.TestCase):
    def test_overlap_preserves_order_and_bounds_read_ahead(self):
        entries = [{'bytes': 1, 'index': n} for n in range(5)]
        started = [Event() for _ in entries]

        def load(entry):
            n = entry['index']
            started[n].set()
            if n == 0:
                self.assertTrue(started[2].wait(5))
            return n

        with deployment.prefetch_segments(entries, load) as take:
            self.assertEqual(take(entries[0]), 0)
            self.assertFalse(started[3].is_set())
            self.assertEqual([take(entry) for entry in entries[1:]], [1, 2, 3, 4])

    def test_large_segment_is_read_alone_and_errors_propagate(self):
        entries = [{'bytes': deployment.SEGMENT_MAX_ARCHIVE}, {'bytes': 1}]
        calls = []

        def load(entry):
            calls.append(entry)
            if entry is entries[1]:
                raise ValueError('Segment checksum')
            return b'ok'

        with deployment.prefetch_segments(entries, load) as take:
            self.assertEqual(take(entries[0]), b'ok')
            self.assertEqual(calls, entries[:1])
            with self.assertRaisesRegex(ValueError, 'Segment checksum'):
                take(entries[1])
