"""PostgreSQL 节拍表仓储实现（多用户改造）

与 SqliteBeatSheetRepository 接口对齐，底层使用 asyncpg。
节拍表以 JSONB Blob 存储在 beat_sheets 表。
"""
from __future__ import annotations

import json
import logging
from typing import Optional

from domain.novel.entities.beat_sheet import BeatSheet
from domain.novel.value_objects.scene import Scene
from domain.novel.repositories.beat_sheet_repository import BeatSheetRepository
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)


class PgBeatSheetRepository(BeatSheetRepository):
    """PostgreSQL 节拍表仓储实现"""

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    async def save(self, beat_sheet: BeatSheet) -> None:
        """保存节拍表（JSONB upsert on chapter_id）"""
        pool = await self._get_pool()
        scenes_data = [
            {
                "title": scene.title,
                "goal": scene.goal,
                "pov_character": scene.pov_character,
                "location": scene.location,
                "tone": scene.tone,
                "estimated_words": scene.estimated_words,
                "order_index": scene.order_index,
            }
            for scene in beat_sheet.scenes
        ]
        data = {
            "id": beat_sheet.id,
            "chapter_id": beat_sheet.chapter_id,
            "scenes": scenes_data,
            "created_at": beat_sheet.created_at.isoformat(),
            "updated_at": beat_sheet.updated_at.isoformat(),
        }
        async with pool.acquire() as conn:
            await conn.execute(
                """
                INSERT INTO beat_sheets (id, chapter_id, data, updated_at)
                VALUES ($1, $2, $3::jsonb, NOW())
                ON CONFLICT (chapter_id) DO UPDATE SET
                    id = EXCLUDED.id,
                    data = EXCLUDED.data,
                    updated_at = NOW()
                """,
                beat_sheet.id,
                beat_sheet.chapter_id,
                json.dumps(data, ensure_ascii=False),
            )

    async def get_by_chapter_id(self, chapter_id: str) -> Optional[BeatSheet]:
        """根据章节 ID 获取节拍表"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT data FROM beat_sheets WHERE chapter_id = $1",
                chapter_id,
            )
        if not row:
            return None

        data = json.loads(row["data"])
        scenes = [
            Scene(
                title=scene_data["title"],
                goal=scene_data["goal"],
                pov_character=scene_data["pov_character"],
                location=scene_data.get("location"),
                tone=scene_data.get("tone"),
                estimated_words=scene_data["estimated_words"],
                order_index=scene_data["order_index"],
            )
            for scene_data in data["scenes"]
        ]
        return BeatSheet(
            id=data["id"],
            chapter_id=data["chapter_id"],
            scenes=scenes,
        )

    async def delete_by_chapter_id(self, chapter_id: str) -> None:
        """删除章节的节拍表"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            await conn.execute(
                "DELETE FROM beat_sheets WHERE chapter_id = $1",
                chapter_id,
            )

    async def exists(self, chapter_id: str) -> bool:
        """检查章节是否已有节拍表"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT 1 FROM beat_sheets WHERE chapter_id = $1",
                chapter_id,
            )
        return row is not None
