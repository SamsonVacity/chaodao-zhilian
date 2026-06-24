"""
Analyst Router — 叙事分析 & 伏笔账本 API
"""
import json
import logging
from typing import Optional, List

from fastapi import APIRouter, HTTPException, Query, Body, Path

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine/analyst", tags=["analyst"])

_analyst_service = None


def set_analyst_service(service):
    global _analyst_service
    _analyst_service = service


# ========================================================================
# Foreshadow Ledger (Subtext Ledger)
# ========================================================================

@router.get("/novels/{novel_id}/ledger")
async def list_ledger_entries(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    status: Optional[str] = Query(None, description="planted/revealed/abandoned"),
):
    try:
        return await _analyst_service.list_ledger_entries(user_id, novel_id, status)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("/novels/{novel_id}/ledger/{entry_id}")
async def get_ledger_entry(
    novel_id: str = Path(...),
    entry_id: str = Path(...),
    user_id: str = Query(...),
):
    result = await _analyst_service.get_ledger_entry(user_id, novel_id, entry_id)
    if not result:
        raise HTTPException(404, "Ledger entry not found")
    return result


@router.post("/novels/{novel_id}/ledger", status_code=201)
async def create_ledger_entry(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    body: dict = Body(...),
):
    body["novel_id"] = novel_id
    try:
        return await _analyst_service.create_ledger_entry(user_id, body)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.put("/novels/{novel_id}/ledger/{entry_id}")
async def update_ledger_entry(
    novel_id: str = Path(...),
    entry_id: str = Path(...),
    user_id: str = Query(...),
    body: dict = Body(...),
):
    result = await _analyst_service.update_ledger_entry(user_id, novel_id, entry_id, body)
    if not result:
        raise HTTPException(404, "Ledger entry not found")
    return result


@router.delete("/novels/{novel_id}/ledger/{entry_id}")
async def delete_ledger_entry(
    novel_id: str = Path(...),
    entry_id: str = Path(...),
    user_id: str = Query(...),
):
    deleted = await _analyst_service.delete_ledger_entry(user_id, novel_id, entry_id)
    if not deleted:
        raise HTTPException(404, "Ledger entry not found")
    return {"deleted": True}


# ========================================================================
# Voice Sample (Analyst)
# ========================================================================

@router.get("/novels/{novel_id}/voice-samples")
async def list_voice_samples(
    novel_id: str = Path(...),
    user_id: str = Query(...),
):
    try:
        return await _analyst_service.list_voice_samples(user_id, novel_id)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.post("/novels/{novel_id}/voice-samples", status_code=201)
async def create_voice_sample(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    body: dict = Body(...),
):
    try:
        return await _analyst_service.create_voice_sample(user_id, novel_id, body)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.delete("/novels/{novel_id}/voice-samples/{sample_id}")
async def delete_voice_sample(
    novel_id: str = Path(...),
    sample_id: str = Path(...),
    user_id: str = Query(...),
):
    try:
        return await _analyst_service.delete_voice_sample(user_id, novel_id, sample_id)
    except ValueError as e:
        raise HTTPException(404, str(e))


# ========================================================================
# Voice Fingerprint (Analyst)
# ========================================================================

@router.post("/novels/{novel_id}/fingerprint", status_code=201)
async def generate_fingerprint(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    sample_ids: Optional[List[str]] = Body(None, embed=True),
):
    try:
        return await _analyst_service.generate_fingerprint(user_id, novel_id, sample_ids)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("/novels/{novel_id}/fingerprint/latest")
async def get_latest_fingerprint(
    novel_id: str = Path(...),
    user_id: str = Query(...),
):
    try:
        result = await _analyst_service.get_latest_fingerprint(user_id, novel_id)
        if not result:
            raise HTTPException(404, "No fingerprint found")
        return result
    except ValueError as e:
        raise HTTPException(400, str(e))


# ========================================================================
# Style Score
# ========================================================================

@router.post("/novels/{novel_id}/style-score", status_code=201)
async def score_chapter_style(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    chapter_id: str = Body(..., embed=True),
    chapter_text: str = Body(..., embed=True),
):
    try:
        return await _analyst_service.score_chapter_style(user_id, novel_id, chapter_id, chapter_text)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("/novels/{novel_id}/style-scores")
async def get_chapter_scores(
    novel_id: str = Path(...),
    user_id: str = Query(...),
):
    try:
        return await _analyst_service.get_chapter_scores(user_id, novel_id)
    except ValueError as e:
        raise HTTPException(400, str(e))


# ========================================================================
# Narrative State Replay
# ========================================================================

@router.get("/novels/{novel_id}/replay/{chapter_number}")
async def replay_narrative_state(
    novel_id: str = Path(...),
    chapter_number: int = Path(...),
    user_id: str = Query(...),
):
    """回放指定章节的叙事状态"""
    try:
        return await _analyst_service.replay_narrative_state(user_id, novel_id, chapter_number)
    except ValueError as e:
        raise HTTPException(400, str(e))
