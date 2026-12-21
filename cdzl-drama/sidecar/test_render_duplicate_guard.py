from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Barrier
from unittest import TestCase
from unittest.mock import patch
import json

from cdzl_drama.output_key import RenderKey
from cdzl_drama.project import META_STEM, Project
from cdzl_drama.render_adapter import RenderSubmission
from cdzl_drama.render_dispatch import dispatch_episode, RenderBusy
from cdzl_drama.workspace_scope import bind_workspace


class DuplicateGuardTests(TestCase):
    def test_two_tabs_one_episode_only_one_submission_until_terminal_failure(self):
        with TemporaryDirectory() as tmp, patch.object(Project, 'episodes', return_value=['EP001']), \
                patch.object(RenderSubmission, '_request', return_value={'prompt_id': 'fixture'}) as api:
            base = Path(tmp).resolve()
            accounts, templates = base / 'accounts', base / 'approved'
            args = ('demo', 'EP001', templates, 'drama', 'http://example.invalid')
            for owner in ('YWxpY2U', 'Ym9i'):
                with bind_workspace(accounts, owner) as ws:
                    project = ws.projects / 'demo'
                    project.mkdir(parents=True)
                    (project / (META_STEM + '.json')).write_text('{}', encoding='utf8')
                    directory = Path(RenderKey.allocate('demo', 'EP001').directory('drama'))
                    folder = templates / directory.relative_to('drama').parent
                    folder.mkdir(parents=True)
                    (folder / 'workflow.json').write_text(json.dumps({'1': {'class_type':'SaveVideo','inputs':{}}}))
            gate = Barrier(2, timeout=5)

            def submit():
                with bind_workspace(accounts, 'YWxpY2U'):
                    gate.wait()
                    try:
                        return dispatch_episode(*args)
                    except RenderBusy:
                        return None

            with ThreadPoolExecutor(max_workers=2) as pool:
                futures = [pool.submit(submit) for _ in range(2)]
                results = [f.result(timeout=8) for f in futures]
            self.assertEqual(api.call_count, 1)
            accepted, = [r for r in results if r]
            with bind_workspace(accounts, 'Ym9i'):
                self.assertEqual(dispatch_episode(*args)['state'], 'acknowledged')
            with bind_workspace(accounts, 'YWxpY2U'):
                with self.assertRaises(RenderBusy):
                    dispatch_episode(*args)
                self.assertEqual(api.call_count, 2)
                key = RenderKey('demo', 'EP001', accepted['taskId'])
                api.return_value = {'fixture': {'status': {'status_str': 'error'}}}
                self.assertEqual(RenderSubmission.resume(key, 'drama', args[-1]).collect()['state'], 'failed')
                api.side_effect = TimeoutError()
                self.assertEqual(dispatch_episode(*args)['state'], 'unconfirmed')
                with self.assertRaises(RenderBusy):
                    dispatch_episode(*args)
                self.assertEqual(api.call_count, 4)
