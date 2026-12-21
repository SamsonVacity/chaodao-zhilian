"""Exercise real project loading and saving after request scopes have ended."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from cdzl_drama.project import META_STEM, Project, trash_dir
from cdzl_drama.workspace_scope import bind_job, bind_workspace


class ProjectJobScope(unittest.TestCase):
    def test_queued_project_updates_remain_personal(self):
        def update(title):
            project = Project.load('same')
            project.meta['title'] = title
            project.save()
            return project.path, trash_dir()

        with TemporaryDirectory() as temp, ThreadPoolExecutor(max_workers=1) as pool:
            jobs = []
            base = Path(temp)
            for owner in ('YWxpY2U', 'Ym9i'):
                with bind_workspace(base, owner) as workspace:
                    directory = workspace.projects / 'same'
                    directory.mkdir(parents=True)
                    (directory / (META_STEM + '.json')).write_text('{}', encoding='utf8')
                    jobs.append((workspace, owner, bind_job(update)))

            for workspace, owner, job in reversed(jobs):
                paths = pool.submit(job, owner).result(timeout=5)
                self.assertEqual(paths, (workspace.projects / 'same', workspace.trash))
                with self.assertRaises(PermissionError):
                    pool.submit(Project.load, 'same').result(timeout=5)
            for _, owner, _ in jobs:
                with bind_workspace(base, owner):
                    self.assertEqual(Project.load('same').meta['title'], owner)
