import hashlib
import io
import json
import os
from pathlib import Path
import runpy
import unittest
from unittest.mock import patch
from urllib.error import HTTPError


public = runpy.run_path(Path(__file__).parents[2] / 'scripts/etat-production.py')
verify = public['verify_surfaces']
REVISION = 'a' * 40


class PublicEditionTests(unittest.TestCase):
    def verify_bodies(self, bodies):
        def open_response(request, timeout):
            name = request.full_url.removeprefix(public['SITE'] + '/')
            response = io.BytesIO(bodies[name])
            response.headers = {}
            response.status = 200
            response.geturl = lambda: request.full_url
            return response

        marker = {
            'sourceCommit': REVISION,
            'sha256': {path: hashlib.sha256(body).hexdigest() for path, body in bodies.items()},
        }
        with patch.dict(verify.__globals__, {'SURFACES': tuple(bodies)}):
            with patch.object(public['opener'], 'open', open_response):
                return verify(marker, {})

    def test_github_token_is_reserved_for_github_api_requests(self):
        requests = []

        def open_response(request, timeout):
            requests.append(request)
            response = io.BytesIO(b'{}')
            response.status = 200
            response.geturl = lambda: request.full_url
            return response

        with patch.dict(os.environ, {'POLRADAR_GITHUB_READ_TOKEN': 'fixture-read-only'}):
            with patch.object(public['opener'], 'open', open_response):
                public['fetch_github']('/branches/main')
                public['fetch_github']('/actions/runs?branch=main')
                public['fetch'](public['SITE'] + '/build.json')
                public['fetch']('https://registry.modelcontextprotocol.io/v0.1/servers')

        self.assertEqual([request.get_header('Authorization') for request in requests],
                         ['Bearer fixture-read-only', 'Bearer fixture-read-only', None, None])
        self.assertEqual(requests[0].full_url, public['GITHUB'] + '/branches/main')

    def test_github_error_identifies_the_endpoint_without_exposing_credentials(self):
        endpoint = public['GITHUB'] + '/branches/main'
        error = HTTPError(endpoint, 403, 'fixture-read-only', None, None)
        with patch.dict(os.environ, {'POLRADAR_GITHUB_READ_TOKEN': 'fixture-read-only'}):
            with patch.object(public['opener'], 'open', side_effect=error):
                with self.assertRaisesRegex(ValueError, r'^API GitHub /branches/main : Réponse HTTP 403$'):
                    public['fetch_github']('/branches/main')

    def test_tool_probe_follows_the_running_binary_version(self):
        probes = public['service_probes']
        legacy = probes('1.5.0')
        current = probes('1.6.0')
        self.assertNotIn('polradar_answer', legacy)
        self.assertEqual(set(current) - set(legacy), {'polradar_answer'})
        self.assertIn('CSG', current['polradar_answer']['question'])
        with self.assertRaises(ValueError):
            probes('version inconnue')

    def test_documentary_answer_parity_checks_the_two_revisions(self):
        endpoint = public['verify_answer_parity']
        corpus = {'revisionDuSite': REVISION, 'revisionDuService': 'b' * 40,
                  'versionContrat': 1}
        value = {'etat': 'documente'}
        reply = {**corpus, 'sansResultat': False, 'donnees': value}
        with patch.dict(endpoint.__globals__, {
            'fetch': lambda url, args: reply,
            'verify_call': lambda name, args, edition: value,
        }):
            endpoint(corpus, {'question': 'Que propose ce programme ?'})
            reply['revisionDuService'] = 'c' * 40
            with self.assertRaisesRegex(ValueError, 'REST et MCP'):
                endpoint(corpus, {'question': 'Que propose ce programme ?'})
            reply.update(corpus, donnees={'etat': 'partiel'})
            with self.assertRaisesRegex(ValueError, 'REST et MCP'):
                endpoint(corpus, {'question': 'Que propose ce programme ?'})

    def test_poll_counts_require_one_edition_and_group_scenarios_by_survey(self):
        polls = [
            {'surveyId': 'terrain-1', 'round': 'premier'},
            {'surveyId': 'terrain-1', 'round': 'second'},
            {'surveyId': 'terrain-2', 'round': 'premier'},
        ]
        health = {
            'sourceCommit': REVISION,
            'polls': {'observations': 3, 'documentedSurveys': 2, 'firstRound': 2, 'secondRound': 1},
        }
        quality = 'api/qualite-documentaire.json'
        survey_data = 'data/enquetes.json'

        def check():
            return self.verify_bodies({
                quality: json.dumps(health).encode(),
                survey_data: json.dumps({'polls': polls}).encode(),
            })

        self.assertEqual(set(check()), {quality, survey_data})
        health['polls']['documentedSurveys'] = 3
        with self.assertRaisesRegex(ValueError, 'compteurs de sondages diffèrent'):
            check()
        health['polls']['documentedSurveys'] = 2
        health['sourceCommit'] = 'b' * 40
        with self.assertRaisesRegex(ValueError, 'une autre édition'):
            check()

    def test_public_search_index_has_a_dedicated_size_limit(self):
        mib = 1024 * 1024
        for path, cap in (('api/recherche.json', 24 * mib), ('rss.xml', 10 * mib)):
            for size in (cap, cap + 1):
                with self.subTest(path=path, size=size):
                    bodies = {
                        path: b' ' * size,
                        'data/enquetes.json': b'{"polls": []}',
                        'api/qualite-documentaire.json': json.dumps({
                            'sourceCommit': REVISION,
                            'polls': {'observations': 0, 'documentedSurveys': 0,
                                      'firstRound': 0, 'secondRound': 0},
                        }).encode(),
                    }
                    if size == cap:
                        self.assertEqual(self.verify_bodies(bodies)[path]['octets'], size)
                    else:
                        with self.assertRaisesRegex(ValueError, 'Surface trop volumineuse'):
                            self.verify_bodies(bodies)
