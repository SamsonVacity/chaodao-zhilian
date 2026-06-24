"""
Planning Router — 宏规划与持续规划 API

端点：
- StoryNode / Storyline / PlotArc / PlotPoint / Foreshadow CRUD
- 伏笔注册表：detect-reveals, auto-close, detect-new, health-check, stats
- 持续规划：plan-next-chapter, reconcile, weave-storylines, arc-progress, foreshadow-payoff
"""

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field
from typing import Any, Dict, List, Optional

router = APIRouter(prefix="/api/v1/engine/planning", tags=["Planning"])

# 服务实例（由 main.py 注入）
_planning_service = None


def set_planning_service(service):
    global _planning_service
    _planning_service = service


# ============================================================================
# Request Models
# ============================================================================

class CreateStoryNodeRequest(BaseModel):
    novelId: str
    title: str
    parentId: Optional[str] = None
    type: str = "scene"
    description: str = ""
    status: str = "draft"
    sortOrder: int = 0
    depth: int = 0


class UpdateStoryNodeRequest(BaseModel):
    title: Optional[str] = None
    parentId: Optional[str] = None
    type: Optional[str] = None
    description: Optional[str] = None
    status: Optional[str] = None
    sortOrder: Optional[int] = None
    depth: Optional[int] = None


class CreateStorylineRequest(BaseModel):
    novelId: str
    name: str
    description: str = ""
    color: str = "#3b82f6"
    status: str = "active"


class UpdateStorylineRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    color: Optional[str] = None
    status: Optional[str] = None


class CreatePlotArcRequest(BaseModel):
    novelId: str
    name: str
    type: str = "main"
    description: str = ""
    phases: str = ""
    status: str = "draft"
    progress: int = 0
    totalBeats: int = 10
    completedBeats: int = 0
    targetChapters: int = 20


class UpdatePlotArcRequest(BaseModel):
    name: Optional[str] = None
    type: Optional[str] = None
    description: Optional[str] = None
    phases: Optional[str] = None
    status: Optional[str] = None
    progress: Optional[int] = None
    totalBeats: Optional[int] = None
    completedBeats: Optional[int] = None
    targetChapters: Optional[int] = None


class CreatePlotPointRequest(BaseModel):
    novelId: str
    title: str
    storylineId: Optional[str] = None
    chapterId: Optional[str] = None
    description: str = ""
    type: str = "event"
    status: str = "draft"
    sortOrder: int = 0


class UpdatePlotPointRequest(BaseModel):
    title: Optional[str] = None
    storylineId: Optional[str] = None
    chapterId: Optional[str] = None
    description: Optional[str] = None
    type: Optional[str] = None
    status: Optional[str] = None
    sortOrder: Optional[int] = None


class CreateForeshadowRequest(BaseModel):
    novelId: str
    title: str
    description: str = ""
    severity: str = "minor"
    status: str = "planted"
    plantChapterId: Optional[str] = None
    plantChapterTitle: str = ""
    expectedRevealAfter: int = 5


