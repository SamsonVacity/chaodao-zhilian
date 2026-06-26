"""PostgreSQL 伏笔与潜台词账本仓储。

多用户改造：novel_foreshadow_registry (JSONB 快照) + foreshadows (关系表)
双表持久化，与 SQLite 实现保持一致。
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from typing import Optional

from domain.novel.entities.foreshadowing_registry import ForeshadowingRegistry
from domain.novel.repositories.foreshadowing_repository import ForeshadowingRepository
from domain.novel.value_objects.novel_id import NovelId
from infrastructure.persistence.mappers.foreshadowing_mapper import ForeshadowingMapper

logger = logging.getLogger(__name__)


class PgForeshadowingRepository(ForeshadowingRepository):
    """PostgreSQL 伏笔注册表仓储"""

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            from infrastructure.persistence.database.pg_connection import get_pg_pool
            self._pool = await get_pg_pool()
        return self._pool

    @staticmethod
    def _now() -> datetime:
        return datetime.now(timezone.utc)

    async def get_by_novel_id(self, novel_id: NovelId) -> Optional[ForeshadowingRegistry]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            exists = await conn.fetchrow(
                "SELECT 1 AS o FROM novels WHERE id = $1", novel_id.value)
            if not exists:
                return None

            row = await conn.fetchrow(
                "SELECT payload FROM novel_foreshadow_registry WHERE novel_id = $1",
                novel_id.value,
            )
        if not row:
            return ForeshadowingRegistry(
                id=f"fr-{novel_id.value}",
                novel_id=novel_id,
            )

        try:
            data = row["payload"]
            if isinstance(data, str):
                data = json.loads(data)
            return ForeshadowingMapper.from_dict(data)
        except (json.JSONDecodeError, ValueError) as e:
            logger.error(
                "Invalid foreshadow registry JSON for novel %s: %s",
                novel_id.value, e,
            )
            return ForeshadowingRegistry(
                id=f"fr-{novel_id.value}",
                novel_id=novel_id,
            )

    async def save(self, registry: ForeshadowingRegistry) -> None:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            novel_row = await conn.fetchrow(
                "SELECT 1 AS o FROM novels WHERE id = $1",
                registry.novel_id.value,
            )
            if not novel_row:
                raise ValueError(f"Novel {registry.novel_id.value} does not exist")

            payload = json.dumps(
                ForeshadowingMapper.to_dict(registry),
                ensure_ascii=False,
            )
            now = self._now()

            async with conn.transaction():
                await conn.execute(
                    """INSERT INTO novel_foreshadow_registry (novel_id, payload, updated_at)
                       VALUES ($1, $2::jsonb, $3)
                       ON CONFLICT(novel_id) DO UPDATE SET
                           payload = EXCLUDED.payload,
                           updated_at = EXCLUDED.updated_at""",
                    registry.novel_id.value, payload, now,
                )
                await self._sync_to_foreshadows_table(conn, registry, now)

    async def _sync_to_foreshadows_table(self, conn, registry: ForeshadowingRegistry, now: datetime) -> None:
        novel_id = registry.novel_id.value
        try:
            for f in registry.foreshadowings:
                await conn.execute(
                    """INSERT INTO foreshadows (
                           id, novel_id, description,
                           planted_chapter, due_chapter, resolved_chapter,
                           status, importance, updated_at)
                       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
                       ON CONFLICT(id) DO UPDATE SET
                           description      = EXCLUDED.description,
                           planted_chapter  = EXCLUDED.planted_chapter,
                           due_chapter      = EXCLUDED.due_chapter,
                           resolved_chapter = EXCLUDED.resolved_chapter,
                           status           = EXCLUDED.status,
                           importance       = EXCLUDED.importance,
                           updated_at       = EXCLUDED.updated_at""",
                    f.id, novel_id, f.description,
                    f.planted_in_chapter, f.suggested_resolve_chapter,
                    f.resolved_in_chapter, f.status.value,
                    int(f.importance), now,
                )
        except Exception as e:
            logger.warning(
                "_sync_to_foreshadows_table failed for novel %s: %s", novel_id, e)

    # ── SQL query helpers ─────────────────────────────────────────────────

    async def get_planted_sql(self, novel_id: str) -> list:
        try:
            pool = await self._get_pool()
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    """SELECT * FROM foreshadows
                       WHERE novel_id = $1 AND status = 'planted'
                       ORDER BY planted_chapter""",
                    novel_id,
                )
            return [dict(r) for r in rows]
        except Exception as e:
            logger.warning("get_planted_sql failed: %s", e)
            return []

    async def get_overdue_sql(self, novel_id: str, current_chapter: int) -> list:
        try:
            pool = await self._get_pool()
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    """SELECT * FROM foreshadows
                       WHERE novel_id = $1
                         AND status = 'planted'
                         AND due_chapter IS NOT NULL
                         AND due_chapter <= $2
                       ORDER BY importance DESC, due_chapter""",
                    novel_id, current_chapter,
                )
            return [dict(r) for r in rows]
        except Exception as e:
            logger.warning("get_overdue_sql failed: %s", e)
            return []

    async def delete(self, novel_id: NovelId) -> None:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.transaction():
                await conn.execute(
                    "DELETE FROM novel_foreshadow_registry WHERE novel_id = $1",
                    novel_id.value,
                )
                await conn.execute(
                    "DELETE FROM foreshadows WHERE novel_id = $1",
                    novel_id.value,
                )
