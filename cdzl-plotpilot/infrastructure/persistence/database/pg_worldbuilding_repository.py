"""PostgreSQL 世界观仓储（多用户改造）

表: worldbuilding (由 002_worldbuilding_causal_memory 迁移创建)
"""
from __future__ import annotations

import json
import logging
from datetime import datetime
from typing import Optional

from domain.worldbuilding.worldbuilding import Worldbuilding
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)


class PgWorldbuildingRepository:
    """PostgreSQL 世界观仓储"""

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    async def get_by_novel_id(self, novel_id: str) -> Optional[Worldbuilding]:
        pool = await self._get_pool()
        row = await pool.fetchrow(
            "SELECT * FROM worldbuilding WHERE novel_id = $1",
            novel_id,
        )
        if not row:
            return None

        r = dict(row)
        dimensions_raw = r.get("dimensions")
        if isinstance(dimensions_raw, str):
            try:
                dimensions = json.loads(dimensions_raw)
            except (TypeError, json.JSONDecodeError):
                dimensions = {}
        elif isinstance(dimensions_raw, dict):
            dimensions = dimensions_raw
        else:
            dimensions = {}

        schema_version = int(r.get("schema_version") or 1)

        return Worldbuilding(
            id=r["id"],
            novel_id=r["novel_id"],
            power_system=r.get("power_system") or "",
            physics_rules=r.get("physics_rules") or "",
            magic_tech=r.get("magic_tech") or "",
            terrain=r.get("terrain") or "",
            climate=r.get("climate") or "",
            resources=r.get("resources") or "",
            ecology=r.get("ecology") or "",
            politics=r.get("politics") or "",
            economy=r.get("economy") or "",
            class_system=r.get("class_system") or "",
            history=r.get("history") or "",
            religion=r.get("religion") or "",
            taboos=r.get("taboos") or "",
            food_clothing=r.get("food_clothing") or "",
            language_slang=r.get("language_slang") or "",
            entertainment=r.get("entertainment") or "",
            schema_version=schema_version,
            dimensions=dimensions,
            created_at=r.get("created_at"),
            updated_at=r.get("updated_at"),
        )

    async def save(self, worldbuilding: Worldbuilding) -> None:
        pool = await self._get_pool()
        dimensions = worldbuilding.normalized_dimensions()
        created_at = (
            worldbuilding.created_at.isoformat()
            if isinstance(worldbuilding.created_at, datetime)
            else worldbuilding.created_at
        )

        await pool.execute(
            """
            INSERT INTO worldbuilding (
                id, novel_id,
                power_system, physics_rules, magic_tech,
                terrain, climate, resources, ecology,
                politics, economy, class_system,
                history, religion, taboos,
                food_clothing, language_slang, entertainment,
                schema_version, dimensions,
                created_at, updated_at
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
            ON CONFLICT (novel_id) DO UPDATE SET
                id = EXCLUDED.id,
                power_system = EXCLUDED.power_system,
                physics_rules = EXCLUDED.physics_rules,
                magic_tech = EXCLUDED.magic_tech,
                terrain = EXCLUDED.terrain,
                climate = EXCLUDED.climate,
                resources = EXCLUDED.resources,
                ecology = EXCLUDED.ecology,
                politics = EXCLUDED.politics,
                economy = EXCLUDED.economy,
                class_system = EXCLUDED.class_system,
                history = EXCLUDED.history,
                religion = EXCLUDED.religion,
                taboos = EXCLUDED.taboos,
                food_clothing = EXCLUDED.food_clothing,
                language_slang = EXCLUDED.language_slang,
                entertainment = EXCLUDED.entertainment,
                schema_version = EXCLUDED.schema_version,
                dimensions = EXCLUDED.dimensions,
                updated_at = NOW()
            """,
            worldbuilding.id,
            worldbuilding.novel_id,
            worldbuilding.power_system,
            worldbuilding.physics_rules,
            worldbuilding.magic_tech,
            worldbuilding.terrain,
            worldbuilding.climate,
            worldbuilding.resources,
            worldbuilding.ecology,
            worldbuilding.politics,
            worldbuilding.economy,
            worldbuilding.class_system,
            worldbuilding.history,
            worldbuilding.religion,
            worldbuilding.taboos,
            worldbuilding.food_clothing,
            worldbuilding.language_slang,
            worldbuilding.entertainment,
            int(worldbuilding.schema_version or 2),
            json.dumps(dimensions, ensure_ascii=False),
            created_at,
        )

    async def delete_by_novel_id(self, novel_id: str) -> None:
        pool = await self._get_pool()
        await pool.execute("DELETE FROM worldbuilding WHERE novel_id = $1", novel_id)
