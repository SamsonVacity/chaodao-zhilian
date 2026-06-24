"""
伏笔系统 API (P1)
- POST /detect-new             — 检测新伏笔
- POST /detect-reveals         — 检测伏笔揭示
- POST /health-check           — 伏笔健康检查
- POST /stats                  — 伏笔统计
- POST /payoff-scheduling      — 伏笔揭示时机规划
"""
import logging
from typing import List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from services.foreshadow_service import foreshadow_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/engine/foreshadow", tags=["Foreshadow"])


# ==================== 请求/响应模型 ====================

class DetectNewRequest(BaseModel):
    content: str = Field(..., description="章节文本")
    chapter_id: str = Field(default="", description="章节ID")
    chapter_title: str = Field(default="", description="章节标题")
    model: Optional[str] = Field(default=None, description="模型名称")


class DetectRevealsRequest(BaseModel):
    content: str = Field(..., description="章节文本")
    active_foreshadows: List[dict] = Field(..., description="活跃伏笔列表 [{id, title, description}]")
    model: Optional[str] = Field(default=None, description="模型名称")


class HealthCheckRequest(BaseModel):
    foreshadows: List[dict] = Field(..., description="所有伏笔列表")
    current_chapter: int = Field(default=0, description="当前章节编号")


class StatsRequest(BaseModel):
    foreshadows: List[dict] = Field(..., description="所有伏笔列表")
    chapter_map: Optional[dict] = Field(default=None, description="{chapter_id: chapter_number} 映射")


class PayoffSchedulingRequest(BaseModel):
    active_foreshadows: List[dict] = Field(..., description="活跃伏笔列表")
    current_chapter: int = Field(default=0, description="当前章节编号")


# ==================== 路由 ====================

@router.get("/health")
async def health():
    return {"status": "ok", "service": "foreshadow"}


@router.post("/detect-new")
async def detect_new(request: DetectNewRequest):
    """从章节内容中检测新伏笔"""
    try:
        result = await foreshadow_service.detect_new_foreshadows(
            content=request.content,
            chapter_id=request.chapter_id,
            chapter_title=request.chapter_title,
            model=request.model,
        )
        return {"success": True, "data": result}
    except Exception as e:
        logger.error(f"Detect new foreshadows failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/detect-reveals")
async def detect_reveals(request: DetectRevealsRequest):
    """检测章节中是否有伏笔揭示"""
    try:
        result = await foreshadow_service.detect_foreshadow_reveals(
            content=request.content,
            active_foreshadows=request.active_foreshadows,
            model=request.model,
        )
        return {"success": True, "data": result}
    except Exception as e:
        logger.error(f"Detect reveals failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/health-check")
async def health_check(request: HealthCheckRequest):
    """伏笔健康检查（检测过期未闭合的伏笔）"""
    try:
        result = foreshadow_service.health_check(
            all_foreshadows=request.foreshadows,
            current_chapter=request.current_chapter,
        )
        return {"success": True, "data": result}
    except Exception as e:
        logger.error(f"Health check failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/stats")
async def stats(request: StatsRequest):
    """伏笔统计"""
    try:
        result = foreshadow_service.get_stats(
            all_foreshadows=request.foreshadows,
            chapter_map=request.chapter_map,
        )
        return {"success": True, "data": result}
    except Exception as e:
        logger.error(f"Stats failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/payoff-scheduling")
async def payoff_scheduling(request: PayoffSchedulingRequest):
    """伏笔揭示时机规划（按紧迫度排序）"""
    try:
        result = foreshadow_service.payoff_scheduling(
            active_foreshadows=request.active_foreshadows,
            current_chapter=request.current_chapter,
        )
        return {"success": True, "data": result}
    except Exception as e:
        logger.error(f"Payoff scheduling failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))
