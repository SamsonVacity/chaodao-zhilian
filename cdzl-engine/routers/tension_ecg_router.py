"""
张力心电图 API (P1)
- POST /calculate             — 计算单章张力评分
- POST /detect-anomalies      — 检测张力异常
- POST /stats                 — 张力统计 + 趋势
- POST /full-ecg              — 完整张力心电图（跨章节）
"""
import logging
from typing import List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from services.tension_ecg_service import tension_ecg_service, TensionPoint

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/engine/tension-ecg", tags=["Tension-ECG"])


# ==================== 请求/响应模型 ====================

class CalculateTensionRequest(BaseModel):
    content: str = Field(..., description="章节文本")
    title: str = Field(default="", description="章节标题")
    chapter_number: int = Field(default=0, description="章节编号")
    model: Optional[str] = Field(default=None, description="模型名称")


class TensionPointRequest(BaseModel):
    chapterNumber: int = Field(default=0)
    chapterTitle: str = Field(default="")
    score: int = Field(default=50)
    conflictIntensity: int = Field(default=50)
    suspenseLevel: int = Field(default=50)
    emotionalImpact: int = Field(default=50)
    pacing: int = Field(default=50)
    twistSurprise: int = Field(default=0)
    analysis: str = Field(default="")


class DetectAnomaliesRequest(BaseModel):
    tension_points: List[TensionPointRequest] = Field(..., description="张力数据点列表")


class FullECGRequest(BaseModel):
    chapters: List[dict] = Field(..., description="章节列表 [{number, title, content, tensionScore}]")
    model: Optional[str] = Field(default=None, description="模型名称")


# ==================== 路由 ====================

@router.get("/health")
async def health():
    return {"status": "ok", "service": "tension-ecg"}


@router.post("/calculate")
async def calculate_tension(request: CalculateTensionRequest):
    """计算单章张力评分（5 维度 LLM 评估）"""
    try:
        result = await tension_ecg_service.calculate_tension(
            content=request.content,
            title=request.title,
            chapter_number=request.chapter_number,
            model=request.model,
        )
        return {"success": True, "data": result.to_dict()}
    except Exception as e:
        logger.error(f"Tension calculation failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/detect-anomalies")
async def detect_anomalies(request: DetectAnomaliesRequest):
    """检测张力异常（连续下降/平坦期/剧烈波动）"""
    try:
        points = [
            TensionPoint(**p.model_dump()) for p in request.tension_points
        ]
        anomalies = tension_ecg_service.detect_anomalies(points)
        return {"success": True, "data": [a.to_dict() for a in anomalies]}
    except Exception as e:
        logger.error(f"Anomaly detection failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/stats")
async def tension_stats(request: DetectAnomaliesRequest):
    """张力统计 + 趋势分析"""
    try:
        points = [
            TensionPoint(**p.model_dump()) for p in request.tension_points
        ]
        result = tension_ecg_service.get_stats(points)
        return {"success": True, "data": result}
    except Exception as e:
        logger.error(f"Tension stats failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/full-ecg")
async def full_ecg(request: FullECGRequest):
    """完整张力心电图（跨章节 LLM 评分 + 统计 + 异常）"""
    try:
        result = await tension_ecg_service.get_full_ecg(
            chapters=request.chapters,
            model=request.model,
        )
        return {"success": True, "data": result}
    except Exception as e:
        logger.error(f"Full ECG failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))
