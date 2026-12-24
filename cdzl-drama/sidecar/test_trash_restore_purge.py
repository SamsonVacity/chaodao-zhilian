"""回收站恢复 / 彻底删除 / 清空的端到端路由测试（只用一次性临时目录）。"""
import http.client
import json
import secrets
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

from cdzl_drama.config import config
from cdzl_drama.server import Handler
from cdzl_drama.stages import BY_ID


class TrashRestorePurgeRoutes(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        base = Path(self.tmp.name).resolve()
        self.accounts = base / 'accounts'
        self.key = secrets.token_urlsafe(32)
        self.alice = 'YWxpY2U'
        self.bob = 'Ym9i'
        self.patcher = patch.object(config, 'data_root', base / 'legacy')
        self.patcher.start()
        self.ws_patch = patch.object(Handler, 'workspace_base', self.accounts)
        self.ws_patch.start()
        self.key_patch = patch.object(Handler, 'workspace_service_key', self.key)
        self.key_patch.start()
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.worker = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.worker.start()

        self.alice_root = self.accounts / __import__('hashlib').sha256(b'alice').hexdigest()
        self._make_project(self.alice_root, 'p1', '测试剧')

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.worker.join(timeout=3)
        self.key_patch.stop()
        self.ws_patch.stop()
        self.patcher.stop()
        self.tmp.cleanup()

    def _make_project(self, root: Path, pid: str, title: str) -> Path:
        p = root / 'projects' / pid
        (p / '剧集' / 'EP001').mkdir(parents=True, exist_ok=True)
        (p / 'short-drama.json').write_text(json.dumps({'title': title}), encoding='utf-8')
        (p / '.cdzl-drama.json').write_text(
            json.dumps({'id': pid, 'title': title, 'brief': {'episode_count': '100'}, 'episodes': {}}),
            encoding='utf-8',
        )
        (p / '剧集' / 'EP001' / '剧本.md').write_text('hello script', encoding='utf-8')
        return p

    def call(self, owner, path, method='GET', payload=None, expected=200):
        conn = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=10)
        headers = {
            'X-CDZL-Service-Key': self.key,
            'X-CDZL-Owner': owner,
            'Content-Type': 'application/json',
        }
        body = json.dumps(payload) if payload is not None else None
        try:
            conn.request(method, path, body=body, headers=headers)
            resp = conn.getresponse()
            raw = resp.read()
            self.assertEqual(resp.status, expected, (method, path, resp.status, raw[:300]))
            return json.loads(raw) if raw else {}
        finally:
            conn.close()

    def trash_names(self, owner=None):
        return [t['name'] for t in self.call(owner or self.alice, '/api/trash')['trash']]

    def test_project_restore_and_overwrite_backup(self):
        self.call(self.alice, '/api/projects/p1', 'DELETE', {'confirm': True})
        items = self.call(self.alice, '/api/trash')['trash']
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]['kind'], 'project')
        self.assertEqual(items[0]['title'], '测试剧')
        self.assertTrue(items[0]['restorable'])
        name = items[0]['name']

        # Bob 看不到也恢复不了 Alice 的回收项
        self.assertEqual(self.trash_names(self.bob), [])
        self.call(self.bob, f'/api/trash/{name}/restore', 'POST', {}, expected=404)
        self.assertTrue(self.trash_names(self.alice))

        # 原 ID 项目又建了一个 → 冲突 409 → overwrite 后旧项目进回收站备份
        self._make_project(self.alice_root, 'p1', '后来新建的同名ID')
        self.call(self.alice, f'/api/trash/{name}/restore', 'POST', {}, expected=409)
        res = self.call(self.alice, f'/api/trash/{name}/restore', 'POST', {'overwrite': True})
        self.assertTrue(res['restored'])
        meta = json.loads((self.alice_root / 'projects' / 'p1' / '.cdzl-drama.json').read_text(encoding='utf-8'))
        self.assertEqual(meta['title'], '测试剧')
        remaining = self.call(self.alice, '/api/trash')['trash']
        self.assertEqual(len(remaining), 1)
        self.assertEqual(remaining[0]['title'], '后来新建的同名ID')

    def test_episode_and_doc_restore_overwrite_purge_and_empty(self):
        # 删单篇文档：文件型条目必须在清单里出现
        self.call(self.alice, '/api/projects/p1/doc/write?ep=EP001', 'DELETE')
        items = self.call(self.alice, '/api/trash')['trash']
        self.assertEqual(len(items), 1, '单篇文档文件应出现在回收站')
        doc_item = items[0]
        self.assertEqual(doc_item['kind'], 'doc')
        self.assertEqual(doc_item['files'], 1)
        self.assertEqual(doc_item['stage_name'], BY_ID['write'].name)

        # 恢复文档：冲突 409 → 覆盖恢复后原文档进回收站备份
        doc_path = self.alice_root / 'projects' / 'p1' / '剧集' / 'EP001' / '剧本.md'
        doc_path.write_text('brand new script', encoding='utf-8')
        self.call(self.alice, f"/api/trash/{doc_item['name']}/restore", 'POST', {}, expected=409)
        self.assertEqual(doc_path.read_text(encoding='utf-8'), 'brand new script')
        self.call(self.alice, f"/api/trash/{doc_item['name']}/restore", 'POST', {'overwrite': True})
        self.assertEqual(doc_path.read_text(encoding='utf-8'), 'hello script')
        meta = json.loads((self.alice_root / 'projects' / 'p1' / '.cdzl-drama.json').read_text(encoding='utf-8'))
        self.assertEqual(meta['episodes']['EP001']['write']['status'], 'draft')
        # 备份项还是 doc 类型，且可恢复
        after_doc = self.call(self.alice, '/api/trash')['trash']
        self.assertEqual(len(after_doc), 1)
        self.assertEqual(after_doc[0]['kind'], 'doc')
        self.assertEqual(after_doc[0]['stage'], 'write')

        # 删整集再恢复（覆盖备份保留）
        self.call(self.alice, '/api/projects/p1/episodes/EP001', 'DELETE')
        self._make_project_ep_only = self.alice_root / 'projects' / 'p1' / '剧集' / 'EP001'
        self._make_project_ep_only.mkdir(parents=True, exist_ok=True)
        (self._make_project_ep_only / '剧本.md').write_text('placeholder', encoding='utf-8')
        ep_items = [t for t in self.call(self.alice, '/api/trash')['trash'] if t['kind'] == 'episode']
        self.assertEqual(len(ep_items), 1)
        ep_name = ep_items[0]['name']
        self.call(self.alice, f'/api/trash/{ep_name}/restore', 'POST', {}, expected=409)
        self.call(self.alice, f'/api/trash/{ep_name}/restore', 'POST', {'overwrite': True})
        self.assertEqual(doc_path.read_text(encoding='utf-8'), 'hello script')

        # 路径穿越与非法名直接拒绝
        self.call(self.alice, '/api/trash/..%2F..%2Fprojects%2Fp1/restore', 'POST', {}, expected=400)
        self.call(self.alice, '/api/trash/nonexistent/restore', 'POST', {}, expected=404)

        # 彻底删除必须 confirm=true，删除后磁盘也没了
        one = self.call(self.alice, '/api/trash')['trash'][0]
        self.call(self.alice, f"/api/trash/{one['name']}", 'DELETE', {}, expected=400)
        trash_root = self.alice_root / 'trash'
        self.assertTrue((trash_root / one['name']).exists())
        self.call(self.alice, f"/api/trash/{one['name']}", 'DELETE', {'confirm': True})
        self.assertFalse((trash_root / one['name']).exists())

        # 清空回收站只清当前账号
        self.call(self.alice, '/api/trash/empty', 'POST', {'confirm': False}, expected=400)
        res = self.call(self.alice, '/api/trash/empty', 'POST', {'confirm': True})
        self.assertTrue(res['ok'])
        self.assertGreaterEqual(res['purged'], 1)
        self.assertEqual(self.call(self.alice, '/api/trash')['trash'], [])


if __name__ == '__main__':
    unittest.main()
