import hashlib
import io
import json
import os
from pathlib import Path
import runpy
import socket
import ssl
import subprocess
import unittest
from urllib.error import HTTPError, URLError
from unittest.mock import patch
from urllib.error import HTTPError


public = runpy.run_path(Path(__file__).parents[2] / 'scripts/etat-production.py')
verify = public['verify_surfaces']
REVISION = 'a' * 40


class PublicEditionTests(unittest.TestCase):
    def test_activation_diagnoses_old_invalid_and_ready_markers(self):
        wait = public['wait_for_marker']
        invalid = public['ProbeFailure']('manifeste-invalide')
        with patch.dict(wait.__globals__, {'read_marker': unittest.mock.Mock(
            side_effect=[{'sourceCommit': 'b' * 40}, invalid, {'sourceCommit': REVISION}],
        ), 'report': unittest.mock.Mock()}) as scope:
            self.assertTrue(wait(REVISION, attempts=3, pause=0))
            diagnostics = [call.kwargs for call in scope['report'].call_args_list]
        self.assertEqual([row['resultat'] for row in diagnostics], [
            'revision-differente', 'manifeste-invalide', 'verifie',
        ])
        self.assertEqual([row['essai'] for row in diagnostics], [1, 2, 3])
        self.assertTrue(all(row['revisionAttendue'] == REVISION for row in diagnostics))

    def test_network_and_http_failures_remain_distinct(self):
        fetch = public['fetch']
        for error, cause, status in [
            (URLError(socket.gaierror()), 'dns', None),
            (URLError(ssl.SSLError()), 'tls', None),
            (TimeoutError(), 'expiration', None),
            (HTTPError(public['SITE'], 503, 'unavailable', {}, None), 'http', 503),
        ]:
            with self.subTest(cause=cause), patch.object(public['opener'], 'open', side_effect=error):
                with self.assertRaises(public['ProbeFailure']) as failure:
                    fetch(public['SITE'] + '/build.json')
                self.assertEqual((failure.exception.cause, failure.exception.status), (cause, status))

    def test_marker_fetch_rejects_non_json_and_excess_bytes(self):
        for returncode, output, cause in [(0, b'<html/>\n200', 'json-invalide'), (63, b'\n200', 'taille')]:
            result = subprocess.CompletedProcess(['curl'], returncode, stdout=output)
            with self.subTest(cause=cause), patch.object(subprocess, 'run', return_value=result) as curl:
                with self.assertRaisesRegex(public['ProbeFailure'], cause):
                    public['read_marker']()
                self.assertIn('--max-time', curl.call_args.args[0])
                self.assertEqual(curl.call_args.kwargs['timeout'], 7)

    def test_public_marker_process_has_no_github_credential(self):
        result = subprocess.CompletedProcess(['curl'], 0, stdout=json.dumps({
            'sourceCommit': REVISION,
        }).encode() + b'\n200')
        with patch.dict(os.environ, {'POLRADAR_GITHUB_READ_TOKEN': 'fixture-read-only'}):
            with patch.object(subprocess, 'run', return_value=result) as curl:
                self.assertEqual(public['read_marker']()['sourceCommit'], REVISION)
                self.assertNotIn('POLRADAR_GITHUB_READ_TOKEN', curl.call_args.kwargs['env'])

    def test_rpc_error_message_keeps_only_a_bounded_numeric_code(self):
        rpc = public['rpc']
        for code, expected in [('Code tiers fictif', 'Erreur JSON-RPC'),
                               (-32600, 'Erreur JSON-RPC -32600')]:
            with patch.dict(rpc.__globals__, {'fetch': lambda *args: {'error': {'code': code}}}):
                with self.assertRaises(ValueError) as failure:
                    rpc('tools/list', {})
                self.assertEqual(str(failure.exception), expected)

    def test_fetch_keeps_the_numeric_retry_after_without_the_response_body(self):
        for header, expected in [('60', 60), ('9999999', None), ('invalid', None), ('', None)]:
            with self.subTest(header=header):
                error = HTTPError(public['SITE'], 429, 'quota', {'Retry-After': header},
                                  io.BytesIO(b'corps de reponse prive'))
                with patch.object(public['opener'], 'open', side_effect=error):
                    with self.assertRaises(public['ProbeFailure']) as failure:
                        public['fetch'](public['SITE'])
                self.assertEqual((failure.exception.cause, failure.exception.status,
                                  failure.exception.retry_after), ('http', 429, expected))
                self.assertEqual(str(failure.exception), 'http')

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
        self.assertEqual(probes('1.12.0')['radar_watch']['mode'], 'analyses')
        self.assertEqual(probes('1.13.0')['radar_watch'], {
            'mode': 'comprendre', 'vue': 'comparaisons', 'format': 'dossier', 'limit': 1})
        with self.assertRaises(ValueError):
            probes('version inconnue')

    def test_watch_probes_keep_legacy_tools_and_require_sources_and_revision(self):
        probes = public['service_probes']
        self.assertEqual(set(probes('1.17.0')) - set(probes('1.16.0')),
                         {'polradar_verify', 'polradar_changes', 'polradar_briefing'})
        probe = public['extended_probe']
        corpus = {'donnees': {'contratsCollections': {}}, 'revisionDuSite': REVISION}
        for name in ('polradar_verify', 'polradar_changes', 'polradar_briefing'):
            args = probes('1.17.0')[name]
            for proof, valid in (([], False), ([{'titre': 'Document'}], True)):
                result = {'etat': 'ok', 'resultats': [{'ref': 'philippe-retraites', 'pieces': proof}]}
                call = unittest.mock.Mock(return_value=result)
                with patch.dict(probe.__globals__, {'verify_call': call}):
                    state = probe(corpus, {name: args})['outils'][name]['etat']
                self.assertEqual(state == 'ok', valid)
                matched = [c.args for c in call.call_args_list if c.args[0] == name]
                self.assertEqual(matched, [(name, {**args, 'expectedRevision': REVISION}, corpus)])

    def test_radar_probe_checks_pieces_and_the_complete_denominator(self):
        probe = public['extended_probe']
        expected = {'radar_watch': public['service_probes']('1.13.0')['radar_watch']}
        corpus = {'donnees': {'contratsCollections': {}}, 'revisionDuSite': REVISION}
        proof = {'methode': 'lecture-premier-tour-v1', 'resultats': [{}], 'resume': {'preuves': {'a': {}}}}
        claim = {'methode': 'affirmation-v1', 'total': 4,
                 'resume': {'oui': 2, 'non': 1, 'indetermines': 1, 'ecarts': {'connus': 3}}}
        def verify(name, args, edition):
            if args['mode'] == 'comprendre':
                return proof
            self.assertEqual(args['mode'], 'affirmation')
            self.assertEqual(args['expectedRevision'], REVISION)
            return claim
        with patch.dict(probe.__globals__, {'verify_call': verify, 'COLLECTIONS': ()}):
            def state():
                return probe(corpus, expected)['outils']['radar_watch']['etat']
            self.assertEqual(state(), 'ok')
            claim['total'] = 3
            self.assertEqual(state(), 'erreur')
            claim['total'] = 4
            claim['resume']['ecarts']['connus'] = 4
            self.assertEqual(state(), 'erreur')
            claim['resume']['ecarts']['connus'] = 3
            proof['resume']['preuves'] = {}
            self.assertEqual(state(), 'erreur')

    def test_radar_summary_keeps_full_counts_extrema_and_citations(self):
        check = public['check_radar_summary']
        corpus = {'revisionDuSite': REVISION}
        page = {'arret': '2026-12-01', 'total': 4, 'suivant': None, 'offset': 0,
                'resultats': [], 'limites': 'Premier tour'}
        register = dict(page, methode='lecture-premier-tour-v1',
                        resume={'effectifs': {'etablie': 1, 'partielle': 3}})
        bounds = {'minimum': {'id': 'a', 'points': 2}, 'maximum': {'id': 'b', 'points': 4}}
        claim = dict(page, methode='affirmation-v1', aCiter=[{'id': 'a'}, {'id': 'b'}],
                     contradiction={'oui': 'a'}, resume={'oui': 4, 'non': 0, 'indetermines': 0,
                     'verdict': 'verifie', 'enquetes': 2,
                     'ecarts': {k: dict(v, institut='A') for k, v in bounds.items()}})
        counts = dict(register, resume={'complet': True,
                      'donnees': 'https://polradar.fr/api/radar/comprendre.json',
                      'effectifs': {'etablie': 1, 'partielle': 3, 'impossible': 0}})
        compact = dict(claim, resume=dict(claim['resume'], complet=True, ecarts=bounds))

        def verify(name, args, edition):
            self.assertEqual((name, args['mode'], args['expectedRevision']), ('radar_watch', 'synthese', REVISION))
            return counts if args['vue'] == 'registre' else compact

        with patch.dict(check.__globals__, {'verify_call': verify}):
            check(register, claim, corpus)
            for target, change in [(counts, {'suivant': 1}), (counts['resume'], {'complet': False}),
                                   (counts['resume']['effectifs'], {'etablie': 4}),
                                   (compact, {'aCiter': []}), (bounds['minimum'], {'id': 'b'})]:
                with patch.dict(target, change), self.assertRaises(ValueError):
                    check(register, claim, corpus)

    def test_radar_citations_cover_both_sides_and_the_complete_selection(self):
        check = public['check_radar_citations']
        pieces = [{'id': key, 'source': 'https://example.org/a#page=1',
                   'questionnaire': 'https://example.org/a#page=3'} for key in ('a', 'b')]
        flip = {'id': 'case', 'permutation': True, 'differences': 1, 'retires': ['z'], 'ajoutes': [],
                'url': public['SITE'] + '/radar/#bascule=case&edition=' + REVISION,
                'a': {'id': 'a', 'deuxieme': 'x', 'troisieme': 'y'},
                'b': {'id': 'b', 'deuxieme': 'y', 'troisieme': 'x'}}
        data = {'aCiter': pieces, 'resultats': [{'preuves': ['a']}], 'resume': {'basculeMinimale': flip}}
        group = {'toujours': 0, 'jamais': 0, 'variable': 1, 'indetermine': 0, 'total': 1}
        claim = {'aCiter': pieces, 'resume': {'oui': 1, 'non': 1, 'indetermines': 0, 'enquetes': 1},
                 'contradiction': {'oui': 'a', 'non': 'b', 'indetermine': None, 'listesDistinctes': 1,
                                   'parEnquete': group, 'parListe': group}}
        check(data, claim, REVISION)
        with self.assertRaises(ValueError):
            check(data, claim, 'e' * 40)
        with self.assertRaises(ValueError):
            check(dict(data, aCiter=pieces[:1]), claim, REVISION)
        with self.assertRaises(ValueError):
            check(data, dict(claim, aCiter=pieces[:1]), REVISION)
        group['toujours'] = 1
        with self.assertRaises(ValueError):
            check(data, claim, REVISION)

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
