"""PostgreSQL 汇聚点仓储实现（多用户改造）

与 SqliteConfluencePointRepository 接口对齐，底层使用 asyncpg。
汇聚点使用结构化字段存储（非 JSON Blob）。
"""
from __future__ import annotations

import json
import logging
from datetime import datetime
from typing import List, Optional

from domain.novel.entities.confluence_point import ConfluencePoint
from domain.novel.repositories.confluence_point_repository import ConfluencePointRepository
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)


class PgConfluencePointRepository(ConfluencePointRepository):
    """PostgreSQL 汇聚点仓储实现"""

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    @staticmethod
    def _now() -> str:
        return datetime.utcnow().isoformat()

    async def save(self, cp: ConfluencePoint) -> None:
        """保存汇聚点（upsert on id）"""
        pool = await self._get_pool()
        now = self._now()
        async with pool.acquire() as conn:
            await conn.execute(
                """
                INSERT INTO confluence_points (
                    id, novel_id, source_storyline_id, target_storyline_id,
                    target_chapter, merge_type, context_summary,
                    pre_reveal_hint, behavior_guards, resolved,
                    created_at, updated_at
                )
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12)
                ON CONFLICT (id) DO UPDATE SET
                    source_storyline_id = EXCLUDED.source_storyline_id,
                    target_storyline_id = EXCLUDED.target_storyline_id,
                    target_chapter = EXCLUDED.target_chapter,
                    merge_type = EXCLUDED.merge_type,
                    context_summary = EXCLUDED.context_summary,
                    pre_reveal_hint = EXCLUDED.pre_reveal_hint,
                    behavior_guards = EXCLUDED.behavior_guards,
                    resolved = EXCLUDED.resolved,
                    updated_at = EXCLUDED.updated_at
                """,
                cp.id,
                cp.novel_id,
                cp.source_storyline_id,
                cp.target_storyline_id,
                cp.target_chapter,
                cp.merge_type,
                cp.context_summary,
                cp.pre_reveal_hint,
                json.dumps(cp.behavior_guards, ensure_ascii=False),
                cp.resolved,
                now,
                now,
            )

    async def get_by_id(self, cp_id: str) -> Optional[ConfluencePoint]:
        """根据 ID 获取汇聚点"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT * FROM confluence_points WHERE id = $1", cp_id
            )
        return self._row_to_entity(row) if row else None

    async def get_by_novel_id(self, novel_id: str) -> List[ConfluencePoint]:
        """获取小说的所有汇聚点"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT * FROM confluence_points WHERE novel_id = $1 ORDER BY target_chapter",
                novel_id,
            )
        return [self._row_to_entity(r) for r in rows]

    async def get_by_source_storyline(self, storyline_id: str) -> List[ConfluencePoint]:
        """根据源故事线获取汇聚点"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT * FROM confluence_points WHERE source_storyline_id = $1 ORDER BY target_chapter",
                storyline_id,
            )
        return [self._row_to_entity(r) for r in rows]

    async def delete(self, cp_id: str) -> None:
        """删除汇聚点"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            await conn.execute("DELETE FROM confluence_points WHERE id = $1", cp_id)

    @staticmethod
    def _row_to_entity(row) -> ConfluencePoint:
        """将数据库行转换为 ConfluencePoint 实体"""
        d = dict(row)
        guards = []
        try:
            raw = d.get("behavior_guards")
            if isinstance(raw, str):
                guards = json.loads(raw)
            elif raw is not None:
                guards = raw  # JSONB 自动反序列化
        except (json.JSONDecodeError, TypeError):
            pass
        return ConfluencePoint(
            id=d["id"],
            novel_id=d["novel_id"],
            source_storyline_id=d["source_storyline_id"],
            target_storyline_id=d["target_storyline_id"],
            target_chapter=d["target_chapter"],
            merge_type=d["merge_type"],
            context_summary=d.get("context_summary", ""),
            pre_reveal_hint=d.get("pre_reveal_hint", ""),
            behavior_guards=guards,
            resolved=bool(d.get("resolved", False)),
        )
