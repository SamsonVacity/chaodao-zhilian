"""
SQLite Planning Repository — 规划节点/故事线/伏笔持久化
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

from .sqlite_connection import SQLiteConnection


class SQLitePlanningRepo:
    """Planning (节点/故事线/伏笔) CRUD"""

    def __init__(self, connection: SQLiteConnection):
        self._conn = connection

    def _now(self) -> str:
        return datetime.utcnow().isoformat()

    def _uid(self) -> str:
        return str(uuid.uuid4())

    def _row_to_dict(self, row) -> Optional[Dict]:
        if not row:
            return None
        d = dict(row)
        if d.get("metadata") and isinstance(d["metadata"], str):
            import json
            try:
                d["metadata"] = json.loads(d["metadata"])
            except json.JSONDecodeError:
                d["metadata"] = {}
        return d

    def _serialize(self, data: Any) -> str:
        import json
        return json.dumps(data, ensure_ascii=False, default=str)

    # ─────────── Story Nodes ───────────

    def create_node(self, data: Dict) -> Dict:
        nid = self._uid()
        now = self._now()
        self._conn.execute(
            """INSERT INTO story_nodes (id, novel_id, parent_id, title, type, level,
            chapter_number, position, status, summary, metadata, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                nid, data["novel_id"], data.get("parent_id"), data.get("title", ""),
                data.get("type", "scene"), data.get("level", 0),
                data.get("chapter_number"), data.get("position", 0),
                data.get("status", "planned"), data.get("summary", ""),
                self._serialize(data.get("metadata", {})), now, now,
            ),
        )
        return self.get_node(nid)

    def get_node(self, node_id: str) -> Optional[Dict]:
        row = self._conn.fetch_one("SELECT * FROM story_nodes WHERE id = ?", (node_id,))
        return self._row_to_dict(row)

    def list_nodes(self, novel_id: str) -> List[Dict]:
        rows = self._conn.fetch_all(
            "SELECT * FROM story_nodes WHERE novel_id = ? ORDER BY level, position",
            (novel_id,),
        )
        return [self._row_to_dict(r) for r in rows]

    def update_node(self, node_id: str, data: Dict) -> Optional[Dict]:
        existing = self.get_node(node_id)
        if not existing:
            return None
        merged = {**existing, **data, "updated_at": self._now()}
        self._conn.execute(
            """UPDATE story_nodes SET parent_id=?, title=?, type=?, level=?,
            chapter_number=?, position=?, status=?, summary=?, metadata=?, updated_at=?
            WHERE id=?""",
            (
                merged.get("parent_id"), merged.get("title", ""),
                merged.get("type", "scene"), merged.get("level", 0),
                merged.get("chapter_number"), merged.get("position", 0),
                merged.get("status", "planned"), merged.get("summary", ""),
                self._serialize(merged.get("metadata", {})), merged["updated_at"], node_id,
            ),
        )
        return self.get_node(node_id)

    def delete_node(self, node_id: str) -> bool:
        if not self.get_node(node_id):
            return False
        self._conn.execute("DELETE FROM story_nodes WHERE id = ?", (node_id,))
        return True

    # ─────────── Storylines ───────────

    def create_storyline(self, data: Dict) -> Dict:
        sid = self._uid()
        now = self._now()
        self._conn.execute(
            """INSERT INTO storylines (id, novel_id, name, type, status, description,
            start_chapter, end_chapter, metadata, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                sid, data["novel_id"], data.get("name", ""), data.get("type", "main"),
                data.get("status", "active"), data.get("description", ""),
                data.get("start_chapter", 0), data.get("end_chapter"),
                self._serialize(data.get("metadata", {})), now, now,
            ),
        )
        return self.get_storyline(sid)

    def get_storyline(self, storyline_id: str) -> Optional[Dict]:
        row = self._conn.fetch_one("SELECT * FROM storylines WHERE id = ?", (storyline_id,))
        return self._row_to_dict(row)

    def list_storylines(self, novel_id: str) -> List[Dict]:
        rows = self._conn.fetch_all(
            "SELECT * FROM storylines WHERE novel_id = ? ORDER BY name", (novel_id,)
        )
        return [self._row_to_dict(r) for r in rows]

    def update_storyline(self, storyline_id: str, data: Dict) -> Optional[Dict]:
        existing = self.get_storyline(storyline_id)
        if not existing:
            return None
        merged = {**existing, **data, "updated_at": self._now()}
        self._conn.execute(
            """UPDATE storylines SET name=?, type=?, status=?, description=?,
            start_chapter=?, end_chapter=?, metadata=?, updated_at=?
            WHERE id=?""",
            (
                merged.get("name", ""), merged.get("type", "main"),
                merged.get("status", "active"), merged.get("description", ""),
                merged.get("start_chapter", 0), merged.get("end_chapter"),
                self._serialize(merged.get("metadata", {})), merged["updated_at"], storyline_id,
            ),
        )
        return self.get_storyline(storyline_id)

    def delete_storyline(self, storyline_id: str) -> bool:
        if not self.get_storyline(storyline_id):
            return False
        self._conn.execute("DELETE FROM storylines WHERE id = ?", (storyline_id,))
        return True

    # ─────────── Foreshadows ───────────

    def create_foreshadow(self, data: Dict) -> Dict:
        fid = self._uid()
        now = self._now()
        self._conn.execute(
            """INSERT INTO foreshadows (id, novel_id, description, planted_chapter,
            resolved_chapter, status, metadata, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                fid, data["novel_id"], data.get("description", ""),
                data.get("planted_chapter", 0), data.get("resolved_chapter"),
                data.get("status", "planted"), self._serialize(data.get("metadata", {})), now, now,
            ),
        )
        return self.get_foreshadow(fid)

    def get_foreshadow(self, foreshadow_id: str) -> Optional[Dict]:
        row = self._conn.fetch_one("SELECT * FROM foreshadows WHERE id = ?", (foreshadow_id,))
        return self._row_to_dict(row)

    def list_foreshadows(self, novel_id: str) -> List[Dict]:
        rows = self._conn.fetch_all(
            "SELECT * FROM foreshadows WHERE novel_id = ? ORDER BY planted_chapter",
            (novel_id,),
        )
        return [self._row_to_dict(r) for r in rows]

    def update_foreshadow(self, foreshadow_id: str, data: Dict) -> Optional[Dict]:
        existing = self.get_foreshadow(foreshadow_id)
        if not existing:
            return None
        merged = {**existing, **data, "updated_at": self._now()}
        self._conn.execute(
            """UPDATE foreshadows SET description=?, planted_chapter=?, resolved_chapter=?,
            status=?, metadata=?, updated_at=?
            WHERE id=?""",
            (
                merged.get("description", ""), merged.get("planted_chapter", 0),
                merged.get("resolved_chapter"), merged.get("status", "planted"),
                self._serialize(merged.get("metadata", {})), merged["updated_at"], foreshadow_id,
            ),
        )
        return self.get_foreshadow(foreshadow_id)

    def delete_foreshadow(self, foreshadow_id: str) -> bool:
        if not self.get_foreshadow(foreshadow_id):
            return False
        self._conn.execute("DELETE FROM foreshadows WHERE id = ?", (foreshadow_id,))
        return True

    def get_unresolved_foreshadows(self, novel_id: str) -> List[Dict]:
        rows = self._conn.fetch_all(
            "SELECT * FROM foreshadows WHERE novel_id = ? AND status = 'planted' ORDER BY planted_chapter",
            (novel_id,),
        )
        return [self._row_to_dict(r) for r in rows]
