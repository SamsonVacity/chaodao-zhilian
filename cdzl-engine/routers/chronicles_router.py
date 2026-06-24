"""
编年史路由 — 双螺旋时间线
"""
from fastapi import APIRouter, Query, Path, Body
from typing import Optional, Dict, Any

router = APIRouter(prefix="/api/v1/engine/chronicles", tags=["Chronicles"])

_service = None


def set_chronicles_service(svc):
    global _service
    _service = svc


# ──────────────── Events ────────────────

@router.get("/novels/{novel_id}/chronicles/events")
async def list_events(
    novel_id: str = Path(...),
    user_id: str = Query("system"),
    chapter_number: Optional[int] = Query(None),
    event_type: Optional[str] = Query(None),
):
    return await _service.list_events(novel_id, user_id, chapter_number, event_type)


@router.post("/novels/{novel_id}/chronicles/events")
async def create_event(
    user_id: str = Query("system"),
    data: Dict[str, Any] = Body(...),
):
    return await _service.create_event(user_id, data)


@router.get("/novels/{novel_id}/chronicles/events/{event_id}")
async def get_event(
    event_id: str = Path(...),
    user_id: str = Query("system"),
):
    result = await _service.get_event(event_id, user_id)
    if not result:
        return {"error": "Event not found"}
    return result


@router.patch("/novels/{novel_id}/chronicles/events/{event_id}")
async def update_event(
    event_id: str = Path(...),
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    result = await _service.update_event(event_id, user_id, data)
    if not result:
        return {"error": "Event not found"}
    return result


@router.delete("/novels/{novel_id}/chronicles/events/{event_id}")
async def delete_event(
    event_id: str = Path(...),
    user_id: str = Query("system"),
):
    ok = await _service.delete_event(event_id, user_id)
    return {"success": ok}


# ──────────────── Timeline ────────────────

@router.get("/novels/{novel_id}/chronicles/timeline")
async def get_timeline(
    novel_id: str = Path(...),
    user_id: str = Query("system"),
):
    return await _service.get_timeline(novel_id, user_id)


# ──────────────── Snapshots ────────────────

@router.get("/novels/{novel_id}/chronicles/snapshots")
async def list_snapshots(
    novel_id: str = Path(...),
    user_id: str = Query("system"),
):
    return await _service.list_snapshots(novel_id, user_id)


@router.post("/novels/{novel_id}/chronicles/snapshots")
async def create_snapshot(
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    return await _service.create_snapshot(user_id, data)
