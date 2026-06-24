"""
Sandbox Router — 对话沙箱 API
"""
import json
import logging
from typing import Optional, List

from fastapi import APIRouter, HTTPException, Query, Body, Path

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine/sandbox", tags=["sandbox"])

_sandbox_service = None


def set_sandbox_service(service):
    global _sandbox_service
    _sandbox_service = service


# ========================================================================
# Dialogue Whitelist
# ========================================================================

@router.get("/novels/{novel_id}/dialogue-whitelist")
async def get_dialogue_whitelist(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    chapter_number: Optional[int] = Query(None),
    speaker: Optional[str] = Query(None),
):
    """从叙事事件中提取对话白名单"""
    try:
        return await _sandbox_service.get_dialogue_whitelist(novel_id, user_id, chapter_number, speaker)
    except ValueError as e:
        raise HTTPException(400, str(e))


# ========================================================================
# Character Anchor
# ========================================================================

@router.get("/novels/{novel_id}/character/{character_id}/anchor")
async def get_character_anchor(
    novel_id: str = Path(...),
    character_id: str = Path(...),
    user_id: str = Query(...),
):
    """获取角色心理锚点"""
    try:
        return await _sandbox_service.get_character_anchor(novel_id, user_id, character_id)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.put("/novels/{novel_id}/character/{character_id}/anchor")
async def save_character_anchor(
    novel_id: str = Path(...),
    character_id: str = Path(...),
    user_id: str = Query(...),
    body: dict = Body(...),
):
    """保存角色心理锚点"""
    try:
        return await _sandbox_service.save_character_anchor(novel_id, user_id, character_id, body)
    except ValueError as e:
        raise HTTPException(400, str(e))


# ========================================================================
# Generate Dialogue
# ========================================================================

@router.post("/novels/{novel_id}/generate-dialogue", status_code=201)
async def generate_dialogue(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    character_ids: List[str] = Body(..., embed=True),
    scene_context: str = Body(..., embed=True),
    style_guide: str = Body("", embed=True),
    target_length: int = Body(500, embed=True),
):
    """生成角色对话"""
    data = {
        "character_ids": character_ids,
        "scene_context": scene_context,
        "style_guide": style_guide,
        "target_length": target_length,
    }
    try:
        return await _sandbox_service.generate_dialogue(novel_id, user_id, data)
    except ValueError as e:
        raise HTTPException(400, str(e))


# ========================================================================
# Dialogue Entry CRUD
# ========================================================================

@router.get("/novels/{novel_id}/dialogue-entries")
async def list_dialogue_entries(
    novel_id: str = Path(...),
    user_id: str = Query(...),
):
    try:
        return await _sandbox_service.list_dialogue_entries(novel_id, user_id)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("/novels/{novel_id}/dialogue-entries/{entry_id}")
async def get_dialogue_entry(
    novel_id: str = Path(...),
    entry_id: str = Path(...),
    user_id: str = Query(...),
):
    result = await _sandbox_service.get_dialogue_entry(novel_id, user_id, entry_id)
    if not result:
        raise HTTPException(404, "Dialogue entry not found")
    return result


@router.put("/novels/{novel_id}/dialogue-entries/{entry_id}")
async def update_dialogue_entry(
    novel_id: str = Path(...),
    entry_id: str = Path(...),
    user_id: str = Query(...),
    body: dict = Body(...),
):
    result = await _sandbox_service.update_dialogue_entry(novel_id, user_id, entry_id, body)
    if not result:
        raise HTTPException(404, "Dialogue entry not found")
    return result


@router.delete("/novels/{novel_id}/dialogue-entries/{entry_id}")
async def delete_dialogue_entry(
    novel_id: str = Path(...),
    entry_id: str = Path(...),
    user_id: str = Query(...),
):
    deleted = await _sandbox_service.delete_dialogue_entry(novel_id, user_id, entry_id)
    if not deleted:
        raise HTTPException(404, "Dialogue entry not found")
    return {"deleted": True}
