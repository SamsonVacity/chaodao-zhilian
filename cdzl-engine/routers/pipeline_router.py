"""
P2 Pipeline Router — 十步生成管线 API

提供：
- POST /api/v1/engine/pipeline/run         执行单章管线
- POST /api/v1/engine/pipeline/batch        批量执行多章
- GET  /api/v1/engine/pipeline/waves        获取波次清单
- GET  /api/v1/engine/pipeline/progress     获取波次进度
- POST /api/v1/engine/pipeline/prose-score  散文质量评分
- POST /api/v1/engine/pipeline/quality-stats 文本质量统计
"""

import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine/pipeline", tags=["Pipeline"])


# ============================================================================
# Pydantic 模型
# ============================================================================

class PipelineRunRequest(BaseModel):
    novel_id: str = Field(..., description="小说 ID")
    chapter_number: int = Field(..., ge=1, description="章节号")
    character_masks: Optional[Dict[str, Any]] = Field(default_factory=dict)
    emotion_ledger: Optional[Dict[str, Any]] = None
    foreshadows: Optional[List[Dict]] = Field(default_factory=list)
    character_focus: Optional[Dict[str, Any]] = Field(default_factory=dict)
    phase: Optional[str] = "development"


class PipelineBatchRequest(BaseModel):
    novel_id: str = Field(..., description="小说 ID")
    start_chapter: int = Field(..., ge=1)
    end_chapter: int = Field(..., ge=1)
    max_consecutive_failures: int = Field(2, description="最大连续失败数")


class ProseScoreRequest(BaseModel):
    text: str = Field(..., min_length=1, description="待评分文本")


class QualityStatsRequest(BaseModel):
    text: str = Field(..., min_length=1, description="待统计文本")


# ============================================================================
# 端点
# ============================================================================

@router.post("/run")
async def pipeline_run(req: PipelineRunRequest):
    """执行单章十步管线"""
    from services.story_pipeline_service import story_pipeline_service

    try:
        result = await story_pipeline_service.run(
            novel_id=req.novel_id,
            chapter_number=req.chapter_number,
            character_masks=req.character_masks,
            emotion_ledger=req.emotion_ledger,
            foreshadows=req.foreshadows,
            character_focus=req.character_focus,
            phase=req.phase,
        )
        return {"code": 200, "data": result.to_dict()}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/batch")
async def pipeline_batch(req: PipelineBatchRequest):
    """批量执行多章管线"""
    if req.end_chapter < req.start_chapter:
        raise HTTPException(400, "end_chapter 不能小于 start_chapter")

    from services.story_pipeline_service import story_pipeline_service

    try:
        results = await story_pipeline_service.run_batch(
            novel_id=req.novel_id,
            start_chapter=req.start_chapter,
            end_chapter=req.end_chapter,
        )
        return {
            "code": 200,
            "data": {
                "total": len(results),
                "passed": sum(1 for r in results if r.passed),
                "results": [r.to_dict() for r in results],
            },
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/waves")
async def pipeline_waves():
    """获取十步波次清单"""
    from pipeline.recovery import STORY_PIPELINE_WAVES, WAVE_TOTAL

    return {
        "code": 200,
        "data": {
            "total": WAVE_TOTAL,
            "waves": [
                {"index": w.index, "id": w.id, "label": w.label}
                for w in STORY_PIPELINE_WAVES
            ],
        },
    }


@router.get("/progress")
async def pipeline_progress(
    novel_id: str = Query(..., description="小说 ID"),
    chapter_number: int = Query(..., ge=1, description="章节号"),
):
    """获取当前波次进度"""
    from pipeline.recovery import PipelineRecovery

    recovery = PipelineRecovery()
    progress = recovery.get_wave_progress(novel_id, chapter_number)
    return {"code": 200, "data": progress}


@router.post("/prose-score")
async def prose_score(req: ProseScoreRequest):
    """散文质量评分"""
    from pipeline.prose_composer import ProseComposer

    composer = ProseComposer()
    result = composer.score_prose(req.text)
    return {"code": 200, "data": result}


@router.post("/quality-stats")
async def quality_stats(req: QualityStatsRequest):
    """文本质量统计"""
    from pipeline.prose_composer import ProseComposer

    composer = ProseComposer()
    stats = composer.get_quality_stats(req.text)
    safety = composer.safety_filter(req.text)
    return {
        "code": 200,
        "data": {
            "stats": stats,
            "safety": safety,
        },
    }
