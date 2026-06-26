"""PostgreSQL 人物可变状态仓储实现（多用户改造）

与 SqliteCharacterStateRepository 接口对齐，底层使用 asyncpg。
人物状态使用结构化字段 + JSONB 存储 scars/motivations/emotional_arc。
"""
from __future__ import annotations

import json
import logging
from typing import List, Optional

from domain.novel.value_objects.character_state import (
    CharacterState,
    Scar,
    Motivation,
    EmotionalArcNode,
)
from domain.novel.repositories.character_state_repository import CharacterStateRepository
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)


class PgCharacterStateRepository(CharacterStateRepository):
    """PostgreSQL 人物可变状态仓储实现"""

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    async def save(self, state: CharacterState) -> None:
        """保存人物状态（upsert on character_id + novel_id）"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            await conn.execute(
                """
                INSERT INTO character_states (
                    character_id, novel_id, base_traits, scars, motivations,
                    emotional_arc, current_state_summary, last_updated_chapter, updated_at
                )
                VALUES ($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb, $7, $8, NOW())
                ON CONFLICT (character_id, novel_id) DO UPDATE SET
                    base_traits = EXCLUDED.base_traits,
                    scars = EXCLUDED.scars,
                    motivations = EXCLUDED.motivations,
                    emotional_arc = EXCLUDED.emotional_arc,
                    current_state_summary = EXCLUDED.current_state_summary,
                    last_updated_chapter = EXCLUDED.last_updated_chapter,
                    updated_at = NOW()
                """,
                state.character_id,
                state.novel_id,
                json.dumps(state.base_traits, ensure_ascii=False),
                json.dumps([s.to_dict() for s in state.scars], ensure_ascii=False),
                json.dumps([m.to_dict() for m in state.motivations], ensure_ascii=False),
                json.dumps([e.to_dict() for e in state.emotional_arc], ensure_ascii=False),
                state.current_state_summary,
                state.last_updated_chapter,
            )

    async def get(self, character_id: str, novel_id: str) -> Optional[CharacterState]:
        """获取指定角色的状态"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT * FROM character_states WHERE character_id = $1 AND novel_id = $2",
                character_id,
                novel_id,
            )
        return self._row_to_state(row) if row else None

    async def get_by_novel(self, novel_id: str) -> List[CharacterState]:
        """获取小说中所有角色状态"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT * FROM character_states WHERE novel_id = $1 ORDER BY last_updated_chapter DESC",
                novel_id,
            )
        return [self._row_to_state(row) for row in rows]

    async def get_characters_with_active_scars(self, novel_id: str) -> List[CharacterState]:
        """获取有活跃伤疤的角色（用于 T0 注入）"""
        all_states = await self.get_by_novel(novel_id)
        return [s for s in all_states if s.get_active_scars()]

    async def delete(self, character_id: str, novel_id: str) -> bool:
        """删除人物状态"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            result = await conn.execute(
                "DELETE FROM character_states WHERE character_id = $1 AND novel_id = $2",
                character_id,
                novel_id,
            )
        # asyncpg execute() 返回类似 "DELETE N" 的字符串
        affected = int(result.split()[-1]) if result else 0
        return affected > 0

    @staticmethod
    def _row_to_state(row) -> CharacterState:
        """将数据库行转换为 CharacterState"""
        d = dict(row)

        def _parse_json(val):
            if isinstance(val, str):
                return json.loads(val)
            return val if val is not None else []

        return CharacterState(
            character_id=d["character_id"],
            novel_id=d["novel_id"],
            base_traits=_parse_json(d.get("base_traits", [])),
            scars=[Scar.from_dict(s) for s in _parse_json(d.get("scars", []))],
            motivations=[Motivation.from_dict(m) for m in _parse_json(d.get("motivations", []))],
            emotional_arc=[EmotionalArcNode.from_dict(e) for e in _parse_json(d.get("emotional_arc", []))],
            current_state_summary=d.get("current_state_summary", ""),
            last_updated_chapter=d.get("last_updated_chapter", 0),
        )
