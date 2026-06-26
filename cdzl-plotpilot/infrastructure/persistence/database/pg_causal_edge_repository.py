"""PostgreSQL 因果边仓储（多用户改造）

实现 CausalEdgeRepository 抽象接口。
表: causal_edges (由 002_worldbuilding_causal_memory 迁移创建)
"""
from __future__ import annotations

import json
import logging
from typing import List, Optional

from domain.novel.value_objects.causal_edge import CausalEdge, CausalType
from domain.novel.repositories.causal_edge_repository import CausalEdgeRepository
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)


class PgCausalEdgeRepository(CausalEdgeRepository):
    """PostgreSQL 因果边仓储"""

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    async def save(self, edge: CausalEdge) -> None:
        pool = await self._get_pool()
        await pool.execute(
            """
            INSERT INTO causal_edges (
                id, novel_id, source_event_summary, source_chapter,
                causal_type, target_event_summary, target_chapter,
                strength, confidence, state_change, involved_characters,
                is_resolved, resolved_chapter, created_at, updated_at
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,NOW(),NOW())
            ON CONFLICT (id) DO UPDATE SET
                source_event_summary = $3,
                source_chapter = $4,
                causal_type = $5,
                target_event_summary = $6,
                target_chapter = $7,
                strength = $8,
                confidence = $9,
                state_change = $10,
                involved_characters = $11,
                is_resolved = $12,
                resolved_chapter = $13,
                updated_at = NOW()
            """,
            edge.id,
            edge.novel_id,
            edge.source_event_summary,
            edge.source_chapter,
            edge.causal_type.value,
            edge.target_event_summary,
            edge.target_chapter,
            edge.strength,
            edge.confidence,
            edge.state_change,
            json.dumps(edge.involved_characters, ensure_ascii=False),
            int(edge.is_resolved),
            edge.resolved_chapter,
        )

    async def save_batch(self, edges: List[CausalEdge]) -> None:
        for edge in edges:
            await self.save(edge)

    async def get_by_novel(self, novel_id: str) -> List[CausalEdge]:
        pool = await self._get_pool()
        rows = await pool.fetch(
            "SELECT * FROM causal_edges WHERE novel_id = $1 ORDER BY source_chapter ASC",
            novel_id,
        )
        return [self._row_to_edge(r) for r in rows]

    async def get_unresolved(self, novel_id: str) -> List[CausalEdge]:
        pool = await self._get_pool()
        rows = await pool.fetch(
            "SELECT * FROM causal_edges WHERE novel_id = $1 AND is_resolved = 0 ORDER BY source_chapter ASC",
            novel_id,
        )
        return [self._row_to_edge(r) for r in rows]

    async def get_by_character(self, novel_id: str, character_id: str) -> List[CausalEdge]:
        pool = await self._get_pool()
        rows = await pool.fetch(
            "SELECT * FROM causal_edges WHERE novel_id = $1 AND involved_characters::text LIKE $2 ORDER BY source_chapter ASC",
            novel_id, f'%"{character_id}"%',
        )
        return [self._row_to_edge(r) for r in rows]

    async def get_chains_involving(self, novel_id: str, entity_name: str) -> List[CausalEdge]:
        pool = await self._get_pool()
        pattern = f'%{entity_name}%'
        rows = await pool.fetch(
            """SELECT * FROM causal_edges WHERE novel_id = $1
               AND (source_event_summary LIKE $2 OR target_event_summary LIKE $2
                    OR involved_characters::text LIKE $2)
               ORDER BY source_chapter ASC""",
            novel_id, pattern,
        )
        return [self._row_to_edge(r) for r in rows]

    async def resolve(self, edge_id: str, chapter: int) -> None:
        pool = await self._get_pool()
        await pool.execute(
            "UPDATE causal_edges SET is_resolved = 1, resolved_chapter = $1, updated_at = NOW() WHERE id = $2",
            chapter, edge_id,
        )

    async def get_high_strength_unresolved(
        self, novel_id: str, min_strength: float = 0.7,
    ) -> List[CausalEdge]:
        pool = await self._get_pool()
        rows = await pool.fetch(
            "SELECT * FROM causal_edges WHERE novel_id = $1 AND is_resolved = 0 AND strength >= $2 ORDER BY strength DESC",
            novel_id, min_strength,
        )
        return [self._row_to_edge(r) for r in rows]

    async def delete(self, edge_id: str) -> bool:
        pool = await self._get_pool()
        result = await pool.execute("DELETE FROM causal_edges WHERE id = $1", edge_id)
        cnt = int(result.split()[-1]) if result else 0
        return cnt > 0

    @staticmethod
    def _row_to_edge(row) -> CausalEdge:
        d = dict(row)
        involved = d.get("involved_characters")
        if isinstance(involved, str):
            involved = json.loads(involved)
        causal_type_raw = d.get("causal_type", "causes")
        if isinstance(causal_type_raw, str):
            causal_type = CausalType(causal_type_raw)
        else:
            causal_type = CausalType.CAUSES

        return CausalEdge(
            id=d["id"],
            novel_id=d["novel_id"],
            source_event_summary=d["source_event_summary"],
            source_chapter=d["source_chapter"],
            causal_type=causal_type,
            target_event_summary=d["target_event_summary"],
            target_chapter=d.get("target_chapter"),
            strength=d.get("strength", 0.8),
            confidence=d.get("confidence", 0.7),
            state_change=d.get("state_change", ""),
            involved_characters=involved if isinstance(involved, list) else [],
            is_resolved=bool(d.get("is_resolved", 0)),
            resolved_chapter=d.get("resolved_chapter"),
        )
