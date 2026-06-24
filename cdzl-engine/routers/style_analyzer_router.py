"""
风格分析 API (P1)
- POST /analyze-style          — 单章风格分析
- POST /build-baseline          — 构建风格基线
- POST /detect-drift            — 检测风格漂移
- POST /style-report            — 风格一致性报告
"""
import logging
from typing import List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from services.style_analyzer_service import style_analyzer_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/engine/style", tags=["Style-Analyzer"])


# ==================== 请求/响应模型 ====================

class AnalyzeStyleRequest(BaseModel):
    content: str = Field(..., description="章节文本")
    model: Optional[str] = Field(default=None, description="模型名称")


class BuildBaselineRequest(BaseModel):
    chapters: List[dict] = Field(..., description="章节列表 [{number, content}]")
    model: Optional[str] = Field(default=None, description="模型名称")


class DetectDriftRequest(BaseModel):
    content: str = Field(..., description="章节文本")
    baseline: dict = Field(..., description="风格基线")
    model: Optional[str] = Field(default=None, description="模型名称")


class StyleReportRequest(BaseModel):
    chapters: List[dict] = Field(..., description="章节列表 [{number, content}]")
    model: Optional[str] = Field(default=None, description="模型名称")


# ==================== 路由 ====================

@router.get("/health")
async def health():
    return {"status": "ok", "service": "style-analyzer"}


@router.post("/analyze-style")
async def analyze_style(request: AnalyzeStyleRequest):
    """分析单章写作风格"""
    try:
        profile = await style_analyzer_service.analyze_chapter_style(
            content=request.content,
            model=request.model,
        )
        return {"success": True, "data": profile.to_dict()}
    except Exception as e:
        logger.error(f"Style analysis failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/build-baseline")
async def build_baseline(request: BuildBaselineRequest):
    """建立小说风格基线（从前 N 章提取）"""
    try:
        baseline = await style_analyzer_service.build_style_baseline(
            chapters=request.chapters,
            model=request.model,
        )
        return {"success": True, "data": baseline.to_dict()}
    except Exception as e:
        logger.error(f"Build baseline failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/detect-drift")
async def detect_drift(request: DetectDriftRequest):
    """检测章节风格漂移"""
    try:
        from services.style_analyzer_service import StyleProfile

        baseline = StyleProfile(**request.baseline)
        drift = await style_analyzer_service.detect_style_drift(
            content=request.content,
            baseline=baseline,
            model=request.model,
        )
        return {"success": True, "data": drift.to_dict()}
    except Exception as e:
        logger.error(f"Drift detection failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/style-report")
async def style_report(request: StyleReportRequest):
    """获取完整风格一致性报告（全小说趋势分析）"""
    try:
        report = await style_analyzer_service.get_style_report(
            chapters=request.chapters,
            model=request.model,
        )
        return {"success": True, "data": report}
    except Exception as e:
        logger.error(f"Style report failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))
