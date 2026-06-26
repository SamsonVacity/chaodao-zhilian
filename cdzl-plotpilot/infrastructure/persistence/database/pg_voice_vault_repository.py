"""PostgreSQL 文风金库仓储。

多用户改造：将文风样本持久化到 voice_vault 表。
"""

from __future__ import annotations

import uuid
import logging
from datetime import datetime, timezone
from typing import List, Optional

from domain.novel.repositories.voice_vault_repository import VoiceVaultRepository

logger = logging.getLogger(__name__)


class PgVoiceVaultRepository(VoiceVaultRepository):
    """PostgreSQL 文风金库仓储

    注意：抽象接口定义的是同步方法（sync），但 PG 实现使用 async。
    在 PG 路径的调用方必须使用 await。
    """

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

    async def append_sample(
        self,
        novel_id: str,
        chapter_number: int,
        scene_type: Optional[str],
        ai_original: str,
        author_refined: str,
        diff_analysis: str,
    ) -> str:
        sample_id = str(uuid.uuid4())
        now = self._now()
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            await conn.execute(
                """INSERT INTO voice_vault (
                       sample_id, novel_id, chapter_number, scene_type,
                       ai_original, author_refined, diff_analysis, created_at)
                   VALUES ($1,$2,$3,$4,$5,$6,$7,$8)""",
                sample_id, novel_id, chapter_number, scene_type,
                ai_original, author_refined, diff_analysis, now,
            )
        return sample_id

    async def list_samples(
        self, novel_id: str, limit: Optional[int] = None
    ) -> List[dict]:
        pool = await self._get_pool()
        sql = """SELECT sample_id, novel_id, chapter_number, scene_type,
                        ai_original, author_refined, diff_analysis, created_at
                 FROM voice_vault
                 WHERE novel_id = $1
                 ORDER BY created_at DESC"""
        if limit is not None:
            sql += f" LIMIT {int(limit)}"
        async with pool.acquire() as conn:
            rows = await conn.fetch(sql, novel_id)
        return [dict(r) for r in rows]

    async def get_sample_count(self, novel_id: str) -> int:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT COUNT(*) AS cnt FROM voice_vault WHERE novel_id = $1",
                novel_id,
            )
        return row["cnt"] if row else 0

    async def get_by_novel(
        self, novel_id: str, pov_character_id: Optional[str] = None
    ) -> List[dict]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """SELECT sample_id, novel_id, chapter_number, scene_type,
                          ai_original, author_refined, diff_analysis, created_at
                   FROM voice_vault
                   WHERE novel_id = $1
                   ORDER BY created_at DESC""",
                novel_id,
            )
        # 返回包含 content 字段的字典列表（调用方期望 content 字段）
        result = []
        for r in rows:
            d = dict(r)
            # 调用方通常使用 author_refined（作者改稿）作为内容
            d["content"] = d.get("author_refined", "") or d.get("ai_original", "")
            result.append(d)
        return result
