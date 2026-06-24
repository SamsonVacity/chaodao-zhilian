"""PostgreSQL Chapter Repository 实现（多用户改造）

与 SqliteChapterRepository 接口对齐，底层使用 asyncpg。
章节通过 novel_id 外键链式继承用户隔离（不需要直接加 user_id）。
"""
import logging
from datetime import datetime
from typing import Optional, List

from domain.novel.entities.chapter import Chapter, ChapterStatus
from domain.novel.value_objects.chapter_id import ChapterId
from domain.novel.value_objects.novel_id import NovelId
from domain.novel.repositories.chapter_repository import ChapterRepository
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)


class PgChapterRepository(ChapterRepository):
    """PostgreSQL Chapter Repository 实现"""

    _RENUMBER_OFFSET = 1_000_000

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    async def save(self, chapter: Chapter) -> None:
        """保存章节（upsert）"""
        pool = await self._get_pool()
        now = datetime.utcnow()
        chapter_id = chapter.id.value if hasattr(chapter.id, 'value') else chapter.id
        novel_id = chapter.novel_id.value if hasattr(chapter.novel_id, 'value') else chapter.novel_id
        status = chapter.status.value if hasattr(chapter.status, 'value') else chapter.status

        sql = """
            INSERT INTO chapters (id, novel_id, number, title, content, outline, status,
                                  tension_score, generation_hint, created_at, updated_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
            ON CONFLICT (id) DO UPDATE SET
                title = EXCLUDED.title,
                content = EXCLUDED.content,
                outline = EXCLUDED.outline,
                status = EXCLUDED.status,
                tension_score = EXCLUDED.tension_score,
                generation_hint = EXCLUDED.generation_hint,
                updated_at = EXCLUDED.updated_at
        """
        await pool.execute(
            sql,
            chapter_id,
            novel_id,
            chapter.number,
            chapter.title,
            chapter.content,
            chapter.outline,
            status,
            chapter.tension_score,
            getattr(chapter, 'generation_hint', ''),
            now,
            now,
        )
        logger.info(f"Saved chapter: {chapter_id}")

    async def get_by_id(self, chapter_id: ChapterId) -> Optional[Chapter]:
        """根据 ID 获取章节"""
        pool = await self._get_pool()
        row = await pool.fetchrow(
            "SELECT * FROM chapters WHERE id = $1", chapter_id.value
        )
        if not row:
            return None
        return self._row_to_chapter(row)

    async def get_by_novel_and_number(self, novel_id: NovelId, number: int) -> Optional[Chapter]:
        """根据小说 ID 和章节号获取章节"""
        pool = await self._get_pool()
        row = await pool.fetchrow(
            "SELECT * FROM chapters WHERE novel_id = $1 AND number = $2",
            novel_id.value, number,
        )
        if not row:
            return None
        return self._row_to_chapter(row)

    async def list_by_novel(self, novel_id: NovelId) -> List[Chapter]:
        """列出小说的所有章节"""
        pool = await self._get_pool()
        rows = await pool.fetch(
            "SELECT * FROM chapters WHERE novel_id = $1 ORDER BY number ASC",
            novel_id.value,
        )
        return [self._row_to_chapter(row) for row in rows]

    async def delete(self, chapter_id: ChapterId) -> None:
        """删除章节"""
        pool = await self._get_pool()
        await pool.execute("DELETE FROM chapters WHERE id = $1", chapter_id.value)

    async def delete_by_novel(self, novel_id: NovelId) -> None:
        """删除小说的所有章节"""
        pool = await self._get_pool()
        await pool.execute("DELETE FROM chapters WHERE novel_id = $1", novel_id.value)

    async def count_by_novel(self, novel_id: NovelId) -> int:
        """统计小说的章节数"""
        pool = await self._get_pool()
        row = await pool.fetchrow(
            "SELECT COUNT(*) as cnt FROM chapters WHERE novel_id = $1",
            novel_id.value,
        )
        return row['cnt'] if row else 0

    def _row_to_chapter(self, row) -> Chapter:
        """将 asyncpg.Record 行转换为 Chapter 实体"""
        raw_status = row.get('status', 'draft')
        try:
            status = ChapterStatus(raw_status)
        except ValueError:
            status = ChapterStatus.DRAFT

        chapter_id = ChapterId(row['id'])
        novel_id = NovelId(row['novel_id'])

        return Chapter(
            id=chapter_id,
            novel_id=novel_id,
            number=row['number'],
            title=row.get('title', '') or '',
            content=row.get('content', '') or '',
            outline=row.get('outline', '') or '',
            status=status,
            tension_score=row.get('tension_score', 50.0),
        )
