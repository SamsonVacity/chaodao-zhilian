"""
Planning Service — 宏规划与持续规划引擎

对标 PlotPilot PlanningModule：
- StoryNode / Storyline / PlotArc / PlotPoint CRUD
- 伏笔注册表 + 自动闭合
- 持续规划引擎：planNextChapter / reconcilePlanVsExecution / weaveStorylines / arcProgressTracking / foreshadowPayoffScheduling
"""

from __future__ import annotations

import json
import re
import logging
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Dict, List, Optional
from uuid import uuid4

from services.llm_service import LLMService

logger = logging.getLogger(__name__)


# ============================================================================
# 内存存储（生产环境应替换为 PostgreSQL）
# ============================================================================

@dataclass
class StoryNodeRecord:
    id: str = field(default_factory=lambda: str(uuid4()))
    novel_id: str = ""
    user_id: str = ""
    parent_id: Optional[str] = None
    title: str = ""
    type: str = "scene"
    description: str = ""
    status: str = "draft"
    sort_order: int = 0
    depth: int = 0
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())


@dataclass
class StorylineRecord:
    id: str = field(default_factory=lambda: str(uuid4()))
    novel_id: str = ""
    user_id: str = ""
    name: str = ""
    description: str = ""
    color: str = "#3b82f6"
    status: str = "active"
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())


@dataclass
class PlotArcRecord:
    id: str = field(default_factory=lambda: str(uuid4()))
    novel_id: str = ""
    user_id: str = ""
    name: str = ""
    type: str = "main"
    description: str = ""
    phases: str = ""
    status: str = "draft"
    progress: int = 0
    total_beats: int = 10
    completed_beats: int = 0
    target_chapters: int = 20
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())


@dataclass
class PlotPointRecord:
    id: str = field(default_factory=lambda: str(uuid4()))
    user_id: str = ""
    novel_id: str = ""
    storyline_id: Optional[str] = None
    chapter_id: Optional[str] = None
    title: str = ""
    description: str = ""
    type: str = "event"
    status: str = "draft"
    sort_order: int = 0
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())


@dataclass
class ForeshadowRecord:
    id: str = field(default_factory=lambda: str(uuid4()))
    novel_id: str = ""
    user_id: str = ""
    title: str = ""
    description: str = ""
    severity: str = "minor"  # minor / moderate / major / critical
    status: str = "planted"  # planted / revealed / abandoned
    plant_chapter_id: Optional[str] = None
    plant_chapter_title: str = ""
    reveal_chapter_id: Optional[str] = None
    reveal_chapter_title: str = ""
    expected_reveal_after: int = 5
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())


# ============================================================================
# 结果数据类
# ============================================================================

@dataclass
class ChapterPlan:
    novel_id: str
    chapter_number: int
    chapter_title: str
    chapter_outline: str
    key_beats: List[str] = field(default_factory=list)
    plot_points_to_advance: List[str] = field(default_factory=list)
    foreshadows_to_plant: List[Dict[str, str]] = field(default_factory=list)
    foreshadows_to_reveal: List[str] = field(default_factory=list)
    character_focus: List[str] = field(default_factory=list)
    tension_target: int = 50
    word_budget: int = 3000
    pacing_note: str = "标准节奏"
    planned_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())


@dataclass
class ForeshadowReveal:
    foreshadow_id: str
    foreshadow_title: str
    confidence: float
    evidence: str


@dataclass
class ForeshadowHealth:
    total: int
    active: int
    revealed: int
    abandoned: int
    stale_count: int
    warnings: List[str]


@dataclass
class ForeshadowStats:
    by_severity: Dict[str, int] = field(default_factory=dict)
    by_status: Dict[str, int] = field(default_factory=dict)
    avg_chapters_to_reveal: float = 0
    closure_rate: float = 0


@dataclass
class ArcProgressReport:
    arc_id: str
    arc_name: str
    progress: int
    expected_progress: int
    on_track: bool
    completed_beats: int
    total_beats: int
    status: str
    suggestion: str


# ============================================================================
# Planning Service
# ============================================================================

STALE_CHAPTER_THRESHOLD = 10


