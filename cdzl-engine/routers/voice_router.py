"""
Voice Router — 风格指纹 & 漂移检测 API
"""
import json
import logging
from typing import Optional

from fastapi import APIRouter, HTTPException, Query, Body, Path

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine/voice", tags=["voice"])

_voice_service = None


def set_voice_service(service):
    global _voice_service
    _voice_service = service


# ========================================================================
# Voice Samples
# ========================================================================

@router.get("/novels/{novel_id}/samples")
async def list_samples(
    novel_id: str = Path(...),
    user_id: str = Query(...),
):
    try:
        return await _voice_service.list_samples(user_id, novel_id)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.post("/novels/{novel_id}/samples", status_code=201)
async def create_sample(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    body: dict = Body(...),
):
    try:
        return await _voice_service.create_sample(user_id, novel_id, body)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.delete("/novels/{novel_id}/samples/{sample_id}")
async def delete_sample(
    novel_id: str = Path(...),
    sample_id: str = Path(...),
    user_id: str = Query(...),
):
    try:
        return await _voice_service.delete_sample(user_id, novel_id, sample_id)
    except ValueError as e:
        raise HTTPException(404, str(e))


# ========================================================================
# Voice Fingerprint
# ========================================================================

@router.get("/novels/{novel_id}/fingerprint/latest")
async def get_latest_fingerprint(
    novel_id: str = Path(...),
    user_id: str = Query(...),
):
    try:
        result = await _voice_service.get_latest_fingerprint(user_id, novel_id)
        if not result:
            raise HTTPException(404, "No fingerprint found")
        return result
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.post("/novels/{novel_id}/fingerprint", status_code=201)
async def generate_fingerprint(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    body: dict = Body(default={}),
):
    """生成风格指纹。可选参数：sample_ids（逗号分隔）"""
    try:
        return await _voice_service.generate_fingerprint(user_id, novel_id, body)
    except ValueError as e:
        raise HTTPException(400, str(e))


# ========================================================================
# Style Drift
# ========================================================================

@router.post("/novels/{novel_id}/score-chapter", status_code=201)
async def score_chapter_style(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    chapter_id: str = Body(..., embed=True),
):
    """对章节进行风格评分 + 漂移检测"""
    try:
        return await _voice_service.score_chapter_style(user_id, novel_id, chapter_id)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("/novels/{novel_id}/scores")
async def get_chapter_scores(
    novel_id: str = Path(...),
    user_id: str = Query(...),
):
    try:
        return await _voice_service.get_chapter_scores(user_id, novel_id)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("/novels/{novel_id}/drift-report")
async def get_drift_report(
    novel_id: str = Path(...),
    user_id: str = Query(...),
):
    try:
        return await _voice_service.get_drift_report(user_id, novel_id)
    except ValueError as e:
        raise HTTPException(400, str(e))


# ========================================================================
# Metrics (internal)
# ========================================================================

@router.post("/chapter-metrics")
async def compute_chapter_metrics(body: dict = Body(...)):
    """计算单章文本风格指标（内部调用）"""
    text = body.get("text", "")
    if _voice_service:
        return _voice_service._compute_metrics(text)
    return {}
