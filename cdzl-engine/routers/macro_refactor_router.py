"""
Macro Refactor Router — 角色一致性诊断 & 重构 API
"""
import json
import logging
from typing import Optional, List

from fastapi import APIRouter, HTTPException, Query, Body, Path

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine/macro-refactor", tags=["macro-refactor"])

_macro_refactor_service = None


def set_macro_refactor_service(service):
    global _macro_refactor_service
    _macro_refactor_service = service


# ========================================================================
# Narrative Events CRUD
# ========================================================================

@router.get("/novels/{novel_id}/events")
async def list_events(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    chapter_number: Optional[int] = Query(None),
):
    return await _macro_refactor_service.list_events(user_id, novel_id, chapter_number)


@router.post("/novels/{novel_id}/events", status_code=201)
async def create_event(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    body: dict = Body(...),
):
    body["novel_id"] = novel_id
    try:
        return await _macro_refactor_service.create_event(user_id, novel_id, body)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.put("/events/{event_id}")
async def update_event(
    event_id: str = Path(...),
    user_id: str = Query(...),
    body: dict = Body(...),
):
    result = await _macro_refactor_service.update_event(user_id, event_id, body)
    if not result:
        raise HTTPException(404, "Event not found")
    return result


@router.delete("/events/{event_id}")
async def delete_event(
    event_id: str = Path(...),
    user_id: str = Query(...),
):
    deleted = await _macro_refactor_service.delete_event(user_id, event_id)
    if not deleted:
        raise HTTPException(404, "Event not found")
    return {"deleted": True}


# ========================================================================
# 断点扫描
# ========================================================================

@router.get("/novels/{novel_id}/breakpoints")
async def scan_breakpoints(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    trait: str = Query(..., description="人设标签，如 '冷酷'"),
    conflict_tags: Optional[str] = Query(None, description="逗号分隔的冲突标签"),
):
    try:
        return await _macro_refactor_service.scan_breakpoints(user_id, novel_id, trait, conflict_tags)
    except ValueError as e:
        raise HTTPException(400, str(e))


# ========================================================================
# 重构提案
# ========================================================================

@router.post("/novels/{novel_id}/proposals")
async def generate_proposal(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    event_id: str = Body(..., embed=True),
    author_intent: str = Body(..., embed=True),
    current_event_summary: str = Body(..., embed=True),
    current_tags: List[str] = Body(..., embed=True),
    user_prompt: Optional[str] = Body(None, embed=True),
):
    try:
        return await _macro_refactor_service.generate_proposal(
            user_id, novel_id, event_id, author_intent, current_event_summary, current_tags, user_prompt,
        )
    except ValueError as e:
        raise HTTPException(400, str(e))


# ========================================================================
# 应用 Mutation
# ========================================================================

@router.post("/novels/{novel_id}/apply")
async def apply_mutations(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    event_id: str = Body(..., embed=True),
    mutations: List[dict] = Body(..., embed=True),
    reason: Optional[str] = Body(None, embed=True),
):
    try:
        return await _macro_refactor_service.apply_mutations(user_id, novel_id, event_id, mutations, reason)
    except ValueError as e:
        raise HTTPException(400, str(e))


# ========================================================================
# 宏观诊断
# ========================================================================

@router.post("/novels/{novel_id}/diagnosis/run")
async def run_diagnosis(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    traits: Optional[str] = Query(None, description="逗号分隔的人设标签"),
    trigger_reason: str = Query("手动触发"),
):
    trait_list = [t.strip() for t in traits.split(",")] if traits else None
    try:
        return await _macro_refactor_service.run_diagnosis(user_id, novel_id, trait_list, trigger_reason)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("/novels/{novel_id}/diagnosis/latest")
async def get_latest_diagnosis(
    novel_id: str = Path(...),
    user_id: str = Query(...),
):
    result = await _macro_refactor_service.get_latest_diagnosis(user_id, novel_id)
    if not result:
        raise HTTPException(404, "No diagnosis found")
    return result


@router.get("/novels/{novel_id}/diagnosis/history")
async def get_diagnosis_history(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    limit: int = Query(10, ge=1, le=50),
):
    return await _macro_refactor_service.get_diagnosis_history(user_id, novel_id, limit)


@router.post("/novels/{novel_id}/diagnosis/{diagnosis_id}/resolve")
async def resolve_diagnosis(
    novel_id: str = Path(...),
    diagnosis_id: str = Path(...),
    user_id: str = Query(...),
):
    try:
        return await _macro_refactor_service.resolve_diagnosis(user_id, novel_id, diagnosis_id)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("/novels/{novel_id}/diagnosis/latest-unresolved")
async def get_latest_unresolved(
    novel_id: str = Path(...),
    user_id: str = Query(...),
):
    result = await _macro_refactor_service.get_latest_unresolved(user_id, novel_id)
    if not result:
        raise HTTPException(404, "No unresolved diagnosis found")
    return result


@router.get("/novels/{novel_id}/diagnosis/should-auto-trigger")
async def should_auto_trigger(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    total_words: int = Query(..., description="当前总字数"),
):
    return {"should_trigger": await _macro_refactor_service.should_auto_trigger(user_id, novel_id, total_words)}
