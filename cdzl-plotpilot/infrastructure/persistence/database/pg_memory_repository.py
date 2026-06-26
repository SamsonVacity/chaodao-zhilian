"""PostgreSQL 叙事记忆仓储（多用户改造）

管理 4 张 PG 表：
- narrative_entities: 叙事实体
- memory_atoms: 记忆原子
- memory_projections: 记忆投影
- memory_calibration_actions: 校准操作

表由 002_worldbuilding_causal_memory 迁移创建。
"""
from __future__ import annotations

import json
import logging
from typing import Any, Dict, List, Optional

from domain.memory.entities import (
    MemoryAtom,
    MemoryCalibrationAction,
    MemoryProjection,
    NarrativeEntity,
)
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)


class PgNarrativeMemoryRepository:
    """PostgreSQL 叙事记忆仓储"""

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    async def upsert_entity(self, entity: NarrativeEntity) -> NarrativeEntity:
        pool = await self._get_pool()
        await pool.execute(
            """
            INSERT INTO narrative_entities
            (id, novel_id, entity_type, canonical_name, aliases_json, lifecycle_status, updated_at)
            VALUES ($1,$2,$3,$4,$5,$6,NOW())
            ON CONFLICT (id) DO UPDATE SET
                novel_id = EXCLUDED.novel_id,
                entity_type = EXCLUDED.entity_type,
                canonical_name = EXCLUDED.canonical_name,
                aliases_json = EXCLUDED.aliases_json,
                lifecycle_status = EXCLUDED.lifecycle_status,
                updated_at = NOW()
            """,
            entity.id,
            entity.novel_id,
            entity.entity_type,
            entity.canonical_name,
            json.dumps(entity.aliases, ensure_ascii=False),
            entity.lifecycle_status,
        )
        return entity

    async def upsert_atom(self, atom: MemoryAtom) -> MemoryAtom:
        pool = await self._get_pool()
        payload_json = json.dumps(atom.payload, ensure_ascii=False)

        # PG 没有 INSERT OR IGNORE，使用 ON CONFLICT DO NOTHING
        row = await pool.fetchrow(
            """
            INSERT INTO memory_atoms
            (id, novel_id, entity_id, entity_type, memory_type, scope, source, status,
             payload_json, chapter_number, text_span, confidence, updated_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW())
            ON CONFLICT (id) DO UPDATE SET
                entity_type = $4, scope = $6, status = $8,
                payload_json = $9, confidence = $12, updated_at = NOW()
            RETURNING id
            """,
            atom.id,
            atom.novel_id,
            atom.entity_id,
            atom.entity_type,
            atom.memory_type,
            atom.scope,
            atom.source,
            atom.status,
            payload_json,
            atom.chapter_number,
            atom.text_span,
            atom.confidence,
        )
        if row:
            atom.id = row["id"]
        return atom

    async def get_atoms_for_entity(
        self, novel_id: str, entity_id: str,
        *, statuses: Optional[List[str]] = None,
    ) -> List[MemoryAtom]:
        pool = await self._get_pool()
        params: List[Any] = [novel_id, entity_id]
        status_clause = ""
        if statuses:
            placeholders = ",".join(f"${i+3}" for i in range(len(statuses)))
            status_clause = f"AND status IN ({placeholders})"
            params.extend(statuses)
        rows = await pool.fetch(
            f"""
            SELECT * FROM memory_atoms
            WHERE novel_id = $1 AND entity_id = $2 {status_clause}
            ORDER BY COALESCE(chapter_number, 0) DESC, updated_at DESC
            """,
            *params,
        )
        return [self._row_to_atom(r) for r in rows]

    async def get_candidates_for_chapter(
        self, novel_id: str, chapter_number: int,
    ) -> List[MemoryAtom]:
        pool = await self._get_pool()
        rows = await pool.fetch(
            """
            SELECT * FROM memory_atoms
            WHERE novel_id = $1 AND chapter_number = $2 AND status = 'candidate'
            ORDER BY confidence DESC, updated_at DESC
            """,
            novel_id, chapter_number,
        )
        return [self._row_to_atom(r) for r in rows]

    async def get_atom(self, novel_id: str, atom_id: str) -> Optional[MemoryAtom]:
        pool = await self._get_pool()
        row = await pool.fetchrow(
            "SELECT * FROM memory_atoms WHERE novel_id = $1 AND id = $2",
            novel_id, atom_id,
        )
        return self._row_to_atom(row) if row else None

    async def update_atom_status(
        self, novel_id: str, atom_id: str, status: str,
        *, action: Optional[str] = None, note: str = "",
    ) -> Optional[MemoryAtom]:
        pool = await self._get_pool()
        await pool.execute(
            "UPDATE memory_atoms SET status = $1, updated_at = NOW() WHERE novel_id = $2 AND id = $3",
            status, novel_id, atom_id,
        )
        if action:
            act = MemoryCalibrationAction(
                novel_id=novel_id, atom_id=atom_id, action=action, note=note,
            )
            await pool.execute(
                """
                INSERT INTO memory_calibration_actions (id, novel_id, atom_id, action, note)
                VALUES ($1,$2,$3,$4,$5)
                """,
                act.id, act.novel_id, act.atom_id, act.action, act.note,
            )
        return await self.get_atom(novel_id, atom_id)

    async def save_projection(self, projection: MemoryProjection) -> MemoryProjection:
        pool = await self._get_pool()
        await pool.execute(
            """
            INSERT INTO memory_projections
            (novel_id, entity_id, entity_type, projection_type, version, projection_json, updated_at)
            VALUES ($1,$2,$3,$4,$5,$6,NOW())
            ON CONFLICT (novel_id, entity_id, projection_type) DO UPDATE SET
                entity_type = $3, version = $5, projection_json = $6, updated_at = NOW()
            """,
            projection.novel_id,
            projection.entity_id,
            projection.entity_type,
            projection.projection_type,
            projection.version,
            json.dumps(projection.data, ensure_ascii=False),
        )
        return projection

    async def get_projection(
        self, novel_id: str, entity_id: str, projection_type: str = "character",
    ) -> Optional[MemoryProjection]:
        pool = await self._get_pool()
        row = await pool.fetchrow(
            """
            SELECT * FROM memory_projections
            WHERE novel_id = $1 AND entity_id = $2 AND projection_type = $3
            """,
            novel_id, entity_id, projection_type,
        )
        if not row:
            return None
        r = dict(row)
        proj_json = r.get("projection_json")
        if isinstance(proj_json, str):
            proj_json = json.loads(proj_json)
        return MemoryProjection(
            novel_id=r["novel_id"],
            entity_id=r["entity_id"],
            entity_type=r.get("entity_type", "character"),
            projection_type=r.get("projection_type", projection_type),
            version=int(r.get("version", 1) or 1),
            data=proj_json if isinstance(proj_json, dict) else {},
        )

    @staticmethod
    def _row_to_atom(row) -> MemoryAtom:
        r = dict(row)
        payload_raw = r.get("payload_json")
        if isinstance(payload_raw, str):
            try:
                payload = json.loads(payload_raw)
            except (TypeError, json.JSONDecodeError):
                payload = {}
        elif isinstance(payload_raw, dict):
            payload = payload_raw
        else:
            payload = {}

        return MemoryAtom(
            id=r["id"],
            novel_id=r["novel_id"],
            entity_id=r["entity_id"],
            entity_type=r.get("entity_type", "character"),
            memory_type=r.get("memory_type", "fact"),
            scope=r.get("scope", "global"),
            source=r.get("source", "manual"),
            status=r.get("status", "candidate"),
            payload=payload,
            chapter_number=r.get("chapter_number"),
            text_span=r.get("text_span", ""),
            confidence=float(r.get("confidence", 0.5) or 0.5),
        )
