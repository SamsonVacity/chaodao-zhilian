"""
道具管理路由 — CRUD + 事件 + 时间线
"""
from fastapi import APIRouter, Query, Path, Body
from typing import Optional, Dict, Any

router = APIRouter(prefix="/api/v1/engine/props", tags=["Props"])

_service = None


def set_props_service(svc):
    global _service
    _service = svc


@router.get("")
async def list_props(
    user_id: str = Query("system"),
    novel_id: str = Query(...),
):
    return await _service.list_all(novel_id, user_id)


@router.get("/{prop_id}")
async def get_prop(
    prop_id: str = Path(...),
    user_id: str = Query("system"),
):
    result = await _service.get_one(prop_id, user_id)
    if not result:
        return {"error": "Prop not found"}
    return result


@router.post("")
async def create_prop(
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    return await _service.create(user_id, data)


@router.put("/{prop_id}")
async def update_prop(
    prop_id: str = Path(...),
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    result = await _service.update(user_id, prop_id, data)
    if not result:
        return {"error": "Prop not found"}
    return result


@router.delete("/{prop_id}")
async def delete_prop(
    prop_id: str = Path(...),
    user_id: str = Query("system"),
):
    ok = await _service.delete(user_id, prop_id)
    return {"success": ok}


@router.post("/{prop_id}/events")
async def add_event(
    prop_id: str = Path(...),
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    result = await _service.add_event(user_id, prop_id, data)
    if not result:
        return {"error": "Prop not found"}
    return result


@router.get("/{prop_id}/events")
async def list_events(
    prop_id: str = Path(...),
    user_id: str = Query("system"),
):
    return await _service.list_events(user_id, prop_id)


@router.get("/{prop_id}/timeline")
async def get_timeline(
    prop_id: str = Path(...),
    user_id: str = Query("system"),
):
    return await _service.get_timeline(user_id, prop_id)
