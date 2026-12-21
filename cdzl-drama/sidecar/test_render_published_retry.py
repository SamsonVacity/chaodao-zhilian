"""A registered receipt releases only its own job, preserving earlier media."""
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
import json

from cdzl_drama.output_key import RenderKey
from cdzl_drama.project import META_STEM, Project
from cdzl_drama.render_adapter import RenderSubmission
from cdzl_drama.render_catalog import list_videos
from cdzl_drama.render_dispatch import RenderBusy, dispatch_episode
from cdzl_drama.render_manifest import resolve_video
from cdzl_drama.render_pending import pending_jobs
from cdzl_drama.workspace_scope import bind_workspace


class PublishedRetry(TestCase):
    def test_two_successful_batches_then_unconfirmed_job_keep_older_downloads(self):
        with TemporaryDirectory() as tmp, patch.object(Project, 'episodes', return_value=['EP001']), \
                patch.object(RenderSubmission, '_request') as api:
            root = Path(tmp).resolve()
            templates = root / 'approved'
            args = ('demo', 'EP001', templates, 'drama', 'http://example.invalid')
            with bind_workspace(root / 'accounts', 'YWxpY2U') as ws:
                project = ws.projects / 'demo'
                project.mkdir(parents=True)
                (project / (META_STEM + '.json')).write_text('{}', encoding='utf8')
                directory = Path(RenderKey.allocate('demo', 'EP001').directory('drama'))
                folder = templates / directory.relative_to('drama').parent
                folder.mkdir(parents=True)
                (folder / 'workflow.json').write_text(json.dumps({'1': {'class_type':'SaveVideo','inputs':{}}}))
                completed = []
                for prompt in ('first', 'second'):
                    api.return_value = {'prompt_id': prompt}
                    ack = dispatch_episode(*args)
                    key = RenderKey('demo', 'EP001', ack['taskId'])
                    with self.assertRaises(RenderBusy):
                        dispatch_episode(*args)
                    entry = {'filename':'clip-01_00001_.mp4', 'subfolder':key.directory('drama'), 'type':'output'}
                    api.return_value = {prompt:{'status':{'completed':True,'status_str':'success'},
                                                'outputs':{'1':{'videos':[entry]}}}}
                    self.assertEqual(RenderSubmission.resume(key, 'drama', args[-1]).collect()['state'], 'registered')
                    completed.append((key, entry))
                self.assertNotEqual(completed[0][0].task_id, completed[1][0].task_id)
                api.side_effect = TimeoutError()
                uncertain = dispatch_episode(*args)
                self.assertEqual(uncertain['state'], 'unconfirmed')
            with bind_workspace(root / 'accounts', 'YWxpY2U'):
                items = list_videos('demo', 'EP001', 'drama')['items']
                published = {v['taskId'] for v in items}
                self.assertEqual(published, {k.task_id for k, _ in completed})
                listing = pending_jobs('demo', 'EP001', 'drama', args[-1], published)
                self.assertEqual(listing['jobs'], [uncertain])
                with self.assertRaises(RenderBusy):
                    dispatch_episode(*args)
                for key, entry in completed:
                    self.assertEqual(resolve_video(key, 'drama', entry['filename']), entry)
                self.assertEqual([c.args[0] for c in api.call_args_list],
                                 ['/prompt','/history/first','/prompt','/history/second','/prompt'])
