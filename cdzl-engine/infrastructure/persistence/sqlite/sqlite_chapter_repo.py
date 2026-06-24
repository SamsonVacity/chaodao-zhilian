"""
SQLite Chapter Repository — 章节持久化
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

from .sqlite_connection import SQLiteConnection


class SQLiteChapterRepo:
    """章节 CRUD"""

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
        for field in ("style_profile", "tension_data", "metadata"):
            if d.get(field) and isinstance(d[field], str):
                import json
                try:
                    d[field] = json.loads(d[field])
                except json.JSONDecodeError:
                    d[field] = {}
        return d

    def _serialize(self, data: Any) -> str:
        import json
        return json.dumps(data, ensure_ascii=False, default=str)

    def create(self, data: Dict) -> Dict:
        cid = self._uid()
        now = self._now()
        self._conn.execute(
            """INSERT INTO chapters (id, novel_id, number, title, content, word_count,
            status, summary, style_profile, tension_data, metadata, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                cid,
                data["novel_id"],
                data.get("number", 0),
                data.get("title", ""),
                data.get("content", ""),
                data.get("word_count", 0),
                data.get("status", "draft"),
                data.get("summary", ""),
                self._serialize(data.get("style_profile", {})),
                self._serialize(data.get("tension_data", {})),
                self._serialize(data.get("metadata", {})),
                now,
                now,
            ),
        )
        return self.get_by_id(cid)

    def get_by_id(self, chapter_id: str) -> Optional[Dict]:
        row = self._conn.fetch_one("SELECT * FROM chapters WHERE id = ?", (chapter_id,))
        return self._row_to_dict(row)

    def get_by_number(self, novel_id: str, number: int) -> Optional[Dict]:
        row = self._conn.fetch_one(
            "SELECT * FROM chapters WHERE novel_id = ? AND number = ?",
            (novel_id, number),
        )
        return self._row_to_dict(row)

    def list_by_novel(self, novel_id: str) -> List[Dict]:
        rows = self._conn.fetch_all(
            "SELECT * FROM chapters WHERE novel_id = ? ORDER BY number",
            (novel_id,),
        )
        return [self._row_to_dict(r) for r in rows]

    def update(self, chapter_id: str, data: Dict) -> Optional[Dict]:
        existing = self.get_by_id(chapter_id)
        if not existing:
            return None
        merged = {**existing, **data, "updated_at": self._now()}
        self._conn.execute(
            """UPDATE chapters SET title=?, content=?, word_count=?, status=?,
            summary=?, style_profile=?, tension_data=?, metadata=?, updated_at=?
            WHERE id=?""",
            (
                merged.get("title", ""),
                merged.get("content", ""),
                merged.get("word_count", 0),
                merged.get("status", "draft"),
                merged.get("summary", ""),
                self._serialize(merged.get("style_profile", {})),
                self._serialize(merged.get("tension_data", {})),
                self._serialize(merged.get("metadata", {})),
                merged["updated_at"],
                chapter_id,
            ),
        )
        return self.get_by_id(chapter_id)

    def delete(self, chapter_id: str) -> bool:
        if not self.get_by_id(chapter_id):
            return False
        self._conn.execute("DELETE FROM chapters WHERE id = ?", (chapter_id,))
        return True

    def count_by_novel(self, novel_id: str) -> int:
        row = self._conn.fetch_one(
            "SELECT COUNT(*) as cnt FROM chapters WHERE novel_id = ?", (novel_id,)
        )
        return row["cnt"] if row else 0

    def total_word_count(self, novel_id: str) -> int:
        row = self._conn.fetch_one(
            "SELECT COALESCE(SUM(word_count), 0) as total FROM chapters WHERE novel_id = ?",
            (novel_id,),
        )
        return row["total"] if row else 0
