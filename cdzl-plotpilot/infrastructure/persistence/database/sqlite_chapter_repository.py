"""SQLite Chapter Repository 实现"""
import logging

from typing import Any, Optional, List
from datetime import datetime
from domain.novel.entities.chapter import Chapter
from domain.novel.value_objects.chapter_id import ChapterId
from domain.novel.value_objects.novel_id import NovelId
from domain.novel.repositories.chapter_repository import ChapterRepository
from infrastructure.persistence.database.connection import DatabaseConnection

logger = logging.getLogger(__name__)

class SqliteChapterRepository(ChapterRepository):
    """SQLite Chapter Repository 实现"""

    # 删除章节后重排序号：先加偏移避免 UNIQUE(novel_id, number) 冲突，再整体减回
    _RENUMBER_OFFSET = 1_000_000

    def __init__(self, db: DatabaseConnection):
        self.db = db

    def save(self, chapter: Chapter) -> None:
        """保存章节"""
        sql = """
            INSERT INTO chapters (id, novel_id, number, title, content, outline, status,
                                  tension_score, plot_tension, emotional_tension, pacing_tension,
                                  generation_hint, created_at, updated_at)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT(id) DO UPDATE SET
                title = excluded.title,
                content = excluded.content,
                outline = excluded.outline,
                status = excluded.status,
                tension_score = excluded.tension_score,
                plot_tension = excluded.plot_tension,
                emotional_tension = excluded.emotional_tension,
                pacing_tension = excluded.pacing_tension,
                generation_hint = excluded.generation_hint,
                updated_at = excluded.updated_at
        """
        now = datetime.utcnow().isoformat()
        chapter_id = chapter.id.value if hasattr(chapter.id, 'value') else chapter.id
        novel_id = chapter.novel_id.value if hasattr(chapter.novel_id, 'value') else chapter.novel_id
        status = chapter.status.value if hasattr(chapter.status, 'value') else chapter.status
        self.db.execute(sql, (
            chapter_id,
            novel_id,
            chapter.number,
            chapter.title,
            chapter.content,
            chapter.outline,
            status,
            chapter.tension_score,
            chapter.plot_tension,
            chapter.emotional_tension,
            chapter.pacing_tension,
            getattr(chapter, 'generation_hint', ''),
            now,
            now
        ))
        logger.info(f"Saved chapter: {chapter_id}")

    def get_by_id(self, chapter_id: ChapterId) -> Optional[Chapter]:
        """根据 ID 获取章节"""
        sql = "SELECT * FROM chapters WHERE id = %s"
        row = self.db.fetch_one(sql, (chapter_id.value,))

        if not row:
            return None

        return self._row_to_chapter(row)

    def get_by_novel_and_number(self, novel_id: NovelId, number: int) -> Optional[Chapter]:
        """根据小说 ID 和章节号获取章节"""
        sql = "SELECT * FROM chapters WHERE novel_id = %s AND number = %s"
        row = self.db.fetch_one(sql, (novel_id.value, number))

        if not row:
            return None

        return self._row_to_chapter(row)

    def list_by_novel(self, novel_id: NovelId) -> List[Chapter]:
        """列出小说的所有章节"""
        sql = "SELECT * FROM chapters WHERE novel_id = %s ORDER BY number ASC"
        rows = self.db.fetch_all(sql, (novel_id.value,))

        return [self._row_to_chapter(row) for row in rows]

    def delete(self, chapter_id: ChapterId) -> None:
        """删除章节：单写者内核下 API 线程只入队，由持久化消费者在 writer 上执行。"""
        from infrastructure.persistence.database.write_dispatch import (
            allow_direct_sqlite_writes,
            enqueue_delete_chapter,
            is_sqlite_writer_thread,
        )

        if allow_direct_sqlite_writes() or is_sqlite_writer_thread():
            self.execute_delete_on_writer(chapter_id)
            return

        chapter = self.get_by_id(chapter_id)
        if not chapter:
            logger.warning(f"Chapter not found for deletion: {chapter_id.value}")
            return

        cid = chapter_id.value
        if enqueue_delete_chapter(cid):
            logger.info(
                "章节删除已入队 %s novel=%s number=%s",
                cid,
                chapter.novel_id.value
                if hasattr(chapter.novel_id, "value")
                else chapter.novel_id,
                chapter.number,
            )
            return

        raise RuntimeError("持久化队列未就绪，章节删除未能入队")

    def execute_delete_on_writer(self, chapter_id: ChapterId) -> None:
        """仅在持久化消费者线程或直接写库模式下调用；保持原事务体（含 FK 切换与容错 DELETE）。"""
        chapter = self.get_by_id(chapter_id)
        if not chapter:
            logger.warning(f"Chapter not found for deletion (writer): {chapter_id.value}")
            return

        novel_id = chapter.novel_id.value if hasattr(chapter.novel_id, 'value') else chapter.novel_id
        deleted_number = chapter.number
        cid = chapter_id.value
        now = datetime.utcnow().isoformat()

        with self.db.transaction() as conn:
            self._delete_chapter_transaction_body(
                conn, novel_id, deleted_number, cid, now
            )

        logger.info(
            "Deleted chapter %s novel=%s deleted_number=%s (renumber cascade applied)",
            cid,
            novel_id,
            deleted_number,
        )

    def _delete_chapter_transaction_body(
        self,
        conn: Any,
        novel_id: str,
        deleted_number: int,
        chapter_row_id: str,
        now_iso: str,
    ) -> None:
        d = deleted_number
        off = self._RENUMBER_OFFSET

        conn.cursor().execute(
            """
            UPDATE triples
            SET chapter_number = NULL, updated_at = %s
            WHERE novel_id = %s AND chapter_number = %s
            """,
            (now_iso, novel_id, d),
        )
        conn.cursor().execute(
            "DELETE FROM triple_more_chapters WHERE novel_id = %s AND chapter_number = %s",
            (novel_id, d),
        )

        try:
            conn.cursor().execute(
                "DELETE FROM beat_sheets WHERE chapter_id = %s",
                (chapter_row_id,),
            )
        except Exception:
            pass

        try:
            conn.cursor().execute(
                "DELETE FROM chapter_scenes WHERE chapter_id = %s",
                (chapter_row_id,),
            )
        except Exception:
            pass

        try:
            conn.cursor().execute(
                "DELETE FROM chapter_elements WHERE chapter_id = %s",
                (chapter_row_id,),
            )
        except Exception:
            pass

        conn.cursor().execute(
            "DELETE FROM chapter_style_scores WHERE novel_id = %s AND chapter_number = %s",
            (novel_id, d),
        )
        conn.cursor().execute(
            "DELETE FROM narrative_events WHERE novel_id = %s AND chapter_number = %s",
            (novel_id, d),
        )
        conn.cursor().execute(
            "DELETE FROM voice_vault WHERE novel_id = %s AND chapter_number = %s",
            (novel_id, d),
        )
        conn.cursor().execute(
            """
            DELETE FROM chapter_summaries
            WHERE knowledge_id IN (SELECT id FROM knowledge WHERE novel_id = %s)
              AND chapter_number = %s
            """,
            (novel_id, d),
        )
        conn.cursor().execute(
            """
            DELETE FROM plot_points
            WHERE chapter_number = %s
              AND plot_arc_id IN (SELECT id FROM plot_arcs WHERE novel_id = %s)
            """,
            (d, novel_id),
        )
        conn.cursor().execute(
            """
            DELETE FROM chapter_reviews
            WHERE novel_id = %s AND chapter_number = %s
            """,
            (novel_id, d),
        )
        conn.cursor().execute(
            """
            DELETE FROM story_nodes
            WHERE novel_id = %s AND node_type = 'chapter' AND number = %s
            """,
            (novel_id, d),
        )

        conn.cursor().execute("DELETE FROM chapters WHERE id = %s", (chapter_row_id,))

        cur = conn.cursor().execute(
            """
            SELECT 1 FROM chapters
            WHERE novel_id = %s AND number > %s
            LIMIT 1
            """,
            (novel_id, d),
        )
        needs_shift = cur.fetchone() is not None

        if needs_shift:
            bump = off
            sub = off + 1
            threshold_after_bump = off + d

            conn.cursor().execute(
                """
                UPDATE chapters
                SET number = number + %s, updated_at = %s
                WHERE novel_id = %s AND number > %s
                """,
                (bump, now_iso, novel_id, d),
            )
            conn.cursor().execute(
                """
                UPDATE triples
                SET chapter_number = chapter_number + %s, updated_at = %s
                WHERE novel_id = %s AND chapter_number IS NOT NULL AND chapter_number > %s
                """,
                (bump, now_iso, novel_id, d),
            )
            conn.cursor().execute(
                """
                UPDATE triple_more_chapters
                SET chapter_number = chapter_number + %s
                WHERE novel_id = %s AND chapter_number > %s
                """,
                (bump, novel_id, d),
            )
            conn.cursor().execute(
                """
                UPDATE chapter_reviews
                SET chapter_number = chapter_number + %s, updated_at = %s
                WHERE novel_id = %s AND chapter_number > %s
                """,
                (bump, now_iso, novel_id, d),
            )
            conn.cursor().execute(
                """
                UPDATE chapter_style_scores
                SET chapter_number = chapter_number + %s
                WHERE novel_id = %s AND chapter_number > %s
                """,
                (bump, novel_id, d),
            )
            conn.cursor().execute(
                """
                UPDATE narrative_events
                SET chapter_number = chapter_number + %s
                WHERE novel_id = %s AND chapter_number > %s
                """,
                (bump, novel_id, d),
            )
            conn.cursor().execute(
                """
                UPDATE voice_vault
                SET chapter_number = chapter_number + %s
                WHERE novel_id = %s AND chapter_number > %s
                """,
                (bump, novel_id, d),
            )
            conn.cursor().execute(
                """
                UPDATE chapter_summaries
                SET chapter_number = chapter_number + %s, updated_at = %s
                WHERE knowledge_id IN (SELECT id FROM knowledge WHERE novel_id = %s)
                  AND chapter_number > %s
                """,
                (bump, now_iso, novel_id, d),
            )
            conn.cursor().execute(
                """
                UPDATE plot_points
                SET chapter_number = chapter_number + %s
                WHERE plot_arc_id IN (SELECT id FROM plot_arcs WHERE novel_id = %s)
                  AND chapter_number > %s
                """,
                (bump, novel_id, d),
            )
            conn.cursor().execute(
                """
                UPDATE story_nodes
                SET number = number + %s, updated_at = %s
                WHERE novel_id = %s AND node_type = 'chapter' AND number > %s
                """,
                (bump, now_iso, novel_id, d),
            )

            conn.cursor().execute(
                """
                UPDATE chapters
                SET number = number - %s, updated_at = %s
                WHERE novel_id = %s AND number > %s
                """,
                (sub, now_iso, novel_id, threshold_after_bump),
            )
            conn.cursor().execute(
                """
                UPDATE triples
                SET chapter_number = chapter_number - %s, updated_at = %s
                WHERE novel_id = %s AND chapter_number IS NOT NULL AND chapter_number > %s
                """,
                (sub, now_iso, novel_id, threshold_after_bump),
            )
            conn.cursor().execute(
                """
                UPDATE triple_more_chapters
                SET chapter_number = chapter_number - %s
                WHERE novel_id = %s AND chapter_number > %s
                """,
                (sub, novel_id, threshold_after_bump),
            )
            conn.cursor().execute(
                """
                UPDATE chapter_reviews
                SET chapter_number = chapter_number - %s, updated_at = %s
                WHERE novel_id = %s AND chapter_number > %s
                """,
                (sub, now_iso, novel_id, threshold_after_bump),
            )
            conn.cursor().execute(
                """
                UPDATE chapter_style_scores
                SET chapter_number = chapter_number - %s
                WHERE novel_id = %s AND chapter_number > %s
                """,
                (sub, novel_id, threshold_after_bump),
            )
            conn.cursor().execute(
                """
                UPDATE narrative_events
                SET chapter_number = chapter_number - %s
                WHERE novel_id = %s AND chapter_number > %s
                """,
                (sub, novel_id, threshold_after_bump),
            )
            conn.cursor().execute(
                """
                UPDATE voice_vault
                SET chapter_number = chapter_number - %s
                WHERE novel_id = %s AND chapter_number > %s
                """,
                (sub, novel_id, threshold_after_bump),
            )
            conn.cursor().execute(
                """
                UPDATE chapter_summaries
                SET chapter_number = chapter_number - %s, updated_at = %s
                WHERE knowledge_id IN (SELECT id FROM knowledge WHERE novel_id = %s)
                  AND chapter_number > %s
                """,
                (sub, now_iso, novel_id, threshold_after_bump),
            )
            conn.cursor().execute(
                """
                UPDATE plot_points
                SET chapter_number = chapter_number - %s
                WHERE plot_arc_id IN (SELECT id FROM plot_arcs WHERE novel_id = %s)
                  AND chapter_number > %s
                """,
                (sub, novel_id, threshold_after_bump),
            )
            conn.cursor().execute(
                """
                UPDATE story_nodes
                SET number = number - %s, updated_at = %s
                WHERE novel_id = %s AND node_type = 'chapter' AND number > %s
                """,
                (sub, now_iso, novel_id, threshold_after_bump),
            )

            conn.cursor().execute(
                """
                UPDATE chapter_summaries
                SET id = knowledge_id || '-ch' || CAST(chapter_number AS TEXT), updated_at = %s
                WHERE knowledge_id IN (SELECT id FROM knowledge WHERE novel_id = %s)
                """,
                (now_iso, novel_id),
            )
            conn.cursor().execute(
                """
                UPDATE plot_points
                SET id = plot_arc_id || '-p-' || CAST(chapter_number AS TEXT)
                WHERE plot_arc_id IN (SELECT id FROM plot_arcs WHERE novel_id = %s)
                """,
                (novel_id,),
            )

        conn.cursor().execute(
            """
            UPDATE triples
            SET first_appearance = CASE
                WHEN first_appearance > %s THEN first_appearance - 1
                WHEN first_appearance = %s THEN MAX(1, %s - 1)
                ELSE first_appearance END,
                updated_at = %s
            WHERE novel_id = %s AND first_appearance IS NOT NULL
            """,
            (d, d, d, now_iso, novel_id),
        )

        self._adjust_planning_bounds_after_delete(conn, novel_id, d, now_iso)

        try:
            conn.cursor().execute(
                """
                UPDATE memory_engine_state
                SET last_updated_chapter = CASE
                    WHEN last_updated_chapter > %s THEN last_updated_chapter - 1
                    WHEN last_updated_chapter = %s THEN MAX(0, %s - 1)
                    ELSE last_updated_chapter END,
                    updated_at = %s
                WHERE novel_id = %s
                """,
                (d, d, d, now_iso, novel_id),
            )
        except Exception:
            pass

        self._recompute_act_chapter_bounds(conn, novel_id, now_iso)

    def _adjust_planning_bounds_after_delete(
        self,
        conn: Any,
        novel_id: str,
        d: int,
        now_iso: str,
    ) -> None:
        conn.cursor().execute(
            """
            UPDATE storylines
            SET estimated_chapter_start = CASE
                    WHEN estimated_chapter_start > %s THEN estimated_chapter_start - 1
                    WHEN estimated_chapter_start = %s THEN MAX(1, %s - 1)
                    ELSE estimated_chapter_start END,
                estimated_chapter_end = CASE
                    WHEN estimated_chapter_end > %s THEN estimated_chapter_end - 1
                    WHEN estimated_chapter_end = %s THEN MAX(1, %s - 1)
                    ELSE estimated_chapter_end END,
                updated_at = %s
            WHERE novel_id = %s
            """,
            (d, d, d, d, d, d, now_iso, novel_id),
        )
        conn.cursor().execute(
            """
            UPDATE storyline_milestones
            SET target_chapter_start = CASE
                    WHEN target_chapter_start > %s THEN target_chapter_start - 1
                    WHEN target_chapter_start = %s THEN MAX(1, %s - 1)
                    ELSE target_chapter_start END,
                target_chapter_end = CASE
                    WHEN target_chapter_end > %s THEN target_chapter_end - 1
                    WHEN target_chapter_end = %s THEN MAX(1, %s - 1)
                    ELSE target_chapter_end END
            WHERE storyline_id IN (SELECT id FROM storylines WHERE novel_id = %s)
            """,
            (d, d, d, d, d, d, novel_id),
        )
        conn.cursor().execute(
            """
            UPDATE novels
            SET last_audit_chapter_number = CASE
                    WHEN last_audit_chapter_number IS NULL THEN NULL
                    WHEN last_audit_chapter_number > %s THEN last_audit_chapter_number - 1
                    WHEN last_audit_chapter_number = %s THEN MAX(1, %s - 1)
                    ELSE last_audit_chapter_number END,
                current_chapter_in_act = CASE
                    WHEN current_chapter_in_act > %s THEN current_chapter_in_act - 1
                    WHEN current_chapter_in_act = %s THEN MAX(1, %s - 1)
                    ELSE current_chapter_in_act END,
                current_auto_chapters = CASE
                    WHEN current_auto_chapters > 0 THEN current_auto_chapters - 1
                    ELSE 0 END,
                updated_at = %s
            WHERE id = %s
            """,
            (d, d, d, d, d, d, now_iso, novel_id),
        )

    def _recompute_act_chapter_bounds(
        self,
        conn: Any,
        novel_id: str,
        now_iso: str,
    ) -> None:
        act_rows = conn.cursor().execute(
            """
            SELECT id FROM story_nodes
            WHERE novel_id = %s AND node_type = 'act'
            """,
            (novel_id,),
        ).fetchall()
        for act_row in act_rows:
            act_id = act_row["id"]
            nums = conn.cursor().execute(
                """
                SELECT number FROM story_nodes
                WHERE parent_id = %s AND node_type = 'chapter'
                ORDER BY number ASC
                """,
                (act_id,),
            ).fetchall()
            if not nums:
                conn.cursor().execute(
                    """
                    UPDATE story_nodes
                    SET chapter_start = NULL, chapter_end = NULL, chapter_count = 0,
                        updated_at = %s
                    WHERE id = %s
                    """,
                    (now_iso, act_id),
                )
                continue
            nlist = [int(r["number"]) for r in nums]
            conn.cursor().execute(
                """
                UPDATE story_nodes
                SET chapter_start = %s, chapter_end = %s, chapter_count = %s,
                    updated_at = %s
                WHERE id = %s
                """,
                (min(nlist), max(nlist), len(nlist), now_iso, act_id),
            )

    def exists(self, chapter_id: ChapterId) -> bool:
        """检查章节是否存在"""
        sql = "SELECT 1 FROM chapters WHERE id = %s LIMIT 1"
        row = self.db.fetch_one(sql, (chapter_id.value,))
        return row is not None

    def update_tension_score(self, novel_id: str, chapter_number: int, score: float) -> None:
        """更新章节张力分数"""
        if not 0 <= score <= 100:
            raise ValueError(f"Tension score must be between 0 and 100, got {score}")

        sql = """
            UPDATE chapters
            SET tension_score = %s, updated_at = %s
            WHERE novel_id = %s AND number = %s
        """
        now = datetime.utcnow().isoformat()
        self.db.execute(sql, (score, now, novel_id, chapter_number))
        self.db.get_connection().commit()
        logger.info(f"Updated tension score for novel {novel_id} chapter {chapter_number}: {score}")

    def _row_to_chapter(self, row: dict) -> Chapter:
        """将数据库行转换为 Chapter 实体"""
        from domain.novel.value_objects.novel_id import NovelId
        from domain.novel.entities.chapter import ChapterStatus
        raw_status = row.get('status', 'draft')
        try:
            status = ChapterStatus(raw_status)
        except ValueError:
            status = ChapterStatus.DRAFT
        return Chapter(
            id=row['id'],
            novel_id=NovelId(row['novel_id']),
            number=row['number'],
            title=row['title'],
            content=row['content'],
            outline=row.get('outline', ''),
            status=status,
            tension_score=row.get('tension_score', 50.0),
            plot_tension=row.get('plot_tension', 50.0),
            emotional_tension=row.get('emotional_tension', 50.0),
            pacing_tension=row.get('pacing_tension', 50.0),
            generation_hint=row.get('generation_hint', '') or '',
        )
