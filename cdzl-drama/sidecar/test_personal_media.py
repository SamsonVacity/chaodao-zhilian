"""Media boundary regression, with no HTTP server, generator or real data."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock

from cdzl_drama.server import Handler
from cdzl_drama.workspace_scope import bind_workspace


class PersonalMedia(unittest.TestCase):
    def test_media_boundary_applies_before_full_and_range_responses(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve()
            files = {}
            for owner in ('YWxpY2U', 'Ym9i'):
                with bind_workspace(base, owner) as ws:
                    media = ws.projects / 'same' / 'EP001' / 'frame.png'
                    media.parent.mkdir(parents=True)
                    media.write_bytes(ws.owner.encode())
                    files[owner] = media
            with bind_workspace(base, 'YWxpY2U') as ws:
                hidden = ws.trash / 'frame.png'
                hidden.parent.mkdir()
                hidden.write_bytes(b'deleted')
                for headers, expected, status in (({}, b'alice', 200), ({'Range':'bytes=1-3'}, b'lic', 206)):
                    handler = Mock(headers=headers)
                    Handler._serve_media(handler, files['YWxpY2U'])
                    self.assertEqual(handler._bytes.call_args.args[:3], (expected, 'image/png', status))
                    handler._err.assert_not_called()
                    for path in (files['Ym9i'], hidden, ws.projects / 'absent.png'):
                        denied = Mock(headers=headers)
                        Handler._serve_media(denied, path)
                        self.assertEqual(denied._err.call_args.args[0], 404)
                        denied._bytes.assert_not_called()
