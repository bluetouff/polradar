import json
from pathlib import Path
import runpy
import unittest
from unittest.mock import MagicMock, Mock, patch


CLIENT = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts/test-client-codex.py'))
LOCAL = 'http://127.0.0.1:4300/api/mcp'


class ClientRecipe(unittest.TestCase):
    def test_public_recipe_does_not_send_an_invalid_argument(self):
        check = CLIENT['check_local_rejection']
        connect = Mock(side_effect=AssertionError('Aucune connexion attendue'))
        with patch.dict(check.__globals__, HTTPConnection=connect):
            check(CLIENT['local_port'](CLIENT['PUBLIC']))
        connect.assert_not_called()

    def test_local_rejection_stays_on_the_direct_connection(self):
        check = CLIENT['check_local_rejection']
        response = MagicMock(status=200)
        response.__enter__.return_value = response
        response.read.return_value = b'{"jsonrpc":"2.0","id":1,"result":{"isError":true}}'
        connection = Mock()
        connection.getresponse.return_value = response
        connect = Mock(return_value=connection)
        with patch.dict(check.__globals__, HTTPConnection=connect):
            check(CLIENT['local_port'](LOCAL))
            connect.assert_called_once_with('127.0.0.1', 4300, timeout=5)
            method, path, body, _ = connection.request.call_args.args
            self.assertEqual((method, path), ('POST', '/api/mcp'))
            self.assertEqual(json.loads(body)['params']['arguments'], {'limit': 999})
            connection.reset_mock()
            connect.reset_mock()
            response.reset_mock()
            response.status = 307
            response.getheader.return_value = CLIENT['PUBLIC']
            with self.assertRaisesRegex(RuntimeError, 'HTTP inattendue \\(307\\)'):
                check(CLIENT['local_port'](LOCAL))
            connect.assert_called_once_with('127.0.0.1', 4300, timeout=5)
            connection.request.assert_called_once()
            response.read.assert_not_called()

    def test_local_url_rejects_noncanonical_destinations(self):
        for endpoint in (
            'http://127.0.0.1.example.org:4300/api/mcp',
            'http://127.0.0.1:4300@polradar.fr/api/mcp',
            'http://127.0.0.1:4300/api/mcp?redirect=1',
            'http://127.0.0.1:0/api/mcp',
        ):
            with self.subTest(endpoint=endpoint), self.assertRaises(ValueError):
                CLIENT['local_port'](endpoint)
