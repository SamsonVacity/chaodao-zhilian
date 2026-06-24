"""
统一快照路由 — 故事状态版本控制
"""
from fastapi import APIRouter, Query, Path, Body
from typing import Optional, Dict, Any

router = APIRouter(prefix="/api/v1/engine/snapshots", tags=["Snapshots"])

_service = None


def set_snapshot_service(svc):
    global _service
    _service = svc


@router.get("/novels/{novel_id}/snapshots")
async def list_snapshots(
    novel_id: str = Path(...),
    user_id: str = Query("system"),
):
    return await _service.list_snapshots(user_id, novel_id)


@router.get("/novels/{novel_id}/snapshots/{snapshot_id}")
async def get_snapshot(
    novel_id: str = Path(...),
    snapshot_id: str = Path(...),
    user_id: str = Query("system"),
):
    result = await _service.get_snapshot(user_id, novel_id, snapshot_id)
    if not result:
        return {"error": "Snapshot not found"}
    return result


@router.post("/novels/{novel_id}/snapshots")
async def create_snapshot(
    novel_id: str = Path(...),
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    data["novel_id"] = novel_id
    return await _service.create_snapshot(user_id, data)


@router.post("/novels/{novel_id}/snapshots/{snapshot_id}/rollback")
async def rollback(
    novel_id: str = Path(...),
    snapshot_id: str = Path(...),
    user_id: str = Query("system"),
):
    return await _service.rollback(user_id, novel_id, snapshot_id)


@router.delete("/novels/{novel_id}/snapshots/{snapshot_id}")
async def delete_snapshot(
    novel_id: str = Path(...),
    snapshot_id: str = Path(...),
    user_id: str = Query("system"),
):
    ok = await _service.delete_snapshot(user_id, novel_id, snapshot_id)
    return {"success": ok}
