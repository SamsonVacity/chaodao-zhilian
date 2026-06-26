"""PostgreSQL 叙事事件仓储（多用户改造）"""
import json
import logging
from typing import List, Optional
from uuid import uuid4

from domain.novel.repositories.narrative_event_repository import NarrativeEventRepository
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)


class PgNarrativeEventRepository(NarrativeEventRepository):
    """PG 叙事事件仓储"""

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    async def list_up_to_chapter(self, novel_id: str, max_chapter_inclusive: int) -> list[dict]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """SELECT event_id, novel_id, chapter_number, event_summary, mutations, tags, timestamp_ts
                   FROM narrative_events
                   WHERE novel_id = $1 AND chapter_number <= $2
                   ORDER BY chapter_number ASC""",
                novel_id,
                max_chapter_inclusive,
            )
        events = []
        for row in rows:
            event = dict(row)
            mutations = event.get("mutations")
            if isinstance(mutations, str):
                mutations = json.loads(mutations)
            event["mutations"] = mutations if isinstance(mutations, list) else []
            tags = event.get("tags")
            if isinstance(tags, str):
                tags = json.loads(tags)
            event["tags"] = tags if isinstance(tags, list) else []
            # Convert datetime to ISO string for consistency
            ts = event.get("timestamp_ts")
            if ts and hasattr(ts, "isoformat"):
                event["timestamp_ts"] = ts.isoformat()
            events.append(event)
        return events

    async def append_event(
        self,
        novel_id: str,
        chapter_number: int,
        event_summary: str,
        mutations: list[dict],
        tags: list[str] = None,
    ) -> str:
        event_id = str(uuid4())
        mutations_json = json.dumps(mutations, ensure_ascii=False)
        tags_json = json.dumps(tags if tags is not None else [], ensure_ascii=False)
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            await conn.execute(
                """INSERT INTO narrative_events (event_id, novel_id, chapter_number, event_summary, mutations, tags)
                   VALUES ($1,$2,$3,$4,$5,$6)""",
                event_id,
                novel_id,
                chapter_number,
                event_summary,
                mutations_json,
                tags_json,
            )
        logger.info("Appended event %s for novel %s chapter %s", event_id, novel_id, chapter_number)
        return event_id

    async def upsert_event(
        self,
        event_id: str,
        novel_id: str,
        chapter_number: int,
        event_summary: str,
        mutations: list[dict],
        tags: list[str] = None,
    ) -> str:
        mutations_json = json.dumps(mutations, ensure_ascii=False)
        tags_json = json.dumps(tags if tags is not None else [], ensure_ascii=False)
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            await conn.execute(
                """INSERT INTO narrative_events (event_id, novel_id, chapter_number, event_summary, mutations, tags)
                   VALUES ($1,$2,$3,$4,$5,$6)
                   ON CONFLICT (event_id) DO UPDATE SET
                       novel_id = EXCLUDED.novel_id,
                       chapter_number = EXCLUDED.chapter_number,
                       event_summary = EXCLUDED.event_summary,
                       mutations = EXCLUDED.mutations,
                       tags = EXCLUDED.tags""",
                event_id,
                novel_id,
                chapter_number,
                event_summary,
                mutations_json,
                tags_json,
            )
        logger.info("Upserted event %s for novel %s chapter %s", event_id, novel_id, chapter_number)
        return event_id

    async def get_event(self, novel_id: str, event_id: str) -> Optional[dict]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                """SELECT event_id, novel_id, chapter_number, event_summary, mutations, tags, timestamp_ts
                   FROM narrative_events
                   WHERE novel_id = $1 AND event_id = $2""",
                novel_id,
                event_id,
            )
        if not row:
            return None
        event = dict(row)
        mutations = event.get("mutations")
        if isinstance(mutations, str):
            mutations = json.loads(mutations)
        event["mutations"] = mutations if isinstance(mutations, list) else []
        tags = event.get("tags")
        if isinstance(tags, str):
            tags = json.loads(tags)
        event["tags"] = tags if isinstance(tags, list) else []
        ts = event.get("timestamp_ts")
        if ts and hasattr(ts, "isoformat"):
            event["timestamp_ts"] = ts.isoformat()
        return event

    async def update_event(
        self,
        novel_id: str,
        event_id: str,
        event_summary: str,
        tags: list[str],
    ) -> None:
        tags_json = json.dumps(tags, ensure_ascii=False)
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            await conn.execute(
                """UPDATE narrative_events
                   SET event_summary = $1, tags = $2
                   WHERE novel_id = $3 AND event_id = $4""",
                event_summary,
                tags_json,
                novel_id,
                event_id,
            )
        logger.info("Updated event %s for novel %s", event_id, novel_id)
