import importlib.util
from datetime import datetime, timezone
from pathlib import Path
import ssl
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('source_links', Path(__file__).resolve().parents[2] / 'scripts/check-source-links.py')
links = importlib.util.module_from_spec(spec)
spec.loader.exec_module(links)


class SourceLinkTests(unittest.TestCase):
    def test_pdf_redirects_statuses_and_invalid_formats(self):
        url = 'https://example.org/notice.pdf#page=6'
        direct = 'https://example.org/notice.pdf'
        moved = 'https://example.org/notices/current.pdf'
        source = {'id': 'notice', 'url': url}
        for status, content_type, prefix, destination, expected in (
            (206, 'application/pdf', b'%PDF-1.6', direct, 'accessible'),
            (200, 'application/octet-stream', b'%PDF-1.6', moved, 'deplace'),
            (200, 'text/html', b'<!DOCTYPE html>', moved, 'pdf-devenu-html'),
            (200, 'application/pdf', b'not a PDF', direct, 'incertain'),
            (403, 'text/html', b'', direct, 'restreint'),
            (429, 'text/html', b'', direct, 'limite'),
            (404, 'text/html', b'', direct, 'indisponible'),
        ):
            with self.subTest(expected=expected), patch.object(links.watch, 'fetch', return_value=(status, content_type, prefix, destination)) as fetch:
                result = links.inspect(source, {'example.org'})
                self.assertEqual(result['status'], expected)
                self.assertEqual(result['httpStatus'], status)
                self.assertEqual(fetch.call_args.args[0], direct)
                self.assertTrue(fetch.call_args.kwargs['link_prefix'])
                self.assertNotIn('url', result)
                self.assertNotIn('destination', result)

    def test_transport_errors_remain_distinct_from_missing_documents(self):
        source = {'id': 'notice', 'url': 'https://example.org/notice.pdf'}
        for failure, expected, reason in (
            (TimeoutError(), 'indisponible', 'delai'),
            (ssl.SSLError(), 'incertain', 'tls'),
            (ValueError(), 'incertain', 'destination-format-ou-reponse-refuses'),
        ):
            with self.subTest(reason=reason), patch.object(links.watch, 'fetch', side_effect=failure):
                result = links.inspect(source, {'example.org'})
                self.assertEqual((result['status'], result['reason']), (expected, reason))
                self.assertIsNone(result['httpStatus'])

    def test_notice_download_without_extension_requires_a_pdf(self):
        host = 'www.commission-des-sondages.fr'
        urls = [
            f'https://{host}/notices/medias/fichiers/add/1234',
            f'https://{host}/medias/fichiers/open/1234',
            'https://example.org/ressources/notice#page=12',
        ]
        for url in urls:
            source = {'id': 'notice-de-recette', 'url': url}
            target = f'https://{host}/files/notices/recette.pdf'
            with self.subTest(url=url):
                with patch.object(links.watch, 'fetch',
                                  return_value=(200, 'application/octet-stream',
                                                b'\xef\xbb\xbf <!DOCTYPE html><html>', target)):
                    self.assertEqual(links.inspect(source, {host})['status'], 'pdf-devenu-html')
                with patch.object(links.watch, 'fetch',
                                  return_value=(200, 'application/pdf', b'%PDF-1.6', target)):
                    self.assertEqual(links.inspect(source, {host})['status'], 'deplace')
        # A normal HTML page whose URL has no PDF semantics stays a normal link.
        url = f'https://{host}/notices/'
        with patch.object(links.watch, 'fetch', return_value=(200, 'text/html', b'<!DOCTYPE html>', url)):
            self.assertEqual(links.inspect({'id': 'catalogue', 'url': url}, {host})['status'], 'accessible')

    def test_incremental_recheck_and_per_host_budget(self):
        def source(id, host='example.org'):
            return {'id': id, 'url': 'https://' + host + '/' + id}

        def row(entry, status='accessible'):
            return {'urlSha256': links.watch.http_cache.key(entry['url']), 'checkedAt': '2026-12-01T10:00:00+00:00', 'status': status}

        a, b, c, d = (source(letter) for letter in 'abcd')
        e, f = (source(letter, 'other.example.org') for letter in 'ef')
        checks = {'a': row(a), 'b': row(source('b', 'old.example.org')), 'e': row(e, 'restreint')}
        now = datetime(2026, 12, 5, tzinfo=timezone.utc)
        with patch.object(links, 'inspect', side_effect=lambda entry, hosts: row(entry)) as inspect:
            results, stats = links.run([a, b, c, d, e, f], checks, limit=3, now=now)
        self.assertEqual([call.args[0]['id'] for call in inspect.call_args_list], ['b', 'e', 'c'])
        self.assertEqual(stats, {'accessible': 3})
        self.assertEqual(results['a'], checks['a'])
        self.assertNotIn('d', results)

    def test_priority_and_sweep_advance_with_a_due_revisit(self):
        sites = [
            {'id': name, 'url': 'https://' + name + '.example.org/doc', 'kind': kind,
             'published': '2026-12-01'}
            for name, kind in [('a', 'presse'), ('b', 'institution'), ('c', 'campagne'), ('d', 'parti')]
        ]
        now = datetime(2026, 12, 5, tzinfo=timezone.utc)
        check = {'urlSha256': links.watch.http_cache.key(sites[0]['url']),
                 'checkedAt': '2026-12-01T10:00:00+00:00', 'status': 'restreint'}
        previous = {'a': check}

        def reply(site, hosts):
            if site['id'] == 'a':
                return None
            return {'urlSha256': links.watch.http_cache.key(site['url']),
                    'checkedAt': now.isoformat(), 'status': 'accessible'}

        with patch.object(links, 'inspect', side_effect=reply) as inspect:
            result, stats = links.run(sites, previous, limit=3, now=now, citations={'c': 20})
            self.assertEqual([call.args[0]['id'] for call in inspect.call_args_list], ['c', 'a', 'b'])
            self.assertEqual(result['a'], check)
            self.assertEqual(stats, {'accessible': 2, 'differe': 1})
            recovered, _ = links.run(sites, result, limit=2, now=now, citations={'c': 20})
            self.assertEqual(set(recovered), {site['id'] for site in sites})


if __name__ == '__main__':
    unittest.main()
