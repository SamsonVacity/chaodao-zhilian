"""
章节元素关联路由 — 将元素绑定到章节
"""
from fastapi import APIRouter, Query, Path, Body
from typing import Optional, Dict, Any

router = APIRouter(prefix="/api/v1/engine/chapter-elements", tags=["Chapter Elements"])

_service = None


def set_chapter_element_service(svc):
    global _service
    _service = svc


@router.get("/novels/{novel_id}/chapters/{chapter_number}/elements")
async def list_elements(
    novel_id: str = Path(...),
    chapter_number: int = Path(...),
    user_id: str = Query("system"),
    type: Optional[str] = Query(None, alias="type"),
):
    return await _service.list_by_chapter(novel_id, chapter_number, user_id, type)


@router.post("/novels/{novel_id}/chapters/{chapter_number}/elements")
async def create_element(
    novel_id: str = Path(...),
    chapter_number: int = Path(...),
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    return await _service.create(novel_id, chapter_number, data, user_id)


@router.patch("/novels/{novel_id}/chapters/{chapter_number}/elements/{element_id}")
async def update_element(
    element_id: str = Path(...),
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    result = await _service.update(element_id, data, user_id)
    if not result:
        return {"error": "Element not found"}
    return result


@router.delete("/novels/{novel_id}/chapters/{chapter_number}/elements/{element_id}")
async def delete_element(
    element_id: str = Path(...),
    user_id: str = Query("system"),
):
    ok = await _service.delete(element_id, user_id)
    return {"success": ok}
