import tempfile
import unittest
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from unittest.mock import Mock, patch

from cdzl_drama.server import Handler
from cdzl_drama.config import config
from cdzl_drama.workspace_scope import bind_workspace


class RemoteOutputScope(unittest.TestCase):
    def test_identical_video_names_use_distinct_account_directories(self):
        destinations = []
        with tempfile.TemporaryDirectory() as temp, patch.object(config, 'comfy_url', 'http://example.invalid'), \
                patch.object(config, 'video_subdir_prefix', 'fixture'), \
                patch('cdzl_drama.server.urllib.request.urlopen') as upstream:
            upstream.return_value = Mock(status=200, headers={}, read=Mock(return_value=b''))
            with self.assertRaises(PermissionError):
                Handler._serve_remote_video(Mock(headers={}), 'EP001', 'sample.mp4')
            upstream.assert_not_called()
            for owner in ('YWxpY2U', 'Ym9i'):
                with bind_workspace(Path(temp), owner) as ws:
                    handler = Mock(headers={})
                    handler._stream_render = Handler._stream_render.__get__(handler)
                    Handler._serve_remote_video(handler, 'EP001', 'sample.mp4')
                    request = upstream.call_args.args[0]
                    subdir = parse_qs(urlsplit(request.full_url).query)['subfolder'][0]
                    self.assertEqual(subdir, f'fixture/accounts/{ws.root.name}/EP001')
                    destinations.append(subdir)
                    handler.send_header.assert_any_call('Cache-Control', 'private, no-store')
            self.assertNotEqual(*destinations)
            self.assertEqual(upstream.call_count, 2)

    def test_missing_personal_video_never_retries_shared_output(self):
        from urllib.error import HTTPError

        with tempfile.TemporaryDirectory() as temp, bind_workspace(Path(temp), 'Ym9i') as ws, \
                patch.object(config, 'comfy_url', 'http://example.invalid'), \
                patch.object(config, 'video_subdir_prefix', 'fixture'), \
                patch('cdzl_drama.server.urllib.request.urlopen') as upstream:
            upstream.side_effect = HTTPError('http://example.invalid/view', 404, 'fixture', {}, None)
            handler = Mock(headers={'Range': 'bytes=0-15'})
            handler._stream_render = Handler._stream_render.__get__(handler)
            Handler._serve_remote_video(handler, 'EP002', 'clip.mp4')
            upstream.assert_called_once()
            request = upstream.call_args.args[0]
            query = parse_qs(urlsplit(request.full_url).query)
            self.assertEqual(query['subfolder'], [f'fixture/accounts/{ws.root.name}/EP002'])
            self.assertEqual(request.get_header('Range'), 'bytes=0-15')
            handler._err.assert_called_once()
            self.assertEqual(handler._err.call_args.args[0], 404)
            handler.wfile.write.assert_not_called()

    def test_allowlisted_owner_reads_legacy_directory_after_personal_miss(self):
        from urllib.error import HTTPError

        with tempfile.TemporaryDirectory() as temp, bind_workspace(Path(temp), 'Ym9i') as ws, \
                patch.object(config, 'comfy_url', 'http://example.invalid'), \
                patch.object(config, 'video_subdir_prefix', 'fixture'), \
                patch.object(config, 'legacy_video_owners', {'bob'}), \
                patch('cdzl_drama.server.urllib.request.urlopen') as upstream:
            upstream.side_effect = [
                HTTPError('http://example.invalid/view', 404, 'fixture', {}, None),
                Mock(status=200, headers={}, read=Mock(return_value=b'')),
            ]
            handler = Mock(headers={})
            handler._stream_render = Handler._stream_render.__get__(handler)
            Handler._serve_remote_video(handler, 'EP003', 'clip.mp4')
            subfolders = [
                parse_qs(urlsplit(call.args[0].full_url).query)['subfolder'][0]
                for call in upstream.call_args_list
            ]
            self.assertEqual(
                subfolders, [f'fixture/accounts/{ws.root.name}/EP003', 'fixture/EP003'])
            handler._err.assert_not_called()
            handler.send_header.assert_any_call('Cache-Control', 'private, no-store')

    def test_allowlisted_owner_still_gets_404_when_legacy_is_missing_too(self):
        from urllib.error import HTTPError

        missing = HTTPError('http://example.invalid/view', 404, 'fixture', {}, None)
        with tempfile.TemporaryDirectory() as temp, bind_workspace(Path(temp), 'Ym9i'), \
                patch.object(config, 'comfy_url', 'http://example.invalid'), \
                patch.object(config, 'video_subdir_prefix', 'fixture'), \
                patch.object(config, 'legacy_video_owners', {'bob'}), \
                patch('cdzl_drama.server.urllib.request.urlopen') as upstream:
            upstream.side_effect = [missing, missing]
            handler = Mock(headers={})
            handler._stream_render = Handler._stream_render.__get__(handler)
            Handler._serve_remote_video(handler, 'EP004', 'clip.mp4')
            self.assertEqual(upstream.call_count, 2)
            handler._err.assert_called_once()
            self.assertEqual(handler._err.call_args.args[0], 404)
