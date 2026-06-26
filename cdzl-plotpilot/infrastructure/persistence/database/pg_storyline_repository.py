"""PostgreSQL 故事线仓储。

多用户改造：将 Storyline 领域实体持久化到 PostgreSQL。
Domain 扩展字段（name/description/role/parent_id 等）存入 extensions JSONB。
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from typing import List, Optional

from domain.novel.entities.storyline import Storyline
from domain.novel.repositories.storyline_repository import StorylineRepository
from domain.novel.value_objects.novel_id import NovelId
from domain.novel.value_objects.storyline_milestone import StorylineMilestone
from domain.novel.value_objects.storyline_role import StorylineRole
from domain.novel.value_objects.storyline_status import StorylineStatus
from domain.novel.value_objects.storyline_type import StorylineType

logger = logging.getLogger(__name__)


def _encode_str_list(items: List[str]) -> str:
    return json.dumps(list(items or []), ensure_ascii=False)


def _decode_str_list(text: str) -> List[str]:
    if not text or not text.strip():
        return []
    try:
        data = json.loads(text)
        return list(data) if isinstance(data, list) else []
    except json.JSONDecodeError:
        return []


class PgStorylineRepository(StorylineRepository):
    """PostgreSQL 故事线仓储"""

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

    # ── extensions JSONB helpers ──────────────────────────────────────────

    def _extensions_from_storyline(self, sl: Storyline) -> dict:
        return {
            "name": sl.name,
            "description": sl.description,
            "last_active_chapter": sl.last_active_chapter,
            "progress_summary": sl.progress_summary,
            "role": sl.role.value,
            "parent_id": sl.parent_id,
            "chapter_weight": sl.chapter_weight,
        }

    def _extensions_to_storyline_kwargs(self, extensions: dict) -> dict:
        ext = extensions or {}
        raw_role = ext.get("role", "main")
        try:
            role = StorylineRole(raw_role)
        except ValueError:
            role = StorylineRole.MAIN if raw_role in ("main_plot", "main") else StorylineRole.SUB
        return {
            "name": ext.get("name", ""),
            "description": ext.get("description", ""),
            "last_active_chapter": ext.get("last_active_chapter", 0),
            "progress_summary": ext.get("progress_summary", ""),
            "role": role,
            "parent_id": ext.get("parent_id"),
            "chapter_weight": float(ext.get("chapter_weight") or 1.0),
        }

    # ── milestones 子表 ───────────────────────────────────────────────────

    async def _milestones(self, storyline_id: str) -> List[StorylineMilestone]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """SELECT * FROM storyline_milestones
                   WHERE storyline_id = $1
                   ORDER BY milestone_order""",
                storyline_id,
            )
        out: List[StorylineMilestone] = []
        for r in rows:
            out.append(StorylineMilestone(
                order=r["milestone_order"],
                title=r["title"] or "",
                description=r["description"] or "",
                target_chapter_start=r["target_chapter_start"],
                target_chapter_end=r["target_chapter_end"],
                prerequisites=_decode_str_list(r["prerequisite_list"] or ""),
                triggers=_decode_str_list(r["milestone_triggers"] or ""),
            ))
        return out

    async def _row_to_storyline(self, row) -> Storyline:
        sid = row["id"]
        milestones = await self._milestones(sid)
        ext = row.get("extensions")
        if isinstance(ext, str):
            try:
                ext = json.loads(ext)
            except json.JSONDecodeError:
                ext = {}
        kwargs = self._extensions_to_storyline_kwargs(ext or {})
        return Storyline(
            id=sid,
            novel_id=NovelId(row["novel_id"]),
            storyline_type=StorylineType(row["storyline_type"]),
            status=StorylineStatus(row["status"]),
            estimated_chapter_start=row["estimated_chapter_start"],
            estimated_chapter_end=row["estimated_chapter_end"],
            milestones=milestones,
            current_milestone_index=row["current_milestone_index"],
            **kwargs,
        )

    # ── 接口方法 ──────────────────────────────────────────────────────────

    async def save(self, storyline: Storyline) -> None:
        now = self._now()
        extensions = json.dumps(self._extensions_from_storyline(storyline), ensure_ascii=False)
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.transaction():
                await conn.execute(
                    """INSERT INTO storylines (
                           id, novel_id, storyline_type, status,
                           estimated_chapter_start, estimated_chapter_end,
                           current_milestone_index, extensions, created_at, updated_at)
                       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10)
                       ON CONFLICT(id) DO UPDATE SET
                           novel_id = EXCLUDED.novel_id,
                           storyline_type = EXCLUDED.storyline_type,
                           status = EXCLUDED.status,
                           estimated_chapter_start = EXCLUDED.estimated_chapter_start,
                           estimated_chapter_end = EXCLUDED.estimated_chapter_end,
                           current_milestone_index = EXCLUDED.current_milestone_index,
                           extensions = EXCLUDED.extensions,
                           updated_at = EXCLUDED.updated_at""",
                    storyline.id,
                    storyline.novel_id.value,
                    storyline.storyline_type.value,
                    storyline.status.value,
                    storyline.estimated_chapter_start,
                    storyline.estimated_chapter_end,
                    storyline.current_milestone_index,
                    extensions,
                    now,
                    now,
                )
                # 全量替换 milestones
                await conn.execute(
                    "DELETE FROM storyline_milestones WHERE storyline_id = $1",
                    storyline.id,
                )
                for m in storyline.milestones:
                    mid = f"{storyline.id}-m-{m.order}"
                    await conn.execute(
                        """INSERT INTO storyline_milestones (
                               id, storyline_id, milestone_order, title, description,
                               target_chapter_start, target_chapter_end,
                               prerequisite_list, milestone_triggers)
                           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)""",
                        mid, storyline.id, m.order, m.title, m.description,
                        m.target_chapter_start, m.target_chapter_end,
                        _encode_str_list(m.prerequisites),
                        _encode_str_list(m.triggers),
                    )

    async def get_by_id(self, storyline_id: str) -> Optional[Storyline]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT * FROM storylines WHERE id = $1", storyline_id)
        if not row:
            return None
        return await self._row_to_storyline(row)

    async def get_by_novel_id(self, novel_id: NovelId) -> List[Storyline]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT * FROM storylines WHERE novel_id = $1 ORDER BY id",
                novel_id.value,
            )
        result = []
        for r in rows:
            result.append(await self._row_to_storyline(r))
        return result

    async def delete(self, storyline_id: str) -> None:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.transaction():
                await conn.execute(
                    "DELETE FROM storyline_milestones WHERE storyline_id = $1",
                    storyline_id,
                )
                await conn.execute(
                    "DELETE FROM storylines WHERE id = $1", storyline_id)
