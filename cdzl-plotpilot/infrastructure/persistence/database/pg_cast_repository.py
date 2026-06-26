"""PostgreSQL Cast 仓储实现（多用户改造）

与 SqliteCastRepository 接口对齐，底层使用 asyncpg。
Cast 图谱以 JSONB Blob 存储在 cast_snapshots 表，通过 CastMapper 序列化。
"""
from __future__ import annotations

import json
import logging
from typing import Optional

from domain.cast.aggregates.cast_graph import CastGraph
from domain.cast.repositories.cast_repository import CastRepository
from domain.novel.value_objects.novel_id import NovelId
from infrastructure.persistence.mappers.cast_mapper import CastMapper
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)


class PgCastRepository(CastRepository):
    """PostgreSQL Cast 仓储实现

    Cast 图谱以 JSONB 存储在 cast_snapshots 表。
    使用 CastMapper 进行领域对象 ↔ JSON 序列化/反序列化。
    """

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    async def save(self, cast_graph: CastGraph) -> None:
        """保存 Cast 图谱（JSONB upsert on novel_id）"""
        pool = await self._get_pool()
        novel_id = cast_graph.novel_id.value
        data = CastMapper.to_dict(cast_graph)
        json_data = json.dumps(data, ensure_ascii=False)
        async with pool.acquire() as conn:
            await conn.execute(
                """
                INSERT INTO cast_snapshots (novel_id, data, version, updated_at)
                VALUES ($1, $2::jsonb, 1, NOW())
                ON CONFLICT (novel_id) DO UPDATE SET
                    data = EXCLUDED.data,
                    version = cast_snapshots.version + 1,
                    updated_at = NOW()
                """,
                novel_id,
                json_data,
            )
        logger.info(f"Saved cast graph for novel {novel_id}")

    async def get_by_novel_id(self, novel_id: NovelId) -> Optional[CastGraph]:
        """根据小说 ID 获取 Cast 图谱"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT data FROM cast_snapshots WHERE novel_id = $1",
                novel_id.value,
            )
        if not row:
            logger.debug(f"Cast graph not found for novel {novel_id.value}")
            return None

        try:
            data = row["data"]
            if isinstance(data, str):
                data = json.loads(data)
            cast_graph = CastMapper.from_dict(data, novel_id.value)
            logger.info(f"Loaded cast graph for novel {novel_id.value}")
            return cast_graph
        except Exception as e:
            logger.warning(
                f"Failed to load cast graph for {novel_id.value}: {e}"
            )
            return None

    async def delete(self, novel_id: NovelId) -> None:
        """删除 Cast 图谱"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            await conn.execute(
                "DELETE FROM cast_snapshots WHERE novel_id = $1",
                novel_id.value,
            )
        logger.info(f"Deleted cast graph for novel {novel_id.value}")

    async def exists(self, novel_id: NovelId) -> bool:
        """检查 Cast 图谱是否存在"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT 1 FROM cast_snapshots WHERE novel_id = $1 LIMIT 1",
                novel_id.value,
            )
        return row is not None