class UpdateForeshadowRequest(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    severity: Optional[str] = None
    status: Optional[str] = None
    revealChapterId: Optional[str] = None
    revealChapterTitle: Optional[str] = None
    expectedRevealAfter: Optional[int] = None


class DetectRevealsRequest(BaseModel):
    novelId: str
    chapterContent: str


class AutoCloseRequest(BaseModel):
    foreshadowId: str
    revealChapterId: str
    revealChapterTitle: str


class DetectNewRequest(BaseModel):
    novelId: str
    chapterContent: str
    chapterId: str
    chapterTitle: str


class PlanNextChapterRequest(BaseModel):
    novelId: str
    recentChapters: Optional[List[Dict[str, Any]]] = None


class ReconcileRequest(BaseModel):
    novelId: str
    chapterTitle: str
    chapterContent: str
    planJson: str


class WeaveStorylinesRequest(BaseModel):
    novelId: str
    targetChapterNumber: int


# ============================================================================
# Story Nodes
# ============================================================================

@router.get("/story-nodes/novel/{novel_id}")
async def list_story_nodes(novel_id: str, userId: str = Query(..., alias="userId")):
    return _planning_service.list_story_nodes(novel_id, userId)


@router.get("/story-nodes/{node_id}")
async def get_story_node(node_id: str, userId: str = Query(..., alias="userId")):
    try:
        return _planning_service.get_story_node(node_id, userId)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.post("/story-nodes")
async def create_story_node(body: CreateStoryNodeRequest, userId: str = Query(..., alias="userId")):
    return _planning_service.create_story_node(
        userId, body.novelId, body.title,
        parent_id=body.parentId, type=body.type, description=body.description,
        status=body.status, sort_order=body.sortOrder, depth=body.depth,
    )


@router.patch("/story-nodes/{node_id}")
async def update_story_node(node_id: str, body: UpdateStoryNodeRequest, userId: str = Query(..., alias="userId")):
    try:
        kwargs = {k: v for k, v in body.model_dump(exclude_none=True).items()}
        # Convert camelCase to snake_case
        if "parentId" in kwargs:
            kwargs["parent_id"] = kwargs.pop("parentId")
        if "sortOrder" in kwargs:
            kwargs["sort_order"] = kwargs.pop("sortOrder")
        return _planning_service.update_story_node(node_id, userId, **kwargs)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.delete("/story-nodes/{node_id}")
async def delete_story_node(node_id: str, userId: str = Query(..., alias="userId")):
    try:
        return {"ok": _planning_service.delete_story_node(node_id, userId)}
    except ValueError as e:
        raise HTTPException(404, str(e))


# ============================================================================
# Storylines
# ============================================================================

@router.get("/storylines/novel/{novel_id}")
async def list_storylines(novel_id: str, userId: str = Query(..., alias="userId")):
    return _planning_service.list_storylines(novel_id, userId)


@router.get("/storylines/{sid}")
async def get_storyline(sid: str, userId: str = Query(..., alias="userId")):
    try:
        return _planning_service.get_storyline(sid, userId)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.post("/storylines")
async def create_storyline(body: CreateStorylineRequest, userId: str = Query(..., alias="userId")):
    return _planning_service.create_storyline(userId, body.novelId, body.name,
        description=body.description, color=body.color, status=body.status)


@router.patch("/storylines/{sid}")
async def update_storyline(sid: str, body: UpdateStorylineRequest, userId: str = Query(..., alias="userId")):
    try:
        return _planning_service.update_storyline(sid, userId, **body.model_dump(exclude_none=True))
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.delete("/storylines/{sid}")
async def delete_storyline(sid: str, userId: str = Query(..., alias="userId")):
    try:
        return {"ok": _planning_service.delete_storyline(sid, userId)}
    except ValueError as e:
        raise HTTPException(404, str(e))


# ============================================================================
# Plot Arcs
# ============================================================================

@router.get("/plot-arcs/novel/{novel_id}")
async def list_plot_arcs(novel_id: str, userId: str = Query(..., alias="userId")):
    return _planning_service.list_plot_arcs(novel_id, userId)


@router.get("/plot-arcs/{aid}")
async def get_plot_arc(aid: str, userId: str = Query(..., alias="userId")):
    try:
        return _planning_service.get_plot_arc(aid, userId)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.post("/plot-arcs")
async def create_plot_arc(body: CreatePlotArcRequest, userId: str = Query(..., alias="userId")):
    return _planning_service.create_plot_arc(userId, body.novelId, body.name,
        type=body.type, description=body.description, phases=body.phases,
        status=body.status, progress=body.progress, total_beats=body.totalBeats,
        completed_beats=body.completedBeats, target_chapters=body.targetChapters)


@router.patch("/plot-arcs/{aid}")
async def update_plot_arc(aid: str, body: UpdatePlotArcRequest, userId: str = Query(..., alias="userId")):
    try:
        kwargs = {k: v for k, v in body.model_dump(exclude_none=True).items()}
        if "totalBeats" in kwargs:
            kwargs["total_beats"] = kwargs.pop("totalBeats")
        if "completedBeats" in kwargs:
            kwargs["completed_beats"] = kwargs.pop("completedBeats")
        if "targetChapters" in kwargs:
            kwargs["target_chapters"] = kwargs.pop("targetChapters")
        return _planning_service.update_plot_arc(aid, userId, **kwargs)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.delete("/plot-arcs/{aid}")
async def delete_plot_arc(aid: str, userId: str = Query(..., alias="userId")):
    try:
        return {"ok": _planning_service.delete_plot_arc(aid, userId)}
    except ValueError as e:
        raise HTTPException(404, str(e))


# ============================================================================
# Plot Points
# ============================================================================

@router.get("/plot-points/novel/{novel_id}")
async def list_plot_points(novel_id: str, userId: str = Query(..., alias="userId")):
    return _planning_service.list_plot_points(novel_id, userId)


@router.get("/plot-points/{pid}")
async def get_plot_point(pid: str, userId: str = Query(..., alias="userId")):
    try:
        return _planning_service.get_plot_point(pid, userId)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.post("/plot-points")
async def create_plot_point(body: CreatePlotPointRequest, userId: str = Query(..., alias="userId")):
    return _planning_service.create_plot_point(userId, body.novelId, body.title,
        storyline_id=body.storylineId, chapter_id=body.chapterId,
        description=body.description, type=body.type, status=body.status, sort_order=body.sortOrder)


@router.patch("/plot-points/{pid}")
async def update_plot_point(pid: str, body: UpdatePlotPointRequest, userId: str = Query(..., alias="userId")):
    try:
        kwargs = {k: v for k, v in body.model_dump(exclude_none=True).items()}
        if "storylineId" in kwargs:
            kwargs["storyline_id"] = kwargs.pop("storylineId")
        if "chapterId" in kwargs:
            kwargs["chapter_id"] = kwargs.pop("chapterId")
        if "sortOrder" in kwargs:
            kwargs["sort_order"] = kwargs.pop("sortOrder")
        return _planning_service.update_plot_point(pid, userId, **kwargs)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.delete("/plot-points/{pid}")
async def delete_plot_point(pid: str, userId: str = Query(..., alias="userId")):
    try:
        return {"ok": _planning_service.delete_plot_point(pid, userId)}
    except ValueError as e:
        raise HTTPException(404, str(e))


# ============================================================================
# Foreshadows CRUD
# ============================================================================

@router.get("/foreshadows/novel/{novel_id}")
async def list_foreshadows(novel_id: str, userId: str = Query(..., alias="userId")):
    return _planning_service.list_foreshadows(novel_id, userId)


@router.get("/foreshadows/{fid}")
async def get_foreshadow(fid: str, userId: str = Query(..., alias="userId")):
    try:
        return _planning_service.get_foreshadow(fid, userId)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.post("/foreshadows")
async def create_foreshadow(body: CreateForeshadowRequest, userId: str = Query(..., alias="userId")):
    return _planning_service.create_foreshadow(userId, body.novelId, body.title,
        description=body.description, severity=body.severity, status=body.status,
        plant_chapter_id=body.plantChapterId, plant_chapter_title=body.plantChapterTitle,
        expected_reveal_after=body.expectedRevealAfter)


@router.patch("/foreshadows/{fid}")
async def update_foreshadow(fid: str, body: UpdateForeshadowRequest, userId: str = Query(..., alias="userId")):
    try:
        kwargs = {k: v for k, v in body.model_dump(exclude_none=True).items()}
        if "revealChapterId" in kwargs:
            kwargs["reveal_chapter_id"] = kwargs.pop("revealChapterId")
        if "revealChapterTitle" in kwargs:
            kwargs["reveal_chapter_title"] = kwargs.pop("revealChapterTitle")
        if "expectedRevealAfter" in kwargs:
            kwargs["expected_reveal_after"] = kwargs.pop("expectedRevealAfter")
        return _planning_service.update_foreshadow(fid, userId, **kwargs)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.delete("/foreshadows/{fid}")
async def delete_foreshadow(fid: str, userId: str = Query(..., alias="userId")):
    try:
        return {"ok": _planning_service.delete_foreshadow(fid, userId)}
    except ValueError as e:
        raise HTTPException(404, str(e))


# ============================================================================
# 伏笔注册表
# ============================================================================

@router.post("/foreshadows/detect-reveals")
async def detect_foreshadow_reveals(body: DetectRevealsRequest, userId: str = Query(..., alias="userId")):
    return await _planning_service.detect_foreshadow_reveals(body.chapterContent, body.novelId, userId)


@router.post("/foreshadows/auto-close")
async def auto_close_foreshadow(body: AutoCloseRequest, userId: str = Query(..., alias="userId")):
    try:
        return _planning_service.auto_close_foreshadow(body.foreshadowId, body.revealChapterId, body.revealChapterTitle, userId)
    except (ValueError, Exception) as e:
        raise HTTPException(400, str(e))


@router.post("/foreshadows/detect-new")
async def detect_new_foreshadows(body: DetectNewRequest, userId: str = Query(..., alias="userId")):
    return await _planning_service.detect_new_foreshadows(
        body.chapterContent, body.chapterId, body.chapterTitle, body.novelId, userId,
    )


@router.get("/foreshadows/health/{novel_id}")
async def foreshadow_health_check(novel_id: str, userId: str = Query(..., alias="userId")):
    return _planning_service.foreshadow_health_check(novel_id, userId)


@router.get("/foreshadows/stats/{novel_id}")
async def get_foreshadow_stats(novel_id: str, userId: str = Query(..., alias="userId")):
    return _planning_service.get_foreshadow_stats(novel_id, userId)


# ============================================================================
# 持续规划引擎
# ============================================================================

@router.post("/plan-next-chapter")
async def plan_next_chapter(body: PlanNextChapterRequest, userId: str = Query(..., alias="userId")):
    return await _planning_service.plan_next_chapter(body.novelId, userId, body.recentChapters)


@router.post("/reconcile")
async def reconcile_plan_vs_execution(body: ReconcileRequest, userId: str = Query(..., alias="userId")):
    return await _planning_service.reconcile_plan_vs_execution(
        body.novelId, body.chapterTitle, body.chapterContent, body.planJson, userId,
    )


@router.post("/weave-storylines")
async def weave_storylines(body: WeaveStorylinesRequest, userId: str = Query(..., alias="userId")):
    return await _planning_service.weave_storylines(body.novelId, body.targetChapterNumber, userId)


@router.get("/arc-progress/{novel_id}")
async def arc_progress_tracking(novel_id: str, userId: str = Query(..., alias="userId")):
    return _planning_service.arc_progress_tracking(novel_id, userId)


@router.get("/foreshadow-payoff/{novel_id}")
async def foreshadow_payoff_scheduling(novel_id: str, userId: str = Query(..., alias="userId")):
    return _planning_service.foreshadow_payoff_scheduling(novel_id, userId)
