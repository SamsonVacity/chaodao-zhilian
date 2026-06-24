"""
SQLite 迁移 — Schema 版本管理与迁移
"""
from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Callable, List, Optional

from .sqlite_connection import SQLiteConnection

logger = logging.getLogger(__name__)


@dataclass
class MigrationStep:
    """迁移步骤"""
    version: int
    name: str
    up_sql: str
    down_sql: str = ""


class SQLiteMigration:
    """SQLite Schema 迁移管理"""

    # 版本表 DDL
    VERSION_TABLE = "schema_version"
    VERSION_DDL = f"""
    CREATE TABLE IF NOT EXISTS {VERSION_TABLE} (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
    )
    """

    def __init__(self, connection: SQLiteConnection):
        self._conn = connection
        self._steps: List[MigrationStep] = []

    def register(self, version: int, name: str, up_sql: str, down_sql: str = "") -> None:
        """注册迁移步骤"""
        self._steps.append(MigrationStep(version=version, name=name, up_sql=up_sql, down_sql=down_sql))
        self._steps.sort(key=lambda s: s.version)

    def current_version(self) -> int:
        """获取当前 Schema 版本"""
        try:
            row = self._conn.fetch_one(
                f"SELECT MAX(version) as v FROM {self.VERSION_TABLE}"
            )
            return row["v"] if row and row["v"] is not None else 0
        except Exception:
            return 0

    def migrate(self, target_version: Optional[int] = None) -> int:
        """执行迁移到目标版本（默认：最新）"""
        self._conn.execute(self.VERSION_DDL)
        current = self.current_version()

        if target_version is None and self._steps:
            target_version = self._steps[-1].version
        elif target_version is None:
            return current

        if target_version > current:
            return self._upgrade(current, target_version)
        elif target_version < current:
            return self._downgrade(current, target_version)
        return current

    def _upgrade(self, current: int, target: int) -> int:
        """升级"""
        for step in self._steps:
            if step.version <= current:
                continue
            if step.version > target:
                break
            logger.info(f"迁移 UP {step.version}: {step.name}")
            self._conn.executescript(step.up_sql)
            import datetime
            self._conn.execute(
                f"INSERT OR REPLACE INTO {self.VERSION_TABLE} (version, name, applied_at) VALUES (?, ?, ?)",
                (step.version, step.name, datetime.datetime.utcnow().isoformat()),
            )
            current = step.version
        return current

    def _downgrade(self, current: int, target: int) -> int:
        """降级"""
        for step in reversed(self._steps):
            if step.version > current:
                continue
            if step.version <= target:
                break
            if not step.down_sql:
                logger.warning(f"迁移 {step.version} 无 down SQL，跳过")
                continue
            logger.info(f"迁移 DOWN {step.version}: {step.name}")
            self._conn.executescript(step.down_sql)
            self._conn.execute(
                f"DELETE FROM {self.VERSION_TABLE} WHERE version = ?",
                (step.version,),
            )
            current = step.version - 1
        return current

    @classmethod
    def create_default(cls, connection: SQLiteConnection) -> "SQLiteMigration":
        """创建带默认 Schema 的迁移管理器"""
        migration = cls(connection)

        # V1: 初始化核心表
        migration.register(1, "init_core", up_sql="""
        CREATE TABLE IF NOT EXISTS novels (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL DEFAULT '',
            description TEXT DEFAULT '',
            stage TEXT DEFAULT 'draft',
            theme TEXT DEFAULT '',
            genre TEXT DEFAULT '',
            target_chapters INTEGER DEFAULT 0,
            word_count_goal INTEGER DEFAULT 0,
            current_word_count INTEGER DEFAULT 0,
            metadata TEXT DEFAULT '{}',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS chapters (
            id TEXT PRIMARY KEY,
            novel_id TEXT NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
            number INTEGER NOT NULL,
            title TEXT DEFAULT '',
            content TEXT DEFAULT '',
            word_count INTEGER DEFAULT 0,
            status TEXT DEFAULT 'draft',
            summary TEXT DEFAULT '',
            style_profile TEXT DEFAULT '{}',
            tension_data TEXT DEFAULT '{}',
            metadata TEXT DEFAULT '{}',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE(novel_id, number)
        );

        CREATE INDEX IF NOT EXISTS idx_chapters_novel ON chapters(novel_id, number);
        """, down_sql="DROP TABLE IF EXISTS chapters; DROP TABLE IF EXISTS novels;")

        # V2: Bible 表
        migration.register(2, "bible", up_sql="""
        CREATE TABLE IF NOT EXISTS characters (
            id TEXT PRIMARY KEY,
            novel_id TEXT NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            role TEXT DEFAULT 'supporting',
            description TEXT DEFAULT '',
            traits TEXT DEFAULT '[]',
            relationships TEXT DEFAULT '{}',
            chapter_introduced INTEGER DEFAULT 0,
            status TEXT DEFAULT 'alive',
            metadata TEXT DEFAULT '{}',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS locations (
            id TEXT PRIMARY KEY,
            novel_id TEXT NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            type TEXT DEFAULT 'general',
            description TEXT DEFAULT '',
            features TEXT DEFAULT '[]',
            chapter_introduced INTEGER DEFAULT 0,
            metadata TEXT DEFAULT '{}',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS world_settings (
            id TEXT PRIMARY KEY,
            novel_id TEXT NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
            category TEXT NOT NULL,
            key TEXT NOT NULL,
            value TEXT DEFAULT '',
            chapter_established INTEGER DEFAULT 0,
            metadata TEXT DEFAULT '{}',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        """, down_sql="DROP TABLE IF EXISTS world_settings; DROP TABLE IF EXISTS locations; DROP TABLE IF EXISTS characters;")

        # V3: Planning 表
        migration.register(3, "planning", up_sql="""
        CREATE TABLE IF NOT EXISTS story_nodes (
            id TEXT PRIMARY KEY,
            novel_id TEXT NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
            parent_id TEXT,
            title TEXT NOT NULL,
            type TEXT DEFAULT 'scene',
            level INTEGER DEFAULT 0,
            chapter_number INTEGER,
            position INTEGER DEFAULT 0,
            status TEXT DEFAULT 'planned',
            summary TEXT DEFAULT '',
            metadata TEXT DEFAULT '{}',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS storylines (
            id TEXT PRIMARY KEY,
            novel_id TEXT NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            type TEXT DEFAULT 'main',
            status TEXT DEFAULT 'active',
            description TEXT DEFAULT '',
            start_chapter INTEGER DEFAULT 0,
            end_chapter INTEGER,
            metadata TEXT DEFAULT '{}',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS foreshadows (
            id TEXT PRIMARY KEY,
            novel_id TEXT NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
            description TEXT NOT NULL,
            planted_chapter INTEGER DEFAULT 0,
            resolved_chapter INTEGER,
            status TEXT DEFAULT 'planted',
            metadata TEXT DEFAULT '{}',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        """, down_sql="DROP TABLE IF EXISTS foreshadows; DROP TABLE IF EXISTS storylines; DROP TABLE IF EXISTS story_nodes;")

        # V4: 元数据表
        migration.register(4, "metadata", up_sql="""
        CREATE TABLE IF NOT EXISTS app_state (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS generation_log (
            id TEXT PRIMARY KEY,
            novel_id TEXT NOT NULL,
            chapter_number INTEGER NOT NULL,
            provider TEXT DEFAULT '',
            model TEXT DEFAULT '',
            prompt_tokens INTEGER DEFAULT 0,
            completion_tokens INTEGER DEFAULT 0,
            duration_ms INTEGER DEFAULT 0,
            status TEXT DEFAULT 'success',
            error TEXT,
            created_at TEXT NOT NULL
        );
        """, down_sql="DROP TABLE IF EXISTS generation_log; DROP TABLE IF EXISTS app_state;")

        return migration
