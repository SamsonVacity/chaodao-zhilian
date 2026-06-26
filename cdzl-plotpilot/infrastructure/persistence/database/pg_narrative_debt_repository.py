"""PostgreSQL 叙事债务仓储实现（多用户改造）

与 SqliteNarrativeDebtRepository 接口对齐，底层使用 asyncpg。
支持按类型/实体/到期状态多维查询，以及批量标记逾期。
"""
from __future__ import annotations

import json
import logging
from typing import List, Optional

from domain.novel.value_objects.narrative_debt import NarrativeDebt, DebtType
from domain.novel.repositories.narrative_debt_repository import NarrativeDebtRepository
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)


class PgNarrativeDebtRepository(NarrativeDebtRepository):
    """PostgreSQL 叙事债务仓储实现"""

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    async def save(self, debt: NarrativeDebt) -> None:
        """保存叙事债务（upsert on id）"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            await conn.execute(
                """
                INSERT INTO narrative_debts (
                    id, novel_id, debt_type, description, planted_chapter,
                    due_chapter, importance, is_overdue, resolved_chapter,
                    involved_entities, context, created_at, updated_at
                )
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11,
                        COALESCE((SELECT created_at FROM narrative_debts WHERE id = $1), NOW()),
                        NOW())
                ON CONFLICT (id) DO UPDATE SET
                    novel_id = EXCLUDED.novel_id,
                    debt_type = EXCLUDED.debt_type,
                    description = EXCLUDED.description,
                    planted_chapter = EXCLUDED.planted_chapter,
                    due_chapter = EXCLUDED.due_chapter,
                    importance = EXCLUDED.importance,
                    is_overdue = EXCLUDED.is_overdue,
                    resolved_chapter = EXCLUDED.resolved_chapter,
                    involved_entities = EXCLUDED.involved_entities,
                    context = EXCLUDED.context,
                    updated_at = NOW()
                """,
                debt.id,
                debt.novel_id,
                debt.debt_type.value,
                debt.description,
                debt.planted_chapter,
                debt.due_chapter,
                debt.importance,
                int(debt.is_overdue),
                debt.resolved_chapter,
                json.dumps(debt.involved_entities, ensure_ascii=False),
                debt.context,
            )

    async def save_batch(self, debts: List[NarrativeDebt]) -> None:
        """批量保存叙事债务"""
        for debt in debts:
            await self.save(debt)

    async def get_by_novel(self, novel_id: str) -> List[NarrativeDebt]:
        """获取小说的所有叙事债务"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT * FROM narrative_debts WHERE novel_id = $1 ORDER BY importance DESC, planted_chapter ASC",
                novel_id,
            )
        return [self._row_to_debt(row) for row in rows]

    async def get_unresolved(self, novel_id: str) -> List[NarrativeDebt]:
        """获取未解决的债务"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT * FROM narrative_debts WHERE novel_id = $1 AND resolved_chapter IS NULL ORDER BY importance DESC",
                novel_id,
            )
        return [self._row_to_debt(row) for row in rows]

    async def get_overdue(self, novel_id: str) -> List[NarrativeDebt]:
        """获取已逾期的债务"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT * FROM narrative_debts WHERE novel_id = $1 AND is_overdue = true AND resolved_chapter IS NULL ORDER BY importance DESC",
                novel_id,
            )
        return [self._row_to_debt(row) for row in rows]

    async def get_due_soon(
        self, novel_id: str, current_chapter: int, window: int = 3
    ) -> List[NarrativeDebt]:
        """获取即将到期的债务"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """SELECT * FROM narrative_debts
                   WHERE novel_id = $1 AND resolved_chapter IS NULL
                   AND due_chapter IS NOT NULL AND due_chapter <= $2
                   ORDER BY importance DESC""",
                novel_id,
                current_chapter + window,
            )
        return [self._row_to_debt(row) for row in rows]

    async def get_by_type(self, novel_id: str, debt_type: DebtType) -> List[NarrativeDebt]:
        """按类型查询债务"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT * FROM narrative_debts WHERE novel_id = $1 AND debt_type = $2 AND resolved_chapter IS NULL ORDER BY importance DESC",
                novel_id,
                debt_type.value,
            )
        return [self._row_to_debt(row) for row in rows]

    async def get_by_entity(self, novel_id: str, entity_name: str) -> List[NarrativeDebt]:
        """获取涉及指定实体的债务"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """SELECT * FROM narrative_debts
                   WHERE novel_id = $1
                   AND involved_entities::text LIKE $2
                   AND resolved_chapter IS NULL""",
                novel_id,
                f'%"{entity_name}"%',
            )
        return [self._row_to_debt(row) for row in rows]

    async def resolve(self, debt_id: str, chapter: int) -> None:
        """标记债务已解决"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            await conn.execute(
                "UPDATE narrative_debts SET resolved_chapter = $1, is_overdue = false, updated_at = NOW() WHERE id = $2",
                chapter,
                debt_id,
            )

    async def mark_overdue_batch(self, novel_id: str, current_chapter: int) -> int:
        """批量标记逾期债务，返回影响行数"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            result = await conn.execute(
                """UPDATE narrative_debts SET is_overdue = true, updated_at = NOW()
                   WHERE novel_id = $1 AND is_overdue = false AND resolved_chapter IS NULL
                   AND due_chapter IS NOT NULL AND due_chapter < $2""",
                novel_id,
                current_chapter,
            )
        # asyncpg execute 返回 "UPDATE N" 字符串
        affected = int(result.split()[-1]) if result else 0
        return affected

    async def delete(self, debt_id: str) -> bool:
        """删除叙事债务"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            result = await conn.execute(
                "DELETE FROM narrative_debts WHERE id = $1", debt_id
            )
        affected = int(result.split()[-1]) if result else 0
        return affected > 0

    @staticmethod
    def _row_to_debt(row) -> NarrativeDebt:
        """将数据库行转换为 NarrativeDebt"""
        d = dict(row)
        involved = d.get("involved_entities", [])
        if isinstance(involved, str):
            involved = json.loads(involved)
        return NarrativeDebt(
            id=d["id"],
            novel_id=d["novel_id"],
            debt_type=DebtType(d.get("debt_type", "foreshadowing")),
            description=d["description"],
            planted_chapter=d["planted_chapter"],
            due_chapter=d.get("due_chapter"),
            importance=d.get("importance", 2),
            is_overdue=bool(d.get("is_overdue", False)),
            resolved_chapter=d.get("resolved_chapter"),
            involved_entities=involved,
            context=d.get("context", ""),
        )
