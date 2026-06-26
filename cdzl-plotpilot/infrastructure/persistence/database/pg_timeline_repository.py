"""PostgreSQL 时间线仓储实现（多用户改造）

与 SqliteTimelineRepository 接口对齐，底层使用 asyncpg。
时间线事件以 JSONB Blob 存储在 timeline_registries 表。
"""
from __future__ import annotations

import json
import logging
from datetime import datetime
from typing import Optional

from domain.novel.entities.timeline_registry import TimelineRegistry
from domain.novel.value_objects.novel_id import NovelId
from domain.novel.value_objects.timeline_event import TimelineEvent
from domain.novel.repositories.timeline_repository import TimelineRepository
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)


class PgTimelineRepository(TimelineRepository):
    """PostgreSQL 时间线仓储实现"""

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    async def save(self, registry: TimelineRegistry) -> None:
        """保存时间线注册表（JSONB upsert）"""
        pool = await self._get_pool()
        data = {
            "id": registry.id,
            "novel_id": registry.novel_id.value,
            "events": [
                {
                    "id": e.id,
                    "chapter_number": e.chapter_number,
                    "event": e.event,
                    "timestamp": e.timestamp,
                    "timestamp_type": e.timestamp_type,
                }
                for e in registry.events
            ],
        }
        async with pool.acquire() as conn:
            await conn.execute(
                """
                INSERT INTO timeline_registries (novel_id, data, updated_at)
                VALUES ($1, $2::jsonb, NOW())
                ON CONFLICT (novel_id) DO UPDATE SET
                    data = EXCLUDED.data,
                    updated_at = NOW()
                """,
                registry.novel_id.value,
                json.dumps(data, ensure_ascii=False),
            )

    async def get_by_novel_id(self, novel_id: NovelId) -> Optional[TimelineRegistry]:
        """根据小说 ID 获取时间线注册表"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT data FROM timeline_registries WHERE novel_id = $1",
                novel_id.value,
            )
        if not row:
            return None

        data = json.loads(row["data"])
        events = [
            TimelineEvent(
                id=e["id"],
                chapter_number=e["chapter_number"],
                event=e["event"],
                timestamp=e["timestamp"],
                timestamp_type=e["timestamp_type"],
            )
            for e in data.get("events", [])
        ]
        return TimelineRegistry(
            id=data["id"],
            novel_id=NovelId(data["novel_id"]),
            events=events,
        )

    async def delete(self, novel_id: NovelId) -> None:
        """删除时间线注册表"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            await conn.execute(
                "DELETE FROM timeline_registries WHERE novel_id = $1",
                novel_id.value,
            )