class PlanningService:
    """宏规划与持续规划引擎"""

    def __init__(self, llm_service: LLMService):
        self.llm = llm_service
        # 内存存储
        self._story_nodes: Dict[str, StoryNodeRecord] = {}
        self._storylines: Dict[str, StorylineRecord] = {}
        self._plot_arcs: Dict[str, PlotArcRecord] = {}
        self._plot_points: Dict[str, PlotPointRecord] = {}
        self._foreshadows: Dict[str, ForeshadowRecord] = {}

    # ========================================================================
    # Story Nodes CRUD
    # ========================================================================
    def list_story_nodes(self, novel_id: str, user_id: str) -> List[StoryNodeRecord]:
        return sorted(
            [n for n in self._story_nodes.values() if n.novel_id == novel_id and n.user_id == user_id],
            key=lambda x: x.sort_order,
        )

    def get_story_node(self, node_id: str, user_id: str) -> StoryNodeRecord:
        n = self._story_nodes.get(node_id)
        if not n or n.user_id != user_id:
            raise ValueError("StoryNode not found")
        return n

    def create_story_node(self, user_id: str, novel_id: str, title: str, **kwargs) -> StoryNodeRecord:
        record = StoryNodeRecord(novel_id=novel_id, user_id=user_id, title=title, **kwargs)
        self._story_nodes[record.id] = record
        return record

    def update_story_node(self, node_id: str, user_id: str, **kwargs) -> StoryNodeRecord:
        n = self.get_story_node(node_id, user_id)
        for k, v in kwargs.items():
            if hasattr(n, k):
                setattr(n, k, v)
        n.updated_at = datetime.utcnow().isoformat()
        return n

    def delete_story_node(self, node_id: str, user_id: str) -> bool:
        n = self.get_story_node(node_id, user_id)
        del self._story_nodes[node_id]
        return True

    # ========================================================================
    # Storylines CRUD
    # ========================================================================
    def list_storylines(self, novel_id: str, user_id: str) -> List[StorylineRecord]:
        return sorted(
            [s for s in self._storylines.values() if s.novel_id == novel_id and s.user_id == user_id],
            key=lambda x: x.created_at,
            reverse=True,
        )

    def get_storyline(self, sid: str, user_id: str) -> StorylineRecord:
        s = self._storylines.get(sid)
        if not s or s.user_id != user_id:
            raise ValueError("Storyline not found")
        return s

    def create_storyline(self, user_id: str, novel_id: str, name: str, **kwargs) -> StorylineRecord:
        record = StorylineRecord(novel_id=novel_id, user_id=user_id, name=name, **kwargs)
        self._storylines[record.id] = record
        return record

    def update_storyline(self, sid: str, user_id: str, **kwargs) -> StorylineRecord:
        s = self.get_storyline(sid, user_id)
        for k, v in kwargs.items():
            if hasattr(s, k):
                setattr(s, k, v)
        s.updated_at = datetime.utcnow().isoformat()
        return s

    def delete_storyline(self, sid: str, user_id: str) -> bool:
        s = self.get_storyline(sid, user_id)
        del self._storylines[sid]
        return True

    # ========================================================================
    # Plot Arcs CRUD
    # ========================================================================
    def list_plot_arcs(self, novel_id: str, user_id: str) -> List[PlotArcRecord]:
        return sorted(
            [a for a in self._plot_arcs.values() if a.novel_id == novel_id and a.user_id == user_id],
            key=lambda x: x.created_at,
            reverse=True,
        )

    def get_plot_arc(self, aid: str, user_id: str) -> PlotArcRecord:
        a = self._plot_arcs.get(aid)
        if not a or a.user_id != user_id:
            raise ValueError("PlotArc not found")
        return a

    def create_plot_arc(self, user_id: str, novel_id: str, name: str, **kwargs) -> PlotArcRecord:
        record = PlotArcRecord(novel_id=novel_id, user_id=user_id, name=name, **kwargs)
        self._plot_arcs[record.id] = record
        return record

    def update_plot_arc(self, aid: str, user_id: str, **kwargs) -> PlotArcRecord:
        a = self.get_plot_arc(aid, user_id)
        for k, v in kwargs.items():
            if hasattr(a, k):
                setattr(a, k, v)
        a.updated_at = datetime.utcnow().isoformat()
        return a

    def delete_plot_arc(self, aid: str, user_id: str) -> bool:
        a = self.get_plot_arc(aid, user_id)
        del self._plot_arcs[aid]
        return True

    # ========================================================================
    # Plot Points CRUD
    # ========================================================================
    def list_plot_points(self, novel_id: str, user_id: str) -> List[PlotPointRecord]:
        return sorted(
            [p for p in self._plot_points.values() if p.novel_id == novel_id and p.user_id == user_id],
            key=lambda x: x.sort_order,
        )

    def get_plot_point(self, pid: str, user_id: str) -> PlotPointRecord:
        p = self._plot_points.get(pid)
        if not p or p.user_id != user_id:
            raise ValueError("PlotPoint not found")
        return p

    def create_plot_point(self, user_id: str, novel_id: str, title: str, **kwargs) -> PlotPointRecord:
        record = PlotPointRecord(novel_id=novel_id, user_id=user_id, title=title, **kwargs)
        self._plot_points[record.id] = record
        return record

    def update_plot_point(self, pid: str, user_id: str, **kwargs) -> PlotPointRecord:
        p = self.get_plot_point(pid, user_id)
        for k, v in kwargs.items():
            if hasattr(p, k):
                setattr(p, k, v)
        p.updated_at = datetime.utcnow().isoformat()
        return p

    def delete_plot_point(self, pid: str, user_id: str) -> bool:
        p = self.get_plot_point(pid, user_id)
        del self._plot_points[pid]
        return True

    # ========================================================================
    # Foreshadows CRUD
    # ========================================================================
    def list_foreshadows(self, novel_id: str, user_id: str) -> List[ForeshadowRecord]:
        return sorted(
            [f for f in self._foreshadows.values() if f.novel_id == novel_id and f.user_id == user_id],
            key=lambda x: x.created_at,
            reverse=True,
        )

    def get_foreshadow(self, fid: str, user_id: str) -> ForeshadowRecord:
        f = self._foreshadows.get(fid)
        if not f or f.user_id != user_id:
            raise ValueError("Foreshadow not found")
        return f

    def create_foreshadow(self, user_id: str, novel_id: str, title: str, **kwargs) -> ForeshadowRecord:
        record = ForeshadowRecord(novel_id=novel_id, user_id=user_id, title=title, **kwargs)
        self._foreshadows[record.id] = record
        return record

    def update_foreshadow(self, fid: str, user_id: str, **kwargs) -> ForeshadowRecord:
        f = self.get_foreshadow(fid, user_id)
        for k, v in kwargs.items():
            if hasattr(f, k):
                setattr(f, k, v)
        f.updated_at = datetime.utcnow().isoformat()
        return f

    def delete_foreshadow(self, fid: str, user_id: str) -> bool:
        f = self.get_foreshadow(fid, user_id)
        del self._foreshadows[fid]
        return True

    # ========================================================================
    # 伏笔注册表 + 自动闭合
    # ========================================================================

    def get_active_foreshadows(self, novel_id: str, user_id: str) -> List[ForeshadowRecord]:
        return [
            f for f in self._foreshadows.values()
            if f.novel_id == novel_id and f.user_id == user_id and f.status == "planted"
        ]

    async def detect_foreshadow_reveals(
        self,
        chapter_content: str,
        novel_id: str,
        user_id: str,
    ) -> List[ForeshadowReveal]:
        """LLM 检测新章节中是否有伏笔揭示"""
        if not chapter_content or not chapter_content.strip():
            return []

        active = self.get_active_foreshadows(novel_id, user_id)
        if not active:
            return []

        try:
            response = await self.llm.generate(
                system_prompt=(
                    "你是一位伏笔分析专家。请检查章节中是否揭示了以下活跃伏笔。只返回 JSON 数组：\n"
                    '[{ "foreshadowTitle": "伏笔标题", "revealed": true, "confidence": 0.9, "evidence": "揭示证据" }]'
                ),
                user_prompt=json.dumps({
                    "chapter_content": chapter_content[:5000],
                    "active_foreshadows": [{"id": f.id, "title": f.title, "description": f.description} for f in active],
                }, ensure_ascii=False),
                temperature=0.2,
                max_tokens=1000,
            )
            text = response.get("text", "") or response.get("output", "")
            match = re.search(r"\[[\s\S]*\]", text)
            if not match:
                return []

            items = json.loads(match.group(0))
            reveals: List[ForeshadowReveal] = []
            for item in items:
                if not item.get("revealed"):
                    continue
                matched = next(
                    (f for f in active if f.title.lower() in (item.get("foreshadowTitle", "") or "").lower()),
                    None,
                )
                if matched:
                    reveals.append(ForeshadowReveal(
                        foreshadow_id=matched.id,
                        foreshadow_title=matched.title,
                        confidence=item.get("confidence", 0.5),
                        evidence=item.get("evidence", ""),
                    ))
            return reveals
        except Exception as e:
            logger.warning(f"Foreshadow reveal detection failed: {e}")
            return []

    def auto_close_foreshadow(
        self,
        foreshadow_id: str,
        reveal_chapter_id: str,
        reveal_chapter_title: str,
        user_id: str,
    ) -> ForeshadowRecord:
        f = self.get_foreshadow(foreshadow_id, user_id)
        if f.status != "planted":
            raise ValueError("Foreshadow is not in planted status")
        f.status = "revealed"
        f.reveal_chapter_id = reveal_chapter_id
        f.reveal_chapter_title = reveal_chapter_title
        f.updated_at = datetime.utcnow().isoformat()
        logger.info(f'Foreshadow "{f.title}" auto-closed in chapter {reveal_chapter_title}')
        return f

    async def detect_new_foreshadows(
        self,
        chapter_content: str,
        chapter_id: str,
        chapter_title: str,
        novel_id: str,
        user_id: str,
    ) -> List[ForeshadowRecord]:
        """LLM 从新章节中检测新伏笔"""
        if not chapter_content or not chapter_content.strip():
            return []

        try:
            response = await self.llm.generate(
                system_prompt=(
                    "检测小说章节中是否埋设了新伏笔。只返回 JSON 数组：\n"
                    '[{ "title": "伏笔名称", "description": "伏笔描述", "severity": "minor|moderate|major|critical" }]'
                ),
                user_prompt=chapter_content[:5000],
                temperature=0.3,
                max_tokens=1000,
            )
            text = response.get("text", "") or response.get("output", "")
            match = re.search(r"\[[\s\S]*\]", text)
            if not match:
                return []

            items = json.loads(match.group(0))
            new_foreshadows: List[ForeshadowRecord] = []
            for item in items:
                if not item.get("title"):
                    continue
                record = ForeshadowRecord(
                    novel_id=novel_id,
                    user_id=user_id,
                    title=item["title"],
                    description=item.get("description", ""),
                    severity=item.get("severity", "minor"),
                    status="planted",
                    plant_chapter_id=chapter_id,
                    plant_chapter_title=chapter_title,
                )
                self._foreshadows[record.id] = record
                new_foreshadows.append(record)

            logger.info(f"Detected {len(new_foreshadows)} new foreshadows in chapter {chapter_title}")
            return new_foreshadows
        except Exception as e:
            logger.warning(f"New foreshadow detection failed: {e}")
            return []

    def foreshadow_health_check(self, novel_id: str, user_id: str) -> ForeshadowHealth:
        all_fs = [f for f in self._foreshadows.values() if f.novel_id == novel_id and f.user_id == user_id]
        active = [f for f in all_fs if f.status == "planted"]
        revealed = [f for f in all_fs if f.status == "revealed"]
        abandoned = [f for f in all_fs if f.status == "abandoned"]

        warnings: List[str] = []
        stale_count = 0
        for f in active:
            chapters_ago = len(all_fs)  # approximate — in production use actual chapter count
            if chapters_ago > STALE_CHAPTER_THRESHOLD:
                stale_count += 1
                warnings.append(f'伏笔"{f.title}"已埋设多章未闭合，考虑安排揭示')

        return ForeshadowHealth(
            total=len(all_fs),
            active=len(active),
            revealed=len(revealed),
            abandoned=len(abandoned),
            stale_count=stale_count,
            warnings=warnings,
        )

    def get_foreshadow_stats(self, novel_id: str, user_id: str) -> ForeshadowStats:
        all_fs = [f for f in self._foreshadows.values() if f.novel_id == novel_id and f.user_id == user_id]
        by_severity = {"minor": 0, "major": 0, "critical": 0}
        by_status = {"planted": 0, "revealed": 0, "abandoned": 0}

        for f in all_fs:
            if f.severity in by_severity:
                by_severity[f.severity] += 1
            if f.status in by_status:
                by_status[f.status] += 1

        planted = by_status["planted"]
        closed = by_status["revealed"]
        closure_rate = round((closed / (planted + closed)) * 100) if (planted + closed) > 0 else 0

        return ForeshadowStats(
            by_severity=by_severity,
            by_status=by_status,
            avg_chapters_to_reveal=0,  # approximate
            closure_rate=closure_rate,
        )

    # ========================================================================
    # 持续规划引擎
    # ========================================================================

    async def plan_next_chapter(
        self,
        novel_id: str,
        user_id: str,
        recent_chapters: Optional[List[Dict[str, Any]]] = None,
    ) -> ChapterPlan:
        """基于当前小说状态，通过 LLM 生成下一章蓝图"""
        recent = recent_chapters or []
        next_chapter_number = (recent[0]["number"] + 1) if recent else 1

        plot_points = self.list_plot_points(novel_id, user_id)
        unresolved = [p for p in plot_points if p.status != "resolved"]

        storylines = self.list_storylines(novel_id, user_id)
        active_arcs = [a for a in self._plot_arcs.values() if a.novel_id == novel_id and a.user_id == user_id and a.status == "active"]
        active_foreshadows = self.get_active_foreshadows(novel_id, user_id)

        try:
            response = await self.llm.generate(
                system_prompt=(
                    "你是一位专业的小说规划师。根据当前小说状态，为下一章生成详细的情节规划。返回 JSON：\n"
                    '{\n'
                    '  "chapterTitle": "章节标题",\n'
                    '  "chapterOutline": "章节大纲（200字）",\n'
                    '  "keyBeats": ["节拍1", "节拍2"],\n'
                    '  "plotPointsToAdvance": ["情节点ID"],\n'
                    '  "foreshadowsToPlant": [{"title": "新伏笔", "description": "描述"}],\n'
                    '  "foreshadowsToReveal": ["伏笔ID"],\n'
                    '  "characterFocus": ["角色名"],\n'
                    '  "tensionTarget": 50,\n'
                    '  "wordBudget": 3000,\n'
                    '  "pacingNote": "节奏建议"\n'
                    '}'
                ),
                user_prompt=json.dumps({
                    "next_chapter_number": next_chapter_number,
                    "recent_chapters": [
                        {"number": c.get("number"), "title": c.get("title", ""), "tension": c.get("tension")}
                        for c in recent
                    ],
                    "active_plot_points": [{"id": p.id, "title": p.title, "type": p.type} for p in unresolved],
                    "active_storylines": [{"name": s.name, "status": s.status} for s in storylines],
                    "active_arcs": [{"name": a.name, "progress": a.progress} for a in active_arcs],
                    "active_foreshadows_count": len(active_foreshadows),
                }, ensure_ascii=False),
                temperature=0.5,
                max_tokens=2000,
            )
            text = response.get("text", "") or response.get("output", "")
            match = re.search(r"\{[\s\S]*\}", text)
            if not match:
                return self._fallback_chapter_plan(novel_id, next_chapter_number)

            plan = json.loads(match.group(0))
            return ChapterPlan(
                novel_id=novel_id,
                chapter_number=next_chapter_number,
                chapter_title=plan.get("chapterTitle", f"第{next_chapter_number}章"),
                chapter_outline=plan.get("chapterOutline", ""),
                key_beats=plan.get("keyBeats", []),
                plot_points_to_advance=plan.get("plotPointsToAdvance", []),
                foreshadows_to_plant=plan.get("foreshadowsToPlant", []),
                foreshadows_to_reveal=plan.get("foreshadowsToReveal", []),
                character_focus=plan.get("characterFocus", []),
                tension_target=plan.get("tensionTarget", 50),
                word_budget=plan.get("wordBudget", 3000),
                pacing_note=plan.get("pacingNote", "标准节奏"),
            )
        except Exception as e:
            logger.warning(f"planNextChapter failed: {e}")
            return self._fallback_chapter_plan(novel_id, next_chapter_number)

    def _fallback_chapter_plan(self, novel_id: str, chapter_number: int) -> ChapterPlan:
        return ChapterPlan(
            novel_id=novel_id,
            chapter_number=chapter_number,
            chapter_title=f"第{chapter_number}章",
            chapter_outline="继续推进主线情节，深化角色发展",
            key_beats=["开场", "发展", "转折", "收尾"],
            tension_target=50,
            word_budget=3000,
            pacing_note="标准节奏",
        )

    async def reconcile_plan_vs_execution(
        self,
        novel_id: str,
        chapter_title: str,
        chapter_content: str,
        plan_json: str,
        user_id: str,
    ) -> Dict[str, Any]:
        """计划-执行对比：检测实际章节是否偏离了计划"""
        try:
            response = await self.llm.generate(
                system_prompt=(
                    "你是一位质量控制专家。对比章节计划与实际执行，分析偏离程度。返回 JSON：\n"
                    '{\n'
                    '  "adherenceScore": 85,\n'
                    '  "deviations": ["偏离1"],\n'
                    '  "unplannedElements": ["意外元素1"],\n'
                    '  "missedElements": ["遗漏元素1"],\n'
                    '  "suggestions": ["建议1"],\n'
                    '  "needsReplan": false\n'
                    '}'
                ),
                user_prompt=json.dumps({
                    "chapter_title": chapter_title,
                    "chapter_content": chapter_content[:5000],
                    "plan": plan_json,
                }, ensure_ascii=False),
                temperature=0.3,
                max_tokens=1500,
            )
            text = response.get("text", "") or response.get("output", "")
            match = re.search(r"\{[\s\S]*\}", text)
            if not match:
                return {"adherenceScore": 50, "deviations": [], "unplannedElements": [], "missedElements": [], "suggestions": ["分析结果解析失败"], "needsReplan": False}
            return json.loads(match.group(0))
        except Exception as e:
            logger.warning(f"reconcilePlanVsExecution failed: {e}")
            return {"adherenceScore": 50, "deviations": [], "unplannedElements": [], "missedElements": [], "suggestions": ["分析服务不可用"], "needsReplan": False}

    async def weave_storylines(
        self,
        novel_id: str,
        target_chapter_number: int,
        user_id: str,
    ) -> Dict[str, Any]:
        """多故事线编织建议"""
        storylines = self.list_storylines(novel_id, user_id)
        active = [s for s in storylines if s.status in ("active", "ongoing")]

        if len(active) <= 1:
            return {"novelId": novel_id, "chapterNumber": target_chapter_number, "weavePlan": "只有一条故事线，无需编织", "assignments": []}

        try:
            response = await self.llm.generate(
                system_prompt=(
                    "你是多线程叙事专家。为下一章规划多条故事线的编织方案。返回 JSON：\n"
                    '{\n'
                    '  "weavePlan": "编织策略描述",\n'
                    '  "assignments": [\n'
                    '    {"storylineId": "ID", "storylineName": "名称", "sceneCount": 2, "focusDescription": "聚焦描述", "wordAllocation": 800}\n'
                    '  ],\n'
                    '  "transitionNotes": ["过渡建议"],\n'
                    '  "conflictWarnings": ["潜在冲突"]\n'
                    '}'
                ),
                user_prompt=json.dumps({
                    "chapter_number": target_chapter_number,
                    "storylines": [{"id": s.id, "name": s.name, "description": s.description[:300], "status": s.status} for s in active],
                }, ensure_ascii=False),
                temperature=0.5,
                max_tokens=1500,
            )
            text = response.get("text", "") or response.get("output", "")
            match = re.search(r"\{[\s\S]*\}", text)
            if not match:
                return {"novelId": novel_id, "chapterNumber": target_chapter_number, "weavePlan": "解析失败", "assignments": self._even_split_weave(active)}
            return json.loads(match.group(0))
        except Exception as e:
            logger.warning(f"weaveStorylines failed: {e}")
            return {"novelId": novel_id, "chapterNumber": target_chapter_number, "weavePlan": "编织分析不可用", "assignments": self._even_split_weave(active)}

    def _even_split_weave(self, storylines: List[StorylineRecord]) -> List[Dict[str, Any]]:
        per = max(1, 2000 // max(len(storylines), 1))
        return [{"storylineId": s.id, "storylineName": s.name, "sceneCount": 1, "focusDescription": "均匀分配", "wordAllocation": per} for s in storylines]

    def arc_progress_tracking(self, novel_id: str, user_id: str) -> Dict[str, Any]:
        """情节弧进度跟踪"""
        arcs = [a for a in self._plot_arcs.values() if a.novel_id == novel_id and a.user_id == user_id]
        # total_chapters approximated from plot points
        total_chapters = len(self.list_plot_points(novel_id, user_id))

        reports: List[Dict[str, Any]] = []
        for arc in arcs:
            total_beats = arc.total_beats or 10
            completed = arc.completed_beats or 0
            progress = round((completed / total_beats) * 100) if total_beats > 0 else 0
            expected = min(100, round((total_chapters / max(arc.target_chapters or 20, 1)) * 100)) if total_chapters > 0 else 0

            if progress < expected - 20:
                suggestion = f'情节弧"{arc.name}"进度落后，建议加速推进'
            elif progress > expected + 20:
                suggestion = f'情节弧"{arc.name}"进度超前，检查是否过于仓促'
            else:
                suggestion = f'情节弧"{arc.name}"进度正常'

            reports.append({
                "arcId": arc.id,
                "arcName": arc.name,
                "progress": progress,
                "expectedProgress": expected,
                "onTrack": progress >= expected - 10,
                "completedBeats": completed,
                "totalBeats": total_beats,
                "status": arc.status,
                "suggestion": suggestion,
            })

        return {"novelId": novel_id, "totalChapters": total_chapters, "arcReports": reports}

    def foreshadow_payoff_scheduling(self, novel_id: str, user_id: str) -> Dict[str, Any]:
        """伏笔揭示时机规划"""
        active = self.get_active_foreshadows(novel_id, user_id)
        # approximate current chapter
        current_chapter = len(self.list_plot_points(novel_id, user_id)) or 0

        schedule: List[Dict[str, Any]] = []
        for f in active:
            plant_num = int(f.plant_chapter_id or current_chapter) if f.plant_chapter_id else current_chapter
            ideal_reveal = plant_num + (f.expected_reveal_after or 5)

            if ideal_reveal <= current_chapter:
                urgency = "overdue"
                approach = "立即安排揭示"
            elif ideal_reveal <= current_chapter + 2:
                urgency = "urgent"
                approach = "在接下来2章内揭示"
            elif ideal_reveal <= current_chapter + 5:
                urgency = "planned"
                approach = f"在第{ideal_reveal}章左右揭示"
            else:
                urgency = "distant"
                approach = "可适当延后"

            schedule.append({
                "foreshadowId": f.id,
                "foreshadowTitle": f.title,
                "severity": f.severity,
                "plantedChapter": plant_num,
                "idealRevealChapter": ideal_reveal,
                "urgency": urgency,
                "suggestedApproach": approach,
            })

        urgency_order = {"overdue": 0, "urgent": 1, "planned": 2, "distant": 3}
        schedule.sort(key=lambda x: urgency_order.get(x["urgency"], 4))

        return {
            "novelId": novel_id,
            "currentChapter": current_chapter,
            "activeForeshadowsCount": len(active),
            "schedule": schedule,
        }
