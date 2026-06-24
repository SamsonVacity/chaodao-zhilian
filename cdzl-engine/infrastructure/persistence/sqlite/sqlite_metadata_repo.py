"""
SQLite Metadata Repository — 应用状态 / 生成日志持久化
"""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

from .sqlite_connection import SQLiteConnection


class SQLiteMetadataRepo:
    """应用级元数据：状态、配置、日志"""

    def __init__(self, connection: SQLiteConnection):
        self._conn = connection

    def _now(self) -> str:
        return datetime.utcnow().isoformat()

    def _uid(self) -> str:
        return str(uuid.uuid4())

    # ─────────── App State ───────────

    def get_state(self, key: str) -> Optional[str]:
        """获取应用状态值"""
        row = self._conn.fetch_one(
            "SELECT value FROM app_state WHERE key = ?", (key,)
        )
        return row["value"] if row else None

    def set_state(self, key: str, value: str) -> None:
        """设置应用状态"""
        self._conn.execute(
            "INSERT OR REPLACE INTO app_state (key, value, updated_at) VALUES (?, ?, ?)",
            (key, value, self._now()),
        )

    def get_all_state(self) -> Dict[str, str]:
        """获取所有应用状态"""
        rows = self._conn.fetch_all("SELECT key, value FROM app_state")
        return {r["key"]: r["value"] for r in rows}

    def delete_state(self, key: str) -> bool:
        """删除应用状态"""
        self._conn.execute("DELETE FROM app_state WHERE key = ?", (key,))
        return True

    # ─────────── Generation Log ───────────

    def log_generation(self, data: Dict) -> Dict:
        """记录生成日志"""
        log_id = self._uid()
        now = self._now()
        self._conn.execute(
            """INSERT INTO generation_log (id, novel_id, chapter_number, provider, model,
            prompt_tokens, completion_tokens, duration_ms, status, error, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                log_id, data.get("novel_id", ""), data.get("chapter_number", 0),
                data.get("provider", ""), data.get("model", ""),
                data.get("prompt_tokens", 0), data.get("completion_tokens", 0),
                data.get("duration_ms", 0), data.get("status", "success"),
                data.get("error"), now,
            ),
        )
        return self.get_generation_log(log_id)

    def get_generation_log(self, log_id: str) -> Optional[Dict]:
        row = self._conn.fetch_one("SELECT * FROM generation_log WHERE id = ?", (log_id,))
        return dict(row) if row else None

    def list_generation_logs(
        self, novel_id: str, limit: int = 50
    ) -> List[Dict]:
        """获取生成日志"""
        rows = self._conn.fetch_all(
            "SELECT * FROM generation_log WHERE novel_id = ? ORDER BY created_at DESC LIMIT ?",
            (novel_id, limit),
        )
        return [dict(r) for r in rows]

    def get_generation_stats(self, novel_id: str) -> Dict:
        """生成统计"""
        row = self._conn.fetch_one(
            """SELECT
                COUNT(*) as total_calls,
                COALESCE(SUM(prompt_tokens), 0) as total_prompt_tokens,
                COALESCE(SUM(completion_tokens), 0) as total_completion_tokens,
                COALESCE(AVG(duration_ms), 0) as avg_duration_ms,
                COALESCE(SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END), 0) as errors
            FROM generation_log WHERE novel_id = ?""",
            (novel_id,),
        )
        return dict(row) if row else {}

    # ─────────── Migration Helper ───────────

    def get_schema_version(self) -> int:
        """获取 schema 版本"""
        try:
            row = self._conn.fetch_one(
                "SELECT MAX(version) as v FROM schema_version"
            )
            return row["v"] if row and row["v"] is not None else 0
        except Exception:
            return 0
