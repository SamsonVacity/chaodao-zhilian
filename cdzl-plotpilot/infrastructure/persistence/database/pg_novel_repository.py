"""PostgreSQL Novel Repository 实现（多用户改造）

与 SqliteNovelRepository 实现相同的 NovelRepository 抽象接口，
但底层使用 asyncpg 连接 PostgreSQL（与超导智联共享数据库实例）。

核心差异：
1. SQL 占位符 ? → $1, $2, ...
2. datetime('now') → NOW()
3. JSON 字段使用 JSONB（PostgreSQL 原生支持）
4. 多用户隔离：list_by_user / get_by_id_and_user 方法

注：本实现为异步方法（asyncpg 为异步驱动）。
    SqliteNovelRepository 为同步方法。
    路由层通过 Depends(get_current_user) 注入 user_id 后调用对应方法。
"""
import json
import logging
from datetime import datetime
from typing import Optional, List

from domain.novel.entities.novel import Novel, AutopilotStatus, NovelStage
from domain.novel.value_objects.novel_id import NovelId
from domain.novel.value_objects.generation_preferences import GenerationPreferences
from domain.novel.repositories.novel_repository import NovelRepository
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)


class PgNovelRepository(NovelRepository):
    """PostgreSQL Novel Repository 实现（多用户改造）

    使用 asyncpg 连接池，所有方法为异步（async/await）。
    与 SqliteNovelRepository 接口对齐，但 SQL 语法适配 PostgreSQL。
    """

    def __init__(self, pool=None):
        """初始化

        Args:
            pool: asyncpg.Pool 实例（可选，延迟初始化时传 None）
        """
        self._pool = pool

    async def _get_pool(self):
        """获取连接池（延迟初始化）"""
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    async def save(self, novel: Novel) -> None:
        """保存小说（upsert）

        Novel.user_id 自动写入 novels.user_id 列。
        """
        pool = await self._get_pool()
        now = datetime.utcnow()
        novel_id = novel.novel_id.value if hasattr(novel, 'novel_id') else novel.id
        slug = novel_id
        premise = getattr(novel, 'premise', '')
        author = getattr(novel, 'author', '未知作者')
        user_id = getattr(novel, 'user_id', '') or ''

        _ap = getattr(novel, 'autopilot_status', 'stopped')
        autopilot_status = _ap.value if isinstance(_ap, AutopilotStatus) else _ap
        auto_approve_mode = getattr(novel, 'auto_approve_mode', False)
        _cs = getattr(novel, 'current_stage', 'planning')
        current_stage = _cs.value if isinstance(_cs, NovelStage) else _cs

        laqs = getattr(novel, "last_audit_quality_scores", {}) or {}
        lai = getattr(novel, "last_audit_issues", []) or []
        _gp = getattr(novel, "generation_prefs", None)
        if _gp is not None and hasattr(_gp, "to_dict"):
            gen_prefs = _gp.to_dict()
        else:
            gen_prefs = GenerationPreferences().to_dict()

        sql = """
            INSERT INTO novels (
                id, user_id, title, slug, author, target_chapters, premise,
                autopilot_status, auto_approve_mode, current_stage, current_act,
                current_chapter_in_act, max_auto_chapters, current_auto_chapters,
                last_chapter_tension, consecutive_error_count, current_beat_index,
                beats_completed, last_audit_chapter_number, last_audit_similarity,
                last_audit_drift_alert, last_audit_narrative_ok, last_audit_at,
                last_audit_vector_stored, last_audit_foreshadow_stored,
                last_audit_triples_extracted, last_audit_quality_scores,
                last_audit_issues, target_words_per_chapter, audit_progress,
                generation_prefs_json, created_at, updated_at
            )
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33)
            ON CONFLICT (id) DO UPDATE SET
                user_id = EXCLUDED.user_id,
                title = EXCLUDED.title,
                slug = EXCLUDED.slug,
                author = EXCLUDED.author,
                target_chapters = EXCLUDED.target_chapters,
                premise = EXCLUDED.premise,
                autopilot_status = EXCLUDED.autopilot_status,
                auto_approve_mode = EXCLUDED.auto_approve_mode,
                current_stage = EXCLUDED.current_stage,
                current_act = EXCLUDED.current_act,
                current_chapter_in_act = EXCLUDED.current_chapter_in_act,
                max_auto_chapters = EXCLUDED.max_auto_chapters,
                current_auto_chapters = EXCLUDED.current_auto_chapters,
                last_chapter_tension = EXCLUDED.last_chapter_tension,
                consecutive_error_count = EXCLUDED.consecutive_error_count,
                current_beat_index = EXCLUDED.current_beat_index,
                beats_completed = EXCLUDED.beats_completed,
                last_audit_chapter_number = EXCLUDED.last_audit_chapter_number,
                last_audit_similarity = EXCLUDED.last_audit_similarity,
                last_audit_drift_alert = EXCLUDED.last_audit_drift_alert,
                last_audit_narrative_ok = EXCLUDED.last_audit_narrative_ok,
                last_audit_at = EXCLUDED.last_audit_at,
                last_audit_vector_stored = EXCLUDED.last_audit_vector_stored,
                last_audit_foreshadow_stored = EXCLUDED.last_audit_foreshadow_stored,
                last_audit_triples_extracted = EXCLUDED.last_audit_triples_extracted,
                last_audit_quality_scores = EXCLUDED.last_audit_quality_scores,
                last_audit_issues = EXCLUDED.last_audit_issues,
                target_words_per_chapter = EXCLUDED.target_words_per_chapter,
                audit_progress = EXCLUDED.audit_progress,
                generation_prefs_json = EXCLUDED.generation_prefs_json,
                updated_at = EXCLUDED.updated_at
        """
        await pool.execute(
            sql,
            novel_id,
            user_id,
            novel.title,
            slug,
            author,
            novel.target_chapters,
            premise,
            autopilot_status,
            1 if auto_approve_mode else 0,
            current_stage,
            getattr(novel, 'current_act', 0),
            getattr(novel, 'current_chapter_in_act', 0),
            getattr(novel, 'max_auto_chapters', 9999),
            getattr(novel, 'current_auto_chapters', 0),
            getattr(novel, 'last_chapter_tension', 0),
            getattr(novel, 'consecutive_error_count', 0),
            getattr(novel, 'current_beat_index', 0),
            1 if getattr(novel, 'beats_completed', False) else 0,
            getattr(novel, 'last_audit_chapter_number', None),
            getattr(novel, 'last_audit_similarity', None),
            1 if getattr(novel, 'last_audit_drift_alert', False) else 0,
            1 if getattr(novel, 'last_audit_narrative_ok', True) else 0,
            getattr(novel, 'last_audit_at', None),
            1 if getattr(novel, 'last_audit_vector_stored', False) else 0,
            1 if getattr(novel, 'last_audit_foreshadow_stored', False) else 0,
            1 if getattr(novel, 'last_audit_triples_extracted', False) else 0,
            json.dumps(laqs) if laqs else None,
            json.dumps(lai) if lai else None,
            getattr(novel, 'target_words_per_chapter', 2500),
            getattr(novel, 'audit_progress', None),
            json.dumps(gen_prefs, ensure_ascii=False),
            now,
            now,
        )

    async def async_save(self, novel: Novel) -> None:
        """异步保存小说（守护进程使用）"""
        await self.save(novel)

    def patch(self, novel_id: NovelId, **fields) -> None:
        """增量更新小说字段（同步包装异步实现）

        注：PostgreSQL 版本通过事件循环运行异步 SQL。
        保留同步签名以兼容接口，但内部使用 asyncio.run。
        """
        import asyncio

        async def _patch():
            pool = await self._get_pool()
            if not fields:
                return
            processed = {}
            for key, value in fields.items():
                if isinstance(value, AutopilotStatus):
                    processed[key] = value.value
                elif isinstance(value, NovelStage):
                    processed[key] = value.value
                elif isinstance(value, bool):
                    processed[key] = 1 if value else 0
                elif isinstance(value, (dict, list)):
                    processed[key] = json.dumps(value)
                else:
                    processed[key] = value
            processed["updated_at"] = datetime.utcnow()

            set_clauses = [f"{key} = ${i+1}" for i, key in enumerate(processed.keys())]
            values = list(processed.values())
            values.append(novel_id.value)

            sql = f"UPDATE novels SET {', '.join(set_clauses)} WHERE id = ${len(values)}"
            await pool.execute(sql, *values)

        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                # 已在事件循环中，创建 task
                asyncio.ensure_future(_patch())
            else:
                loop.run_until_complete(_patch())
        except RuntimeError:
            asyncio.run(_patch())

    async def get_by_id(self, novel_id: NovelId) -> Optional[Novel]:
        """根据 ID 获取小说（管理员/守护进程使用，不校验所有权）"""
        pool = await self._get_pool()
        row = await pool.fetchrow(
            "SELECT * FROM novels WHERE id = $1", novel_id.value
        )
        if not row:
            return None
        return self._row_to_novel(novel_id, row)

    async def get_by_id_and_user(self, novel_id: NovelId, user_id: str) -> Optional[Novel]:
        """根据 ID + 用户 ID 获取小说（所有权校验）

        无权限返回 None。
        """
        pool = await self._get_pool()
        row = await pool.fetchrow(
            "SELECT * FROM novels WHERE id = $1 AND user_id = $2",
            novel_id.value, user_id,
        )
        if not row:
            return None
        return self._row_to_novel(novel_id, row)

    async def list_all(self) -> List[Novel]:
        """列出所有小说（管理员使用）"""
        pool = await self._get_pool()
        rows = await pool.fetch(
            "SELECT * FROM novels ORDER BY created_at DESC"
        )
        return [self._row_to_novel(NovelId(row['id']), row) for row in rows]

    async def list_by_user(self, user_id: str) -> List[Novel]:
        """列出指定用户的所有小说（普通用户使用，多用户隔离）"""
        pool = await self._get_pool()
        rows = await pool.fetch(
            "SELECT * FROM novels WHERE user_id = $1 ORDER BY created_at DESC",
            user_id,
        )
        return [self._row_to_novel(NovelId(row['id']), row) for row in rows]

    async def find_by_autopilot_status(self, status) -> List[Novel]:
        """根据自动驾驶状态查询小说（守护进程使用，跨用户）"""
        status_val = status.value if isinstance(status, AutopilotStatus) else status
        pool = await self._get_pool()
        rows = await pool.fetch(
            "SELECT * FROM novels WHERE autopilot_status = $1 ORDER BY updated_at DESC",
            status_val,
        )
        return [self._row_to_novel(NovelId(row['id']), row) for row in rows]

    async def delete(self, novel_id: NovelId) -> None:
        """删除小说（级联删除所有关联数据）"""
        pool = await self._get_pool()
        await pool.execute("DELETE FROM novels WHERE id = $1", novel_id.value)
        logger.info(f"Deleted novel: {novel_id.value}")

    async def exists(self, novel_id: NovelId) -> bool:
        """检查小说是否存在"""
        pool = await self._get_pool()
        row = await pool.fetchrow(
            "SELECT 1 FROM novels WHERE id = $1 LIMIT 1", novel_id.value
        )
        return row is not None

    def _row_to_novel(self, novel_id: NovelId, row) -> Novel:
        """将 asyncpg.Record 行转换为 Novel 实体"""
        raw_status = row.get('autopilot_status', 'stopped')
        try:
            autopilot_status = AutopilotStatus(raw_status)
        except ValueError:
            autopilot_status = AutopilotStatus.STOPPED

        raw_stage = row.get('current_stage', 'planning')
        try:
            current_stage = NovelStage(raw_stage)
        except ValueError:
            current_stage = NovelStage.PLANNING

        _lad = row.get("last_audit_drift_alert")
        _lano = row.get("last_audit_narrative_ok")

        laqs_json = row.get("last_audit_quality_scores")
        laqs = json.loads(laqs_json) if laqs_json else {}
        lai_json = row.get("last_audit_issues")
        lai = json.loads(lai_json) if lai_json else []

        gen_prefs_json = row.get("generation_prefs_json")
        generation_prefs = GenerationPreferences.from_json(gen_prefs_json)

        return Novel(
            id=novel_id,
            title=row['title'],
            author=row.get('author', '未知作者'),
            target_chapters=row.get('target_chapters', 0),
            premise=row.get('premise', ''),
            autopilot_status=autopilot_status,
            auto_approve_mode=bool(row.get('auto_approve_mode', 0)),
            current_stage=current_stage,
            current_act=row.get('current_act', 0),
            current_chapter_in_act=row.get('current_chapter_in_act', 0),
            max_auto_chapters=row.get('max_auto_chapters', 9999),
            current_auto_chapters=row.get('current_auto_chapters', 0),
            last_chapter_tension=row.get('last_chapter_tension', 0),
            consecutive_error_count=row.get('consecutive_error_count', 0),
            current_beat_index=row.get('current_beat_index', 0),
            autopilot_run_epoch=row.get("autopilot_run_epoch", 0),
            active_pipeline_step=row.get("active_pipeline_step", "") or "",
            active_pipeline_run_id=row.get("active_pipeline_run_id", "") or "",
            last_stable_stage=row.get("last_stable_stage", "") or "",
            beats_completed=bool(row.get('beats_completed', 0)),
            last_audit_chapter_number=row.get("last_audit_chapter_number"),
            last_audit_similarity=row.get("last_audit_similarity"),
            last_audit_drift_alert=bool(_lad) if _lad is not None else False,
            last_audit_narrative_ok=bool(_lano) if _lano is not None else True,
            last_audit_at=row.get("last_audit_at"),
            last_audit_vector_stored=bool(row.get("last_audit_vector_stored", 0)),
            last_audit_foreshadow_stored=bool(row.get("last_audit_foreshadow_stored", 0)),
            last_audit_triples_extracted=bool(row.get("last_audit_triples_extracted", 0)),
            last_audit_quality_scores=laqs,
            last_audit_issues=lai,
            target_words_per_chapter=row.get("target_words_per_chapter", 2500),
            audit_progress=row.get("audit_progress"),
            generation_prefs=generation_prefs,
            user_id=row.get("user_id", "") or "",
        )
