import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from cdzl_drama.output_key import RenderKey
from cdzl_drama.project import Project, META_STEM
from cdzl_drama.render_preflight import template_status
from cdzl_drama.workspace_scope import bind_workspace


class PreflightTests(TestCase):
    def test_inspection_does_not_submit_or_publish(self):
        with TemporaryDirectory() as tmp, patch.object(Project, 'episodes', return_value=['EP001']), \
                patch('cdzl_drama.render_adapter.urlopen') as remote:
            base = Path(tmp).resolve()
            accounts, templates = base / 'accounts', base / 'templates'
            templates.mkdir()
            def status(root=templates):
                return template_status('demo', 'EP001', str(root), 'drama', 'http://example.invalid')
            for owner in ('YWxpY2U', 'Ym9i'):
                with bind_workspace(accounts, owner) as ws:
                    project = ws.projects / 'demo'
                    project.mkdir(parents=True)
                    (project / (META_STEM + '.json')).write_text('{}', encoding='utf8')
            with bind_workspace(accounts, 'YWxpY2U') as ws:
                self.assertEqual(status(''), 'disabled')
                self.assertEqual(status(), 'missing')
                self.assertEqual(status(accounts), 'incompatible')
                self.assertEqual(status(base), 'incompatible')
                rel = Path(RenderKey.allocate('demo', 'EP001').directory('drama')).relative_to('drama').parent
                template = templates / rel / 'workflow.json'
                template.parent.mkdir(parents=True)
                for graph in [{}, {'1': {'inputs': {}}}, {'1': {'class_type':'VHS_VideoCombine','inputs':{'save_output':False}}}]:
                    template.write_text(json.dumps(graph), encoding='utf8')
                    self.assertEqual(status(), 'incompatible')
                template.write_text(json.dumps({'1': {'class_type':'SaveVideo','inputs':{}},
                                                '2': {'class_type':'VHS_VideoCombine','inputs':{'save_output':True}}}), encoding='utf8')
                before = template.read_bytes()
                self.assertEqual(status(), 'compatible')
                self.assertEqual(template.read_bytes(), before)
                self.assertEqual(len(list((ws.projects / 'demo').iterdir())), 1)
            with bind_workspace(accounts, 'Ym9i'):
                self.assertEqual(status(), 'missing')
            remote.assert_not_called()
