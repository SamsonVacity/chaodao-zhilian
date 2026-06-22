"""Runtime Router — 写作守护进程 API"""

from fastapi import APIRouter, HTTPException
from typing import Optional
from pydantic import BaseModel

from ..runtime.daemon_host import daemon, DaemonStatus
from ..runtime.macro_planning_delegate import MacroPlanningDelegate
from ..runtime.act_planning_delegate import ActPlanningDelegate
from ..runtime.novel_lifecycle import _novel_lifecycle, LifecycleState

router = APIRouter(tags=["runtime"])

# ── Request/Response Models ──

class DaemonStartRequest(BaseModel):
    novel_id: str
    chapter_count: int = 50

class DaemonIdRequest(BaseModel):
    novel_id: str = ""

class WriteChapterRequest(BaseModel):
    novel_id: str
    chapter_number: int = 1

class PlanActRequest(BaseModel):
    novel_id: str
    act_number: int = 1
    start_chapter: int = 1
    end_chapter: int = 10

class PlanNextRequest(BaseModel):
    novel_id: str
    chapter_number: int = 1

class LifecycleTransitionRequest(BaseModel):
    novel_id: str
    new_state: str

# ── Endpoints ──

@router.post("/api/v1/engine/runtime/start")
async def start_writing(req: DaemonStartRequest):
    """启动自动写作"""
    try:
        result = await daemon.start_novel_writing(req.novel_id, req.chapter_count)
        return {"code": 200, "data": result}
    except Exception as e:
        raise HTTPException(500, str(e))

@router.post("/api/v1/engine/runtime/pause")
async def pause_writing(req: DaemonIdRequest):
    """暂停写作"""
    result = daemon.pause(req.novel_id)
    return {"code": 200, "data": result}

@router.post("/api/v1/engine/runtime/resume")
async def resume_writing(req: DaemonIdRequest):
    """恢复写作"""
    result = daemon.resume(req.novel_id)
    return {"code": 200, "data": result}

@router.post("/api/v1/engine/runtime/stop")
async def stop_writing(req: DaemonIdRequest):
    """停止写作"""
    result = daemon.stop(req.novel_id)
    return {"code": 200, "data": result}

@router.get("/api/v1/engine/runtime/status/{novel_id}")
async def get_status(novel_id: str):
    """获取守护进程状态"""
    status = daemon.get_status(novel_id)
    return {
        "code": 200,
        "data": {
            "novel_id": status.novel_id,
            "status": status.status.value,
            "current_chapter": status.current_chapter,
            "total_chapters": status.total_chapters,
            "last_chapter_content": status.last_chapter_content[:200] if status.last_chapter_content else "",
            "last_error": status.last_error,
            "last_update": status.last_update,
        },
    }

@router.post("/api/v1/engine/runtime/write-chapter")
async def write_chapter(req: WriteChapterRequest):
    """手动触发单章写作"""
    try:
        result = await daemon.write_chapter(req.novel_id, req.chapter_number)
        return {"code": 200, "data": result}
    except Exception as e:
        raise HTTPException(500, str(e))

@router.post("/api/v1/engine/runtime/plan-act")
async def plan_act(req: PlanActRequest):
    """规划一幕"""
    try:
        delegate = ActPlanningDelegate()
        plan = await delegate.plan_act(req.novel_id, req.start_chapter, req.end_chapter, req.act_number)
        return {"code": 200, "data": plan}
    except Exception as e:
        raise HTTPException(500, str(e))

@router.post("/api/v1/engine/runtime/plan-next")
async def plan_next(req: PlanNextRequest):
    """规划下一章"""
    try:
        delegate = MacroPlanningDelegate()
        plan = await delegate.plan_next_chapter(req.novel_id, req.chapter_number)
        return {"code": 200, "data": plan}
    except Exception as e:
        raise HTTPException(500, str(e))

@router.get("/api/v1/engine/runtime/lifecycle/{novel_id}")
async def get_lifecycle(novel_id: str):
    """获取生命周期状态"""
    status = _novel_lifecycle.get_status(novel_id)
    return {
        "code": 200,
        "data": {
            "novel_id": status.novel_id,
            "state": status.state.value,
            "can_write": status.can_write,
            "message": status.message,
        },
    }

@router.post("/api/v1/engine/runtime/lifecycle/transition")
async def transition_lifecycle(req: LifecycleTransitionRequest):
    """生命周期状态转换"""
    try:
        new_state = LifecycleState(req.new_state)
    except ValueError:
        raise HTTPException(400, f"无效状态: {req.new_state}")
    status = _novel_lifecycle.transition(req.novel_id, new_state)
    return {"code": 200, "data": {"state": status.state.value, "message": status.message}}
