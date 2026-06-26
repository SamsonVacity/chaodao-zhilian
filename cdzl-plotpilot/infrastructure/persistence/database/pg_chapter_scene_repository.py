"""PostgreSQL 章节场景仓储（多用户改造）"""
import json
import logging
from datetime import datetime
from typing import Dict, List, Optional, Union

from domain.structure.chapter_scene import ChapterScene
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)

Row = Dict[str, object]


class PgChapterSceneRepository:
    """PG 章节场景仓储"""

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    async def save(self, scene: ChapterScene) -> ChapterScene:
        pool = await self._get_pool()
        chars_json = json.dumps(scene.characters or [], ensure_ascii=False)
        async with pool.acquire() as conn:
            await conn.execute(
                """
                    INSERT INTO chapter_scenes (
                        id, chapter_id, scene_number, order_index,
                        location_id, timeline, summary, purpose,
                        content, word_count, characters,
                        created_at, updated_at
                    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
                    ON CONFLICT (chapter_id, scene_number)
                    DO UPDATE SET
                        order_index = EXCLUDED.order_index,
                        location_id = EXCLUDED.location_id,
                        timeline = EXCLUDED.timeline,
                        summary = EXCLUDED.summary,
                        purpose = EXCLUDED.purpose,
                        content = EXCLUDED.content,
                        word_count = EXCLUDED.word_count,
                        characters = EXCLUDED.characters,
                        updated_at = EXCLUDED.updated_at
                """,
                scene.id,
                scene.chapter_id,
                scene.scene_number,
                scene.order_index,
                scene.location_id,
                scene.timeline,
                scene.summary,
                scene.purpose,
                scene.content,
                scene.word_count,
                chars_json,
                self._ts(scene.created_at),
                self._ts(scene.updated_at),
            )
        return scene

    async def update(self, scene: ChapterScene) -> ChapterScene:
        scene.updated_at = datetime.utcnow()
        return await self.save(scene)

    async def save_batch(self, scenes: List[ChapterScene]) -> List[ChapterScene]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.transaction():
                for scene in scenes:
                    chars_json = json.dumps(scene.characters or [], ensure_ascii=False)
                    await conn.execute(
                        """
                            INSERT INTO chapter_scenes (
                                id, chapter_id, scene_number, order_index,
                                location_id, timeline, summary, purpose,
                                content, word_count, characters,
                                created_at, updated_at
                            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
                            ON CONFLICT (chapter_id, scene_number)
                            DO UPDATE SET
                                order_index = EXCLUDED.order_index,
                                location_id = EXCLUDED.location_id,
                                timeline = EXCLUDED.timeline,
                                summary = EXCLUDED.summary,
                                purpose = EXCLUDED.purpose,
                                content = EXCLUDED.content,
                                word_count = EXCLUDED.word_count,
                                characters = EXCLUDED.characters,
                                updated_at = EXCLUDED.updated_at
                        """,
                        scene.id,
                        scene.chapter_id,
                        scene.scene_number,
                        scene.order_index,
                        scene.location_id,
                        scene.timeline,
                        scene.summary,
                        scene.purpose,
                        scene.content,
                        scene.word_count,
                        chars_json,
                        self._ts(scene.created_at),
                        self._ts(scene.updated_at),
                    )
        return scenes

    async def get_by_id(self, scene_id: str) -> Optional[ChapterScene]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT * FROM chapter_scenes WHERE id = $1", scene_id
            )
        return self._row_to_entity(dict(row)) if row else None

    async def get_by_chapter(self, chapter_id: str) -> List[ChapterScene]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """
                    SELECT * FROM chapter_scenes
                    WHERE chapter_id = $1
                    ORDER BY order_index, scene_number
                """,
                chapter_id,
            )
        return [self._row_to_entity(dict(r)) for r in rows]

    async def delete(self, scene_id: str) -> bool:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            result = await conn.execute(
                "DELETE FROM chapter_scenes WHERE id = $1", scene_id
            )
        return result != "DELETE 0"

    async def delete_by_chapter(self, chapter_id: str) -> int:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            result = await conn.execute(
                "DELETE FROM chapter_scenes WHERE chapter_id = $1", chapter_id
            )
        count_str = result.split()[-1] if result else "0"
        return int(count_str)

    def _row_to_entity(self, row: dict) -> ChapterScene:
        characters = []
        chars_raw = row.get("characters")
        if chars_raw:
            try:
                characters = json.loads(chars_raw) if isinstance(chars_raw, str) else chars_raw
            except (json.JSONDecodeError, TypeError):
                characters = []
        return ChapterScene(
            id=row["id"],
            chapter_id=row["chapter_id"],
            scene_number=row["scene_number"],
            order_index=row["order_index"],
            location_id=row.get("location_id"),
            timeline=row.get("timeline"),
            summary=row.get("summary"),
            purpose=row.get("purpose"),
            content=row.get("content"),
            word_count=row.get("word_count", 0),
            characters=characters,
            created_at=self._from_ts(row.get("created_at")),
            updated_at=self._from_ts(row.get("updated_at")),
        )

    @staticmethod
    def _ts(val) -> str:
        if isinstance(val, datetime):
            return val.isoformat()
        if isinstance(val, str):
            return val
        return datetime.utcnow().isoformat()

    @staticmethod
    def _from_ts(val):
        if isinstance(val, datetime):
            return val
        if isinstance(val, str):
            return datetime.fromisoformat(val)
        return datetime.utcnow()
