"""
SQLite Novel Repository — 小说持久化
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

from .sqlite_connection import SQLiteConnection


class SQLiteNovelRepo:
    """小说 CRUD"""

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
        # 解析 JSON 字段
        for field in ("metadata",):
            if d.get(field) and isinstance(d[field], str):
                import json
                try:
                    d[field] = json.loads(d[field])
                except json.JSONDecodeError:
                    d[field] = {}
        return d

    def create(self, data: Dict) -> Dict:
        nid = self._uid()
        now = self._now()
        self._conn.execute(
            """INSERT INTO novels (id, title, description, stage, theme, genre,
            target_chapters, word_count_goal, current_word_count, metadata, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                nid,
                data.get("title", ""),
                data.get("description", ""),
                data.get("stage", "draft"),
                data.get("theme", ""),
                data.get("genre", ""),
                data.get("target_chapters", 0),
                data.get("word_count_goal", 0),
                data.get("current_word_count", 0),
                self._serialize(data.get("metadata", {})),
                now,
                now,
            ),
        )
        return self.get_by_id(nid)

    def get_by_id(self, novel_id: str) -> Optional[Dict]:
        row = self._conn.fetch_one("SELECT * FROM novels WHERE id = ?", (novel_id,))
        return self._row_to_dict(row)

    def list_all(self) -> List[Dict]:
        rows = self._conn.fetch_all(
            "SELECT * FROM novels ORDER BY updated_at DESC"
        )
        return [self._row_to_dict(r) for r in rows]

    def update(self, novel_id: str, data: Dict) -> Optional[Dict]:
        existing = self.get_by_id(novel_id)
        if not existing:
            return None
        merged = {**existing, **data, "updated_at": self._now()}
        self._conn.execute(
            """UPDATE novels SET title=?, description=?, stage=?, theme=?, genre=?,
            target_chapters=?, word_count_goal=?, current_word_count=?, metadata=?, updated_at=?
            WHERE id=?""",
            (
                merged.get("title", ""),
                merged.get("description", ""),
                merged.get("stage", "draft"),
                merged.get("theme", ""),
                merged.get("genre", ""),
                merged.get("target_chapters", 0),
                merged.get("word_count_goal", 0),
                merged.get("current_word_count", 0),
                self._serialize(merged.get("metadata", {})),
                merged["updated_at"],
                novel_id,
            ),
        )
        return self.get_by_id(novel_id)

    def delete(self, novel_id: str) -> bool:
        existing = self.get_by_id(novel_id)
        if not existing:
            return False
        self._conn.execute("DELETE FROM novels WHERE id = ?", (novel_id,))
        return True

    def count(self) -> int:
        row = self._conn.fetch_one("SELECT COUNT(*) as cnt FROM novels")
        return row["cnt"] if row else 0

    def _serialize(self, data: Any) -> str:
        import json
        return json.dumps(data, ensure_ascii=False, default=str)
