"""PostgreSQL Knowledge Repository 实现（多用户改造）

与 SqliteKnowledgeRepository 接口对齐，底层使用 asyncpg。
管理知识主表 + 章节摘要子表，三元组由 TripleRepository 独立管理。

核心差异：
1. SQL 占位符 ? → $1, $2, ...
2. 使用 JSONB 原生支持
3. 异步 asyncpg 驱动
"""
from __future__ import annotations

import json
import logging
from datetime import datetime
from typing import List, Optional

from domain.knowledge.story_knowledge import StoryKnowledge
from domain.knowledge.chapter_summary import ChapterSummary
from domain.knowledge.knowledge_triple import KnowledgeTriple
from domain.knowledge.repositories.knowledge_repository import KnowledgeRepository
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)


class PgKnowledgeRepository(KnowledgeRepository):
    """PostgreSQL Knowledge Repository 实现"""

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    @staticmethod
    def _now():
        return datetime.utcnow()

    # ── CRUD 方法 ──────────────────────────────────────────────

    async def save(self, knowledge: StoryKnowledge) -> None:
        """保存知识图谱（主表 + 章节摘要子表）

        三元组由 TripleRepository 独立管理，此处不写入。
        """
        pool = await self._get_pool()
        novel_id = knowledge.novel_id
        now = self._now()

        # 1. Upsert knowledge 主表
        knowledge_id = f"kn-{novel_id}"
        await pool.execute(
            """
            INSERT INTO knowledge (id, novel_id, version, premise_lock, created_at, updated_at)
            VALUES ($1, $2, $3, $4, $5, $6)
            ON CONFLICT (id) DO UPDATE SET
                version = EXCLUDED.version,
                premise_lock = EXCLUDED.premise_lock,
                updated_at = EXCLUDED.updated_at
            """,
            knowledge_id,
            novel_id,
            knowledge.version,
            knowledge.premise_lock or "",
            now,
            now,
        )

        # 2. 清理旧章节摘要
        await pool.execute(
            "DELETE FROM chapter_summaries WHERE knowledge_id = $1",
            knowledge_id,
        )

        # 3. 写入章节摘要
        for summary in knowledge.chapters:
            await pool.execute(
                """
                INSERT INTO chapter_summaries
                (id, knowledge_id, chapter_number, summary, key_events,
                 open_threads, consistency_note, beat_sections, micro_beats,
                 sync_status, created_at, updated_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
                """,
                f"cs-{novel_id}-{summary.chapter_id}",
                knowledge_id,
                summary.chapter_id,
                getattr(summary, "summary", "") or "",
                getattr(summary, "key_events", "") or "",
                getattr(summary, "open_threads", "") or "",
                getattr(summary, "consistency_note", "") or "",
                getattr(summary, "beat_sections", "") or "",
                getattr(summary, "micro_beats", "") or "",
                getattr(summary, "sync_status", "draft") or "draft",
                now,
                now,
            )

        logger.info("Saved knowledge: novel=%s, chapters=%d, facts=%d",
                     novel_id, len(knowledge.chapters), len(knowledge.facts))

    async def get_by_novel_id(self, novel_id: str) -> Optional[StoryKnowledge]:
        """根据小说 ID 获取知识图谱"""
        pool = await self._get_pool()
        knowledge_id = f"kn-{novel_id}"

        row = await pool.fetchrow(
            "SELECT * FROM knowledge WHERE novel_id = $1", novel_id
        )
        if not row:
            return None

        # 加载章节摘要
        cs_rows = await pool.fetch(
            "SELECT * FROM chapter_summaries WHERE knowledge_id = $1 ORDER BY chapter_number",
            knowledge_id,
        )
        chapters = []
        for cs in cs_rows:
            chapters.append(ChapterSummary(
                chapter_id=cs["chapter_number"],
                summary=cs.get("summary", "") or "",
                key_events=cs.get("key_events", "") or "",
                open_threads=cs.get("open_threads", "") or "",
                consistency_note=cs.get("consistency_note", "") or "",
            ))

        # 加载三元组（从 triples 表）
        triple_rows = await pool.fetch(
            "SELECT * FROM triples WHERE novel_id = $1", novel_id
        )
        facts = []
        for tr in triple_rows:
            facts.append(KnowledgeTriple(
                id=tr["id"],
                subject=tr["subject"],
                predicate=tr["predicate"],
                object=tr["object"],
                chapter_id=tr.get("chapter_number"),
                note=tr.get("note"),
                entity_type=tr.get("entity_type"),
                importance=tr.get("importance"),
                source_type=tr.get("source_type"),
                confidence=tr.get("confidence"),
                is_starred=bool(tr.get("is_starred", 0)),
            ))

        return StoryKnowledge(
            novel_id=novel_id,
            version=row.get("version", 1),
            premise_lock=row.get("premise_lock") or "",
            chapters=chapters,
            facts=facts,
        )

    async def exists(self, novel_id: str) -> bool:
        """检查知识图谱是否存在"""
        pool = await self._get_pool()
        row = await pool.fetchrow(
            "SELECT 1 FROM knowledge WHERE novel_id = $1 LIMIT 1", novel_id
        )
        return row is not None

    async def delete(self, novel_id: str) -> None:
        """删除知识图谱（含关联子表）"""
        pool = await self._get_pool()
        knowledge_id = f"kn-{novel_id}"

        # 删除子表数据
        await pool.execute(
            "DELETE FROM chapter_summaries WHERE knowledge_id = $1", knowledge_id
        )
        await pool.execute(
            "DELETE FROM triples WHERE novel_id = $1", novel_id
        )
        # 删除主表
        await pool.execute(
            "DELETE FROM knowledge WHERE novel_id = $1", novel_id
        )
        logger.info("Deleted knowledge: novel=%s", novel_id)
