"""
读者模拟路由 — 模拟读者反馈
"""
from fastapi import APIRouter, Query, Path, Body
from typing import Optional, Dict, Any

router = APIRouter(prefix="/api/v1/engine/reader", tags=["Reader"])

_service = None


def set_reader_service(svc):
    global _service
    _service = svc


@router.post("/novels/{novel_id}/reader-feedback")
async def simulate_readers(
    novel_id: str = Path(...),
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    data["novel_id"] = novel_id
    return await _service.simulate_readers(user_id, data)


@router.get("/novels/{novel_id}/reader-feedback")
async def list_feedbacks(
    novel_id: str = Path(...),
    user_id: str = Query("system"),
    chapter_number: Optional[int] = Query(None),
):
    return await _service.list_feedbacks(user_id, novel_id, chapter_number)
