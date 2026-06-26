"""PostgreSQL 道具事件仓储（多用户改造）

PG prop_events 表与 SQLite 代码有差异：
- PG 列: id, prop_id, novel_id, chapter_number, event_type, description, actor_id, metadata_json
- SQLite 代码使用: from_holder_id, to_holder_id, source, actor_character_id

额外字段通过 metadata_json JSONB 存储。
"""
import json
import logging
from typing import List

from domain.prop.repositories.prop_event_repository import PropEventRepository
from domain.prop.value_objects.prop_event import PropEvent, PropEventType, PropEventSource
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)


def _event_to_metadata(event: PropEvent) -> dict:
    """提取超出 PG 模式的字段"""
    return {
        "source": event.source.value if event.source else "MANUAL",
        "actor_character_id": event.actor_character_id,
        "from_holder_id": event.from_holder_id,
        "to_holder_id": event.to_holder_id,
    }


def _row_to_event(row: dict) -> PropEvent:
    meta = {}
    meta_raw = row.get("metadata_json")
    if meta_raw:
        if isinstance(meta_raw, dict):
            meta = meta_raw
        elif isinstance(meta_raw, str):
            try:
                meta = json.loads(meta_raw)
            except (json.JSONDecodeError, TypeError):
                pass

    source_raw = meta.get("source") or "MANUAL"
    try:
        source = PropEventSource(source_raw)
    except ValueError:
        source = PropEventSource.MANUAL

    return PropEvent(
        id=row["id"],
        prop_id=row["prop_id"],
        novel_id=row["novel_id"],
        chapter_number=row["chapter_number"],
        event_type=PropEventType(row["event_type"]),
        source=source,
        description=row.get("description", ""),
        actor_character_id=row.get("actor_id") or meta.get("actor_character_id"),
        from_holder_id=meta.get("from_holder_id"),
        to_holder_id=meta.get("to_holder_id"),
        created_at=row.get("created_at", ""),
    )


class PgPropEventRepository(PropEventRepository):
    """PG 道具事件仓储"""

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    async def save(self, event: PropEvent) -> None:
        pool = await self._get_pool()
        meta = _event_to_metadata(event)
        meta_json = json.dumps(meta, ensure_ascii=False)
        async with pool.acquire() as conn:
            await conn.execute(
                """INSERT INTO prop_events
                   (id, novel_id, prop_id, chapter_number, event_type,
                    actor_id, description, metadata_json, created_at)
                   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
                   ON CONFLICT (id) DO NOTHING
                """,
                event.id,
                event.novel_id,
                event.prop_id,
                event.chapter_number,
                event.event_type.value,
                event.actor_character_id,  # maps to actor_id
                event.description,
                meta_json,
                event.created_at,
            )

    async def list_for_prop(self, prop_id: str) -> List[PropEvent]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT * FROM prop_events WHERE prop_id = $1 ORDER BY chapter_number, created_at",
                prop_id,
            )
        return [_row_to_event(dict(r)) for r in rows]

    async def list_for_chapter(self, novel_id: str, chapter: int) -> List[PropEvent]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT * FROM prop_events WHERE novel_id = $1 AND chapter_number = $2 ORDER BY created_at",
                novel_id,
                chapter,
            )
        return [_row_to_event(dict(r)) for r in rows]
