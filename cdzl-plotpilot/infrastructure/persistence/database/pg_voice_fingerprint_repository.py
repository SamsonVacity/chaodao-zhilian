"""PostgreSQL 文风指纹仓储。

多用户改造：将文风指纹数据持久化到 voice_fingerprint 表。
"""

from __future__ import annotations

import uuid
import logging
from datetime import datetime, timezone
from typing import Optional

from domain.novel.repositories.voice_fingerprint_repository import VoiceFingerprintRepository

logger = logging.getLogger(__name__)


class PgVoiceFingerprintRepository(VoiceFingerprintRepository):
    """PostgreSQL 文风指纹仓储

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

    async def get_by_novel(
        self, novel_id: str, pov_character_id: Optional[str] = None
    ) -> Optional[dict]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            if pov_character_id:
                row = await conn.fetchrow(
                    """SELECT * FROM voice_fingerprint
                       WHERE novel_id = $1 AND pov_character_id = $2""",
                    novel_id, pov_character_id,
                )
            else:
                row = await conn.fetchrow(
                    """SELECT * FROM voice_fingerprint
                       WHERE novel_id = $1
                       ORDER BY last_updated DESC
                       LIMIT 1""",
                    novel_id,
                )
        return dict(row) if row else None

    async def upsert(
        self,
        novel_id: str,
        fingerprint_data: dict,
        pov_character_id: Optional[str] = None,
    ) -> str:
        pool = await self._get_pool()
        now = self._now()

        # 尝试查找已有记录
        async with pool.acquire() as conn:
            if pov_character_id:
                existing = await conn.fetchrow(
                    """SELECT fingerprint_id FROM voice_fingerprint
                       WHERE novel_id = $1 AND pov_character_id = $2""",
                    novel_id, pov_character_id,
                )
            else:
                existing = await conn.fetchrow(
                    """SELECT fingerprint_id FROM voice_fingerprint
                       WHERE novel_id = $1 AND pov_character_id IS NULL""",
                    novel_id,
                )

            if existing:
                fid = existing["fingerprint_id"]
                await conn.execute(
                    """UPDATE voice_fingerprint SET
                           adjective_density = $1,
                           avg_sentence_length = $2,
                           sentence_count = $3,
                           sample_count = $4,
                           last_updated = $5
                       WHERE fingerprint_id = $6""",
                    fingerprint_data.get("adjective_density"),
                    fingerprint_data.get("avg_sentence_length"),
                    fingerprint_data.get("sentence_count"),
                    fingerprint_data.get("sample_count"),
                    now,
                    fid,
                )
            else:
                fid = str(uuid.uuid4())
                await conn.execute(
                    """INSERT INTO voice_fingerprint (
                           fingerprint_id, novel_id, pov_character_id,
                           adjective_density, avg_sentence_length,
                           sentence_count, sample_count, last_updated)
                       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)""",
                    fid, novel_id, pov_character_id,
                    fingerprint_data.get("adjective_density"),
                    fingerprint_data.get("avg_sentence_length"),
                    fingerprint_data.get("sentence_count"),
                    fingerprint_data.get("sample_count"),
                    now,
                )

        return fid
