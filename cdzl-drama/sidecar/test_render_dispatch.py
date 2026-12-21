from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
import json

from cdzl_drama.output_key import RenderKey
from cdzl_drama.project import META_STEM, Project
from cdzl_drama.render_adapter import RenderSubmission
from cdzl_drama.render_dispatch import dispatch_episode
from cdzl_drama.workspace_scope import bind_workspace


class DispatchTests(TestCase):
    def test_only_approved_episode_can_submit_and_retry_is_not_implicit(self):
        with TemporaryDirectory() as tmp, patch.object(Project, 'episodes', return_value=['EP001', 'EP002']), \
                patch.object(RenderSubmission, '_request') as api:
            root = Path(tmp).resolve()
            templates = root / 'approved'
            templates.mkdir()
            args = ('demo', 'EP001', templates, 'drama', 'http://example.invalid')
            for owner in ('YWxpY2U', 'Ym9i'):
                with bind_workspace(root / 'accounts', owner) as ws:
                    project = ws.projects / 'demo'
                    project.mkdir(parents=True)
                    (project / (META_STEM + '.json')).write_text('{}', encoding='utf8')
            with bind_workspace(root / 'accounts', 'YWxpY2U'):
                with self.assertRaises(FileNotFoundError):
                    dispatch_episode(*args)
                directory = Path(RenderKey.allocate('demo', 'EP001').directory('drama'))
                folder = templates / directory.relative_to('drama').parent
                folder.mkdir(parents=True)
                (folder / 'workflow.json').write_text(json.dumps({'1': {'class_type':'SaveVideo','inputs':{}}}))
                with self.assertRaises(FileNotFoundError):
                    dispatch_episode('demo', 'EP002', *args[2:])
            with bind_workspace(root / 'accounts', 'Ym9i'):
                with self.assertRaises(FileNotFoundError):
                    dispatch_episode(*args)
            api.assert_not_called()
            with bind_workspace(root / 'accounts', 'YWxpY2U'):
                api.return_value = {'prompt_id':'fixture'}
                result = dispatch_episode(*args)
                self.assertEqual(result['state'], 'acknowledged')
                self.assertEqual(set(result), {'taskId','state'})
                task = RenderKey('demo', 'EP001', result['taskId'])
                self.assertEqual(api.call_args.args[1]['prompt']['1']['inputs']['filename_prefix'],
                                 task.directory('drama') + '/clip-01')
                from cdzl_drama.render_dispatch import RenderBusy
                from cdzl_drama.render_checkpoint import mark_failed
                with self.assertRaises(RenderBusy):
                    dispatch_episode(*args)
                api.assert_called_once()
                # Only a terminal result permits a new explicit attempt.
                mark_failed(task, 'drama', args[-1], 'fixture')
                api.side_effect = TimeoutError()
                self.assertEqual(dispatch_episode(*args)['state'], 'unconfirmed')
                self.assertEqual(api.call_count, 2)
