"""
章节管理路由 — CRUD + 草稿 + 微节拍 + 提示词 + AI 评审
"""
from fastapi import APIRouter, Query, Path, Body
from typing import Optional, List, Dict, Any

router = APIRouter(prefix="/api/v1/engine/chapters", tags=["Chapters"])

_service = None


def set_chapters_service(svc):
    global _service
    _service = svc


# ──────────────── 章节 CRUD ────────────────

@router.get("/novels/{novel_id}/chapters")
async def list_chapters(
    novel_id: str = Path(...),
    user_id: str = Query("system"),
):
    return await _service.list_by_novel(novel_id, user_id)


@router.get("/novels/{novel_id}/chapters/{chapter_id}")
async def get_chapter(
    novel_id: str = Path(...),
    chapter_id: str = Path(...),
    user_id: str = Query("system"),
):
    result = await _service.get_one(novel_id, chapter_id, user_id)
    if not result:
        return {"error": "Chapter not found"}
    return result


@router.post("/novels/{novel_id}/chapters")
async def create_chapter(
    novel_id: str = Path(...),
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    return await _service.create(novel_id, data, user_id)


@router.patch("/novels/{novel_id}/chapters/{chapter_id}")
async def update_chapter(
    novel_id: str = Path(...),
    chapter_id: str = Path(...),
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    result = await _service.update(novel_id, chapter_id, data, user_id)
    if not result:
        return {"error": "Chapter not found"}
    return result


@router.delete("/novels/{novel_id}/chapters/{chapter_id}")
async def delete_chapter(
    novel_id: str = Path(...),
    chapter_id: str = Path(...),
    user_id: str = Query("system"),
):
    ok = await _service.delete(novel_id, chapter_id, user_id)
    return {"success": ok}


# ──────────────── Raw Text ────────────────

@router.get("/novels/{novel_id}/chapters/{chapter_number}/raw")
async def get_raw_text(
    novel_id: str = Path(...),
    chapter_number: int = Path(...),
    user_id: str = Query("system"),
):
    result = await _service.get_raw_text(novel_id, chapter_number, user_id)
    if not result:
        return {"error": "Chapter not found"}
    return result


# ──────────────── Ensure Chapter ────────────────

@router.post("/novels/{novel_id}/chapters/{chapter_number}/ensure")
async def ensure_chapter(
    novel_id: str = Path(...),
    chapter_number: int = Path(...),
    data: Dict[str, Any] = Body(default={}),
    user_id: str = Query("system"),
):
    return await _service.ensure_chapter(novel_id, chapter_number, data, user_id)


# ──────────────── Micro Beats ────────────────

@router.get("/novels/{novel_id}/chapters/{chapter_number}/micro-beats")
async def get_micro_beats(
    novel_id: str = Path(...),
    chapter_number: int = Path(...),
    user_id: str = Query("system"),
):
    return await _service.get_micro_beats(novel_id, chapter_number, user_id)


@router.put("/novels/{novel_id}/chapters/{chapter_number}/micro-beats")
async def set_micro_beats(
    novel_id: str = Path(...),
    chapter_number: int = Path(...),
    beats: List[Dict[str, Any]] = Body(...),
    user_id: str = Query("system"),
):
    return await _service.set_micro_beats(novel_id, chapter_number, beats, user_id)


# ──────────────── Hint ────────────────

@router.patch("/novels/{novel_id}/chapters/{chapter_number}/hint")
async def update_hint(
    novel_id: str = Path(...),
    chapter_number: int = Path(...),
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    return await _service.update_hint(novel_id, chapter_number, data.get("hint", ""), user_id)


# ──────────────── Structure ────────────────

@router.get("/novels/{novel_id}/chapters/{chapter_number}/structure")
async def get_structure(
    novel_id: str = Path(...),
    chapter_number: int = Path(...),
    user_id: str = Query("system"),
):
    return await _service.get_structure(novel_id, chapter_number, user_id)


# ──────────────── Drafts ────────────────

@router.post("/novels/{novel_id}/chapters/{chapter_number}/drafts")
async def save_draft(
    novel_id: str = Path(...),
    chapter_number: int = Path(...),
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    return await _service.save_draft(novel_id, chapter_number, data, user_id)


@router.get("/novels/{novel_id}/chapters/{chapter_number}/drafts")
async def list_drafts(
    novel_id: str = Path(...),
    chapter_number: int = Path(...),
    user_id: str = Query("system"),
):
    return await _service.list_drafts(novel_id, chapter_number, user_id)


# ──────────────── AI Review ────────────────

@router.post("/novels/{novel_id}/chapters/{chapter_number}/review-ai")
async def ai_review(
    novel_id: str = Path(...),
    chapter_number: int = Path(...),
    user_id: str = Query("system"),
):
    return await _service.ai_review(novel_id, chapter_number, user_id)
