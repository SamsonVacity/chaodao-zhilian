import json
import tempfile
import unittest
from pathlib import Path

from cdzl_drama.render_catalog import list_videos
from cdzl_drama.render_manifest import record_outputs, resolve_video
from cdzl_drama.render_workflow import prepare_video_workflow
from cdzl_drama.workspace_scope import bind_workspace


class CatalogTests(unittest.TestCase):
    def test_list_resolve_and_reopen_for_two_accounts_and_two_projects(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            template = {'1': {'class_type': 'SaveVideo', 'inputs': {}}}
            name = 'clip-01_00001_.mp4'
            all_ids = set()
            for owner in ('YWxpY2U', 'Ym9i'):
                for pid in ('demo', 'other'):
                    with bind_workspace(root, owner) as ws:
                        project = ws.projects / pid
                        project.mkdir(parents=True)
                        self.assertEqual(list_videos(pid, 'EP001', 'drama'), {'items': [], 'unavailable': 0})
                        self.assertEqual(list(project.iterdir()), [])
                        expected = set()
                        for _ in range(2):
                            key, graph = prepare_video_workflow(template, pid, 'EP001', 'drama')
                            entry = {'filename': name, 'type': 'output', 'subfolder': key.directory('drama')}
                            record_outputs(key, 'drama', graph, {'1': {'videos': [entry]}})
                            self.assertEqual(resolve_video(key, 'drama', name), entry)
                            expected.add(key.task_id)
                        (project / '.cdzl-renders' / 'EP001' / 'broken.json').write_text('{', encoding='utf8')
                    with bind_workspace(root, owner):
                        catalog = list_videos(pid, 'EP001', 'drama')
                        self.assertEqual(catalog['unavailable'], 1)
                        self.assertEqual({row['taskId'] for row in catalog['items']}, expected)
                        self.assertFalse(expected & all_ids)
                        all_ids.update(expected)
                        self.assertNotIn(ws.root.name, json.dumps(catalog))
                        self.assertEqual(list_videos(pid, 'EP002', 'drama')['items'], [])
                        self.assertEqual(list_videos(pid, 'EP001', 'different')['items'], [])
            self.assertEqual(len(all_ids), 8)
            with self.assertRaises(PermissionError):
                list_videos('demo', 'EP001', 'drama')
