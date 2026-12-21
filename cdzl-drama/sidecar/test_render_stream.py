"""Local-only tests for the new delivery path and its stream lifecycle."""
import io
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError

from cdzl_drama.server import Handler
from cdzl_drama.config import config


class RenderStreamTests(unittest.TestCase):
    def setUp(self):
        self.location = {'filename': 'clip-01_00001_.mp4', 'type': 'output',
                         'subfolder': 'fixture/accounts/a/projects/p/EP001/t'}
        self.handler = Mock(headers={}, wfile=io.BytesIO(), close_connection=False)
        self.enterContext(patch.object(config, 'comfy_url', 'http://example.invalid'))
        self.upstream = self.enterContext(patch('cdzl_drama.server.urllib.request.urlopen'))

    def test_unknown_length_download_is_close_delimited(self):
        response = self.upstream.return_value
        response.status = 200
        response.headers = {'Content-Type': 'video/mp4'}
        response.read.side_effect = [b'abc', b'def', b'']
        Handler._stream_render(self.handler, self.location, True)
        self.assertIs(self.handler.close_connection, True)
        self.handler.send_header.assert_any_call('Connection', 'close')
        self.handler.send_header.assert_any_call('Cache-Control', 'private, no-store')
        self.assertEqual(self.handler.wfile.getvalue(), b'abcdef')
        response.close.assert_called_once()

    def test_cancelled_preview_closes_upstream_without_second_request(self):
        response = self.upstream.return_value
        response.status = 200
        response.headers = {'Content-Length': '6'}
        response.read.side_effect = [b'abc', b'def', b'']
        self.handler.wfile = Mock()
        self.handler.wfile.write.side_effect = BrokenPipeError()
        Handler._stream_render(self.handler, self.location, False)
        response.close.assert_called_once()
        response.read.assert_called_once()
        self.upstream.assert_called_once()

    def test_missing_recorded_file_does_not_fall_back(self):
        self.upstream.side_effect = HTTPError('http://example.invalid/view', 404, 'fixture', {}, None)
        Handler._stream_render(self.handler, self.location, False)
        self.assertEqual(self.handler._err.call_args.args[0], 404)
        self.assertEqual(self.handler.wfile.getvalue(), b'')
        self.upstream.assert_called_once()
