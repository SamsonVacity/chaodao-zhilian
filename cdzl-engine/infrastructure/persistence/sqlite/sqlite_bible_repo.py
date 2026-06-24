"""
SQLite Bible Repository — 角色/地点/世界设定持久化
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

from .sqlite_connection import SQLiteConnection


class SQLiteBibleRepo:
    """Bible (角色/地点/世界设定) CRUD"""

    def __init__(self, connection: SQLiteConnection):
        self._conn = connection

    def _now(self) -> str:
        return datetime.utcnow().isoformat()

    def _uid(self) -> str:
        return str(uuid.uuid4())

    def _row_to_dict(self, row, json_fields: List[str] = None) -> Optional[Dict]:
        if not row:
            return None
        d = dict(row)
        for field in (json_fields or []):
            if d.get(field) and isinstance(d[field], str):
                import json
                try:
                    d[field] = json.loads(d[field])
                except json.JSONDecodeError:
                    d[field] = [] if "traits" in field or "features" in field else {}
        return d

    def _serialize(self, data: Any) -> str:
        import json
        return json.dumps(data, ensure_ascii=False, default=str)

    # ─────────── Characters ───────────

    def create_character(self, data: Dict) -> Dict:
        cid = self._uid()
        now = self._now()
        self._conn.execute(
            """INSERT INTO characters (id, novel_id, name, role, description, traits,
            relationships, chapter_introduced, status, metadata, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                cid, data["novel_id"], data.get("name", ""), data.get("role", "supporting"),
                data.get("description", ""), self._serialize(data.get("traits", [])),
                self._serialize(data.get("relationships", {})),
                data.get("chapter_introduced", 0), data.get("status", "alive"),
                self._serialize(data.get("metadata", {})), now, now,
            ),
        )
        return self.get_character(cid)

    def get_character(self, char_id: str) -> Optional[Dict]:
        row = self._conn.fetch_one("SELECT * FROM characters WHERE id = ?", (char_id,))
        return self._row_to_dict(row, ["traits", "relationships", "metadata"])

    def list_characters(self, novel_id: str) -> List[Dict]:
        rows = self._conn.fetch_all(
            "SELECT * FROM characters WHERE novel_id = ? ORDER BY name",
            (novel_id,),
        )
        return [self._row_to_dict(r, ["traits", "relationships", "metadata"]) for r in rows]

    def update_character(self, char_id: str, data: Dict) -> Optional[Dict]:
        existing = self.get_character(char_id)
        if not existing:
            return None
        merged = {**existing, **data, "updated_at": self._now()}
        self._conn.execute(
            """UPDATE characters SET name=?, role=?, description=?, traits=?,
            relationships=?, chapter_introduced=?, status=?, metadata=?, updated_at=?
            WHERE id=?""",
            (
                merged.get("name", ""), merged.get("role", "supporting"),
                merged.get("description", ""), self._serialize(merged.get("traits", [])),
                self._serialize(merged.get("relationships", {})),
                merged.get("chapter_introduced", 0), merged.get("status", "alive"),
                self._serialize(merged.get("metadata", {})), merged["updated_at"], char_id,
            ),
        )
        return self.get_character(char_id)

    def delete_character(self, char_id: str) -> bool:
        if not self.get_character(char_id):
            return False
        self._conn.execute("DELETE FROM characters WHERE id = ?", (char_id,))
        return True

    # ─────────── Locations ───────────

    def create_location(self, data: Dict) -> Dict:
        lid = self._uid()
        now = self._now()
        self._conn.execute(
            """INSERT INTO locations (id, novel_id, name, type, description, features,
            chapter_introduced, metadata, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                lid, data["novel_id"], data.get("name", ""), data.get("type", "general"),
                data.get("description", ""), self._serialize(data.get("features", [])),
                data.get("chapter_introduced", 0),
                self._serialize(data.get("metadata", {})), now, now,
            ),
        )
        return self.get_location(lid)

    def get_location(self, loc_id: str) -> Optional[Dict]:
        row = self._conn.fetch_one("SELECT * FROM locations WHERE id = ?", (loc_id,))
        return self._row_to_dict(row, ["features", "metadata"])

    def list_locations(self, novel_id: str) -> List[Dict]:
        rows = self._conn.fetch_all(
            "SELECT * FROM locations WHERE novel_id = ? ORDER BY name", (novel_id,)
        )
        return [self._row_to_dict(r, ["features", "metadata"]) for r in rows]

    def update_location(self, loc_id: str, data: Dict) -> Optional[Dict]:
        existing = self.get_location(loc_id)
        if not existing:
            return None
        merged = {**existing, **data, "updated_at": self._now()}
        self._conn.execute(
            """UPDATE locations SET name=?, type=?, description=?, features=?,
            chapter_introduced=?, metadata=?, updated_at=?
            WHERE id=?""",
            (
                merged.get("name", ""), merged.get("type", "general"),
                merged.get("description", ""), self._serialize(merged.get("features", [])),
                merged.get("chapter_introduced", 0),
                self._serialize(merged.get("metadata", {})), merged["updated_at"], loc_id,
            ),
        )
        return self.get_location(loc_id)

    def delete_location(self, loc_id: str) -> bool:
        if not self.get_location(loc_id):
            return False
        self._conn.execute("DELETE FROM locations WHERE id = ?", (loc_id,))
        return True

    # ─────────── World Settings ───────────

    def set_world_setting(self, novel_id: str, category: str, key: str, value: str, chapter: int = 0) -> Dict:
        wid = self._uid()
        now = self._now()
        self._conn.execute(
            """INSERT INTO world_settings (id, novel_id, category, key, value,
            chapter_established, metadata, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (wid, novel_id, category, key, value, chapter, "{}", now, now),
        )
        return self.get_world_setting(wid)

    def get_world_setting(self, ws_id: str) -> Optional[Dict]:
        row = self._conn.fetch_one("SELECT * FROM world_settings WHERE id = ?", (ws_id,))
        return self._row_to_dict(row)

    def list_world_settings(self, novel_id: str) -> List[Dict]:
        rows = self._conn.fetch_all(
            "SELECT * FROM world_settings WHERE novel_id = ? ORDER BY category, key",
            (novel_id,),
        )
        return [self._row_to_dict(r) for r in rows]

    def delete_world_setting(self, ws_id: str) -> bool:
        if not self.get_world_setting(ws_id):
            return False
        self._conn.execute("DELETE FROM world_settings WHERE id = ?", (ws_id,))
        return True

    # ─────────── Bible Summary ───────────

    def get_bible_summary(self, novel_id: str) -> Dict:
        """获取圣经统计摘要"""
        char_count = self._conn.fetch_one(
            "SELECT COUNT(*) as cnt FROM characters WHERE novel_id = ?", (novel_id,)
        )
        loc_count = self._conn.fetch_one(
            "SELECT COUNT(*) as cnt FROM locations WHERE novel_id = ?", (novel_id,)
        )
        ws_count = self._conn.fetch_one(
            "SELECT COUNT(*) as cnt FROM world_settings WHERE novel_id = ?", (novel_id,)
        )
        return {
            "novel_id": novel_id,
            "characters": char_count["cnt"] if char_count else 0,
            "locations": loc_count["cnt"] if loc_count else 0,
            "world_settings": ws_count["cnt"] if ws_count else 0,
        }
