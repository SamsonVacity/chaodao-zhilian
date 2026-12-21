import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from cdzl_drama import images
from cdzl_drama.project import Project
from cdzl_drama.workspace_scope import bind_workspace, current_workspace


class ImageWorkspace(unittest.TestCase):
    def test_concurrent_candidate_batches_inherit_owner(self):
        def model(prompt, tag):
            return b'\x89PNG\r\n\x1a\n' + current_workspace().owner.encode()

        with tempfile.TemporaryDirectory() as tmp, patch.object(images, '_call_one', side_effect=model) as calls, \
                patch.object(images, '_require_ready'), patch.object(images, '_ensure_ep', return_value='EP001'), \
                patch.object(images, 'config', image_model='fixture', image_size='fixture'), \
                patch.object(images.llm, 'usage_tag', return_value='fixture'):
            root = Path(tmp).resolve()

            def batch(header):
                with bind_workspace(root, header) as ws:
                    path = ws.projects / 'same'
                    path.mkdir(parents=True)
                    project = Project(path, {'id': 'same'})
                    result = images.generate(project, 'EP001', 'image-prompts', 'fixture')
                    self.assertEqual(len(result['candidates']), images.PER_BATCH)
                    for candidate in result['candidates']:
                        self.assertTrue(candidate['ok'])
                        self.assertEqual((path / candidate['rel']).read_bytes(), model(None, None))
                    return project

            with ThreadPoolExecutor(max_workers=2) as pool:
                alice, bob = pool.map(batch, ['YWxpY2U', 'Ym9i'])
            self.assertNotEqual(alice.path, bob.path)
            with bind_workspace(root, 'Ym9i'):
                with self.assertRaises(FileNotFoundError):
                    images.generate(alice, 'EP001', 'image-prompts', 'fixture')
            with self.assertRaises(PermissionError):
                images.generate(bob, 'EP001', 'image-prompts', 'fixture')
            self.assertEqual(calls.call_count, 2 * images.PER_BATCH)
