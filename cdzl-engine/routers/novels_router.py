"""
Novels Router — 小说管理 API

端点：
- 小说 CRUD
- 阶段管理 (update-stage)
- 自动审批模式 (auto-approve-mode)
- 小说统计 (statistics)
"""

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field
from typing import Optional

router = APIRouter(prefix="/api/v1/engine/novels", tags=["Novels"])

# 服务实例（由 main.py 注入）
_novels_service = None


def set_novels_service(service):
    global _novels_service
    _novels_service = service


# ============================================================================
# Request Models
# ============================================================================

class CreateNovelRequest(BaseModel):
    title: str
    slug: Optional[str] = None
    author: str = "未知作者"
    targetChapters: int = 0
    premise: str = ""
    autopilotStatus: str = "stopped"
    autoApproveMode: int = 0
    currentStage: str = "planning"
    currentAct: int = 0
    currentChapterInAct: int = 0
    maxAutoChapters: int = 9999
    lastChapterTension: int = 0
    beatsCompleted: int = 0
    currentBeatIndex: int = 0


class UpdateNovelRequest(BaseModel):
    title: Optional[str] = None
    slug: Optional[str] = None
    author: Optional[str] = None
    targetChapters: Optional[int] = None
    premise: Optional[str] = None
    autopilotStatus: Optional[str] = None
    autoApproveMode: Optional[int] = None
    currentStage: Optional[str] = None
    currentAct: Optional[int] = None
    currentChapterInAct: Optional[int] = None
    maxAutoChapters: Optional[int] = None
    lastChapterTension: Optional[int] = None
    beatsCompleted: Optional[int] = None
    currentBeatIndex: Optional[int] = None
    consecutiveErrorCount: Optional[int] = None
    currentAutoChapters: Optional[int] = None


class UpdateStageRequest(BaseModel):
    stage: str


class UpdateAutoApproveRequest(BaseModel):
    mode: bool


# ============================================================================
# Endpoints
# ============================================================================

@router.get("/")
async def list_novels(userId: str = Query(..., alias="userId")):
    """获取用户的所有小说"""
    return _novels_service.list_by_user(userId)


@router.get("/{novel_id}")
async def get_novel(novel_id: str, userId: str = Query(..., alias="userId")):
    """获取单个小说"""
    try:
        return _novels_service.get_by_user(novel_id, userId)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.post("/")
async def create_novel(body: CreateNovelRequest, userId: str = Query(..., alias="userId")):
    """创建新小说"""
    kwargs = body.model_dump(exclude_none=True)
    kwargs.pop("userId", None)
    # Convert camelCase to snake_case for service
    for camel, snake in [
        ("targetChapters", "target_chapters"),
        ("autopilotStatus", "autopilot_status"),
        ("autoApproveMode", "auto_approve_mode"),
        ("currentStage", "current_stage"),
        ("currentAct", "current_act"),
        ("currentChapterInAct", "current_chapter_in_act"),
        ("maxAutoChapters", "max_auto_chapters"),
        ("lastChapterTension", "last_chapter_tension"),
        ("beatsCompleted", "beats_completed"),
        ("currentBeatIndex", "current_beat_index"),
    ]:
        if camel in kwargs:
            kwargs[snake] = kwargs.pop(camel)

    return _novels_service.create(userId, **kwargs)


@router.patch("/{novel_id}")
async def update_novel(novel_id: str, body: UpdateNovelRequest, userId: str = Query(..., alias="userId")):
    """更新小说"""
    try:
        kwargs = {k: v for k, v in body.model_dump(exclude_none=True).items()}
        # Convert camelCase to snake_case
        mappings = {
            "targetChapters": "target_chapters",
            "autopilotStatus": "autopilot_status",
            "autoApproveMode": "auto_approve_mode",
            "currentStage": "current_stage",
            "currentAct": "current_act",
            "currentChapterInAct": "current_chapter_in_act",
            "maxAutoChapters": "max_auto_chapters",
            "lastChapterTension": "last_chapter_tension",
            "beatsCompleted": "beats_completed",
            "currentBeatIndex": "current_beat_index",
            "consecutiveErrorCount": "consecutive_error_count",
            "currentAutoChapters": "current_auto_chapters",
        }
        for camel, snake in mappings.items():
            if camel in kwargs:
                kwargs[snake] = kwargs.pop(camel)
        return _novels_service.update(novel_id, userId, **kwargs)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.delete("/{novel_id}")
async def delete_novel(novel_id: str, userId: str = Query(..., alias="userId")):
    """删除小说"""
    try:
        return {"ok": _novels_service.delete(novel_id, userId)}
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.patch("/{novel_id}/stage")
async def update_stage(novel_id: str, body: UpdateStageRequest, userId: str = Query(..., alias="userId")):
    """更新小说阶段"""
    try:
        return _novels_service.update_stage(novel_id, body.stage, userId)
    except (ValueError, Exception) as e:
        raise HTTPException(400, str(e))


@router.patch("/{novel_id}/auto-approve-mode")
async def update_auto_approve_mode(novel_id: str, body: UpdateAutoApproveRequest, userId: str = Query(..., alias="userId")):
    """切换自动审批模式"""
    try:
        return _novels_service.update_auto_approve_mode(novel_id, body.mode, userId)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.get("/{novel_id}/statistics")
async def get_statistics(novel_id: str, userId: str = Query(..., alias="userId")):
    """获取小说统计信息"""
    try:
        return _novels_service.get_statistics(novel_id, userId)
    except ValueError as e:
        raise HTTPException(404, str(e))
