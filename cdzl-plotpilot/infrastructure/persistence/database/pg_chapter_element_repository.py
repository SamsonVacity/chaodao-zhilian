"""PostgreSQL 章节元素关联仓储（多用户改造）"""
import json
import logging
from datetime import datetime
from typing import Dict, List, Optional, Union

from domain.structure.chapter_element import ChapterElement, ElementType, RelationType, Importance
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)

Row = Dict[str, object]


class PgChapterElementRepository:
    """PG 章节元素关联仓储"""

    _TABLE = "chapter_elements"
    _COLUMNS = (
        "id, chapter_id, element_type, element_id, "
        "relation_type, importance, appearance_order, notes, created_at"
    )

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    async def save(self, element: ChapterElement) -> ChapterElement:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            await conn.execute(
                """
                    INSERT INTO chapter_elements (
                        id, chapter_id, element_type, element_id,
                        relation_type, importance, appearance_order, notes, created_at
                    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
                    ON CONFLICT (chapter_id, element_type, element_id, relation_type)
                    DO UPDATE SET
                        importance = EXCLUDED.importance,
                        appearance_order = EXCLUDED.appearance_order,
                        notes = EXCLUDED.notes
                """,
                element.id,
                element.chapter_id,
                element.element_type.value,
                element.element_id,
                element.relation_type.value,
                element.importance.value,
                element.appearance_order,
                element.notes,
                element.created_at.isoformat() if hasattr(element.created_at, 'isoformat') else element.created_at,
            )
        return element

    async def save_batch(self, elements: List[ChapterElement]) -> List[ChapterElement]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.transaction():
                for element in elements:
                    await conn.execute(
                        """
                            INSERT INTO chapter_elements (
                                id, chapter_id, element_type, element_id,
                                relation_type, importance, appearance_order, notes, created_at
                            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
                            ON CONFLICT (chapter_id, element_type, element_id, relation_type)
                            DO UPDATE SET
                                importance = EXCLUDED.importance,
                                appearance_order = EXCLUDED.appearance_order,
                                notes = EXCLUDED.notes
                        """,
                        element.id,
                        element.chapter_id,
                        element.element_type.value,
                        element.element_id,
                        element.relation_type.value,
                        element.importance.value,
                        element.appearance_order,
                        element.notes,
                        element.created_at.isoformat() if hasattr(element.created_at, 'isoformat') else element.created_at,
                    )
        return elements

    async def get_by_chapter(self, chapter_id: str) -> List[ChapterElement]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """
                    SELECT * FROM chapter_elements
                    WHERE chapter_id = $1
                    ORDER BY appearance_order NULLS LAST, created_at
                """,
                chapter_id,
            )
        return [self._row_to_entity(dict(r)) for r in rows]

    def get_by_chapter_sync(self, chapter_id: str) -> List[ChapterElement]:
        """同步方法 — PG 不可用同步，委托给 SQLite 回退。"""
        raise NotImplementedError("get_by_chapter_sync requires SQLite fallback")

    def get_by_chapter_and_type_sync(
        self, chapter_id: str, element_type: ElementType
    ) -> List[ChapterElement]:
        """同步方法 — PG 不可用同步。"""
        raise NotImplementedError("get_by_chapter_and_type_sync requires SQLite fallback")

    async def get_by_element(
        self, element_type: ElementType, element_id: str
    ) -> List[ChapterElement]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """
                    SELECT * FROM chapter_elements
                    WHERE element_type = $1 AND element_id = $2
                    ORDER BY created_at
                """,
                element_type.value,
                element_id,
            )
        return [self._row_to_entity(dict(r)) for r in rows]

    async def get_by_chapter_and_type(
        self, chapter_id: str, element_type: ElementType
    ) -> List[ChapterElement]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """
                    SELECT * FROM chapter_elements
                    WHERE chapter_id = $1 AND element_type = $2
                    ORDER BY appearance_order NULLS LAST, created_at
                """,
                chapter_id,
                element_type.value,
            )
        return [self._row_to_entity(dict(r)) for r in rows]

    async def delete(self, element_id: str) -> bool:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            result = await conn.execute(
                "DELETE FROM chapter_elements WHERE id = $1", element_id
            )
        return result != "DELETE 0"

    async def delete_by_chapter(self, chapter_id: str) -> int:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            result = await conn.execute(
                "DELETE FROM chapter_elements WHERE chapter_id = $1", chapter_id
            )
        count_str = result.split()[-1] if result else "0"
        return int(count_str)

    async def exists(
        self,
        chapter_id: str,
        element_type: ElementType,
        element_id: str,
        relation_type: RelationType,
    ) -> bool:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                """
                    SELECT 1 FROM chapter_elements
                    WHERE chapter_id = $1 AND element_type = $2
                      AND element_id = $3 AND relation_type = $4
                    LIMIT 1
                """,
                chapter_id,
                element_type.value,
                element_id,
                relation_type.value,
            )
        return row is not None

    def get_planned_cast_sync(self, chapter_id: str) -> List[Dict]:
        """同步方法 — PG 不可用同步。"""
        raise NotImplementedError("get_planned_cast_sync requires SQLite fallback")

    def upsert_cast_slot_sync(
        self,
        *,
        chapter_id: str,
        character_id: str,
        importance: str,
        relation_type: str = "appears",
        appearance_order: Optional[int] = None,
        notes: Optional[str] = None,
    ) -> Dict:
        """同步方法 — PG 不可用同步。"""
        raise NotImplementedError("upsert_cast_slot_sync requires SQLite fallback")

    async def upsert_cast_slot(
        self,
        *,
        chapter_id: str,
        character_id: str,
        importance: str,
        relation_type: str = "appears",
        appearance_order: Optional[int] = None,
        notes: Optional[str] = None,
    ) -> Dict:
        """异步 upsert 角色出场槽位。"""
        import uuid
        pool = await self._get_pool()
        now = datetime.utcnow().isoformat()
        async with pool.acquire() as conn:
            existing = await conn.fetchrow(
                """
                    SELECT id FROM chapter_elements
                    WHERE chapter_id = $1 AND element_type = 'character' AND element_id = $2
                    LIMIT 1
                """,
                chapter_id,
                character_id,
            )
            if existing:
                elem_id = existing["id"]
                await conn.execute(
                    """
                        UPDATE chapter_elements
                        SET relation_type = $1, importance = $2,
                            appearance_order = $3, notes = $4
                        WHERE id = $5
                    """,
                    relation_type,
                    importance,
                    appearance_order,
                    notes,
                    elem_id,
                )
            else:
                elem_id = f"elem-{uuid.uuid4().hex[:8]}"
                await conn.execute(
                    """
                        INSERT INTO chapter_elements (
                            id, chapter_id, element_type, element_id,
                            relation_type, importance, appearance_order, notes, created_at
                        ) VALUES ($1,$2,'character',$3,$4,$5,$6,$7,$8)
                    """,
                    elem_id,
                    chapter_id,
                    character_id,
                    relation_type,
                    importance,
                    appearance_order,
                    notes,
                    now,
                )
        return {
            "id": elem_id,
            "chapter_id": chapter_id,
            "element_type": "character",
            "element_id": character_id,
            "relation_type": relation_type,
            "importance": importance,
            "appearance_order": appearance_order,
            "notes": notes,
            "created_at": now,
        }

    def get_recent_char_activity_sync(
        self, novel_id: str, chapter_number: int, window: int = 5
    ) -> List[Dict]:
        """同步方法 — PG 不可用同步。"""
        raise NotImplementedError("get_recent_char_activity_sync requires SQLite fallback")

    async def get_recent_char_activity(
        self, novel_id: str, chapter_number: int, window: int = 5
    ) -> List[Dict]:
        """异步查询最近 window 章的角色出场统计。"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """
                    SELECT ce.element_id,
                           COUNT(*) AS count,
                           MAX(sn.number) AS last_chapter
                    FROM chapter_elements ce
                    JOIN story_nodes sn ON sn.id = ce.chapter_id
                    WHERE sn.novel_id = $1
                      AND sn.node_type = 'chapter'
                      AND sn.number >= $2
                      AND sn.number < $3
                      AND ce.element_type = 'character'
                    GROUP BY ce.element_id
                """,
                novel_id,
                chapter_number - window,
                chapter_number,
            )
        return [
            {"element_id": r["element_id"], "count": int(r["count"]), "last_chapter": int(r["last_chapter"])}
            for r in rows
        ]

    def _row_to_entity(self, row: dict) -> ChapterElement:
        created_at = row.get("created_at")
        if isinstance(created_at, datetime):
            created_at = created_at.isoformat()
        elif created_at is None:
            created_at = datetime.utcnow().isoformat()
        return ChapterElement(
            id=row["id"],
            chapter_id=row["chapter_id"],
            element_type=ElementType(row["element_type"]),
            element_id=row["element_id"],
            relation_type=RelationType(row["relation_type"]),
            importance=Importance(row["importance"]),
            appearance_order=row.get("appearance_order"),
            notes=row.get("notes"),
            created_at=datetime.fromisoformat(created_at) if isinstance(created_at, str) else created_at,
        )
