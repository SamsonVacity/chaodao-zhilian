"""
Novels Service — 小说 CRUD + 统计

对标 PlotPilot NovelsModule：
- 小说创建/查询/更新/删除
- 阶段管理 (updateStage)
- 自动审批模式切换
- 小说统计 (NovelStatistics)
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Dict, List, Optional
from uuid import uuid4

logger = logging.getLogger(__name__)


# ============================================================================
# 数据记录
# ============================================================================

@dataclass
class NovelRecord:
    id: str = field(default_factory=lambda: str(uuid4()))
    user_id: str = ""
    title: str = ""
    slug: str = ""
    author: str = "未知作者"
    target_chapters: int = 0
    premise: str = ""
    autopilot_status: str = "stopped"
    auto_approve_mode: int = 0
    current_stage: str = "planning"
    current_act: int = 0
    current_chapter_in_act: int = 0
    max_auto_chapters: int = 9999
    current_auto_chapters: int = 0
    last_chapter_tension: int = 0
    consecutive_error_count: int = 0
    current_beat_index: int = 0
    autopilot_run_epoch: int = 0
    active_pipeline_step: str = ""
    active_pipeline_run_id: str = ""
    last_stable_stage: str = ""
    beats_completed: int = 0
    last_audit_chapter_number: Optional[int] = None
    last_audit_similarity: Optional[float] = None
    last_audit_drift_alert: int = 0
    last_audit_narrative_ok: int = 1
    last_audit_at: Optional[str] = None
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())


@dataclass
class NovelStatistics:
    total_chapters: int = 0
    total_words: int = 0
    character_count: int = 0
    foreshadow_count: int = 0
    avg_tension: float = 0
    drafts_count: int = 0
    completed_chapters: int = 0
    last_chapter_date: Optional[str] = None


# ============================================================================
# Novels Service
# ============================================================================

class NovelsService:
    """小说管理服务"""

    def __init__(self):
        self._novels: Dict[str, NovelRecord] = {}

    # ========================================================================
    # CRUD
    # ========================================================================

    def list_by_user(self, user_id: str) -> List[NovelRecord]:
        return sorted(
            [n for n in self._novels.values() if n.user_id == user_id],
            key=lambda x: x.updated_at,
            reverse=True,
        )

    def get_by_user(self, novel_id: str, user_id: str) -> NovelRecord:
        n = self._novels.get(novel_id)
        if not n or n.user_id != user_id:
            raise ValueError(f"Novel {novel_id} not found")
        return n

    def create(self, user_id: str, title: str, **kwargs) -> NovelRecord:
        slug = kwargs.pop("slug", "") or self._generate_slug(title)
        record = NovelRecord(user_id=user_id, title=title, slug=slug, **kwargs)
        self._novels[record.id] = record
        logger.info(f"Novel created: {title} ({record.id})")
        return record

    def update(self, novel_id: str, user_id: str, **kwargs) -> NovelRecord:
        n = self.get_by_user(novel_id, user_id)
        for k, v in kwargs.items():
            if hasattr(n, k):
                setattr(n, k, v)
        n.updated_at = datetime.utcnow().isoformat()
        return n

    def delete(self, novel_id: str, user_id: str) -> bool:
        n = self.get_by_user(novel_id, user_id)
        del self._novels[novel_id]
        logger.info(f"Novel deleted: {novel_id}")
        return True

    # ========================================================================
    # 阶段 & 模式管理
    # ========================================================================

    def update_stage(self, novel_id: str, stage: str, user_id: str) -> NovelRecord:
        valid_stages = ("planning", "writing", "review", "completed", "paused")
        if stage not in valid_stages:
            raise ValueError(f"Invalid stage: {stage}. Must be one of {valid_stages}")
        n = self.get_by_user(novel_id, user_id)
        n.current_stage = stage
        n.updated_at = datetime.utcnow().isoformat()
        return n

    def update_auto_approve_mode(self, novel_id: str, mode: bool, user_id: str) -> NovelRecord:
        n = self.get_by_user(novel_id, user_id)
        n.auto_approve_mode = 1 if mode else 0
        n.updated_at = datetime.utcnow().isoformat()
        return n

    # ========================================================================
    # 统计
    # ========================================================================

    def get_statistics(self, novel_id: str, user_id: str) -> NovelStatistics:
        """获取小说统计数据（内存模式返回默认值；生产环境从 DB 查询）"""
        self.get_by_user(novel_id, user_id)
        return NovelStatistics(
            total_chapters=0,
            total_words=0,
            character_count=0,
            foreshadow_count=0,
            avg_tension=0.0,
            drafts_count=0,
            completed_chapters=0,
            last_chapter_date=None,
        )

    # ========================================================================
    # 辅助
    # ========================================================================

    @staticmethod
    def _generate_slug(title: str) -> str:
        import re
        slug = title.lower().strip()
        slug = re.sub(r"[^\w\s-]", "", slug)
        slug = re.sub(r"[\s_]+", "-", slug)
        slug = re.sub(r"-+", "-", slug)
        return slug.strip("-") or "untitled"
