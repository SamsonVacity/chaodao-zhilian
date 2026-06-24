"""
道具事件路由 — 事件 API 端点
"""
from fastapi import APIRouter, Query, Path, Body
from typing import Any, Dict, List, Optional

router = APIRouter(prefix="/api/v1/engine/prop-events", tags=["Prop Events"])

_service = None


def set_service(svc):
    global _service
    _service = svc


@router.post("")
async def record_prop_event(data: Dict = Body(...)):
    """记录道具事件"""
    event = await _service.record_event(data)
    return event.__dict__


@router.get("/prop/{prop_id}")
async def get_prop_events(prop_id: str = Path(...)):
    """获取道具的所有事件"""
    return [e.__dict__ for e in await _service.get_events_for_prop(prop_id)]


@router.get("/novel/{novel_id}")
async def get_timeline(
    novel_id: str = Path(...),
    chapter_number: Optional[int] = Query(None),
):
    """获取小说道具时间线"""
    events = await _service.get_timeline(novel_id, chapter_number)
    return [e.__dict__ for e in events]


@router.get("/novel/{novel_id}/type/{event_type}")
async def get_events_by_type(
    novel_id: str = Path(...),
    event_type: str = Path(...),
):
    """按类型获取事件"""
    return [
        e.__dict__ for e in await _service.get_events_by_type(novel_id, event_type)
    ]


@router.delete("/{event_id}")
async def delete_prop_event(event_id: str = Path(...)):
    """删除事件"""
    ok = await _service.delete_event(event_id)
    return {"deleted": ok}
