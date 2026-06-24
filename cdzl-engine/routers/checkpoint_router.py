"""
检查点路由 — 版本控制：创建/恢复/快照/对比
"""
from fastapi import APIRouter, Query, Path, Body
from typing import Optional, Dict, Any

router = APIRouter(prefix="/api/v1/engine/checkpoints", tags=["Checkpoints"])

_service = None


def set_checkpoint_service(svc):
    global _service
    _service = svc


# ──────────────── Checkpoint ────────────────

@router.get("")
async def list_checkpoints(
    novel_id: str = Query(...),
    user_id: str = Query("system"),
):
    return await _service.list_by_novel(novel_id, user_id)


@router.get("/{checkpoint_id}")
async def get_checkpoint(
    checkpoint_id: str = Path(...),
    user_id: str = Query("system"),
):
    result = await _service.get_one(checkpoint_id, user_id)
    if not result:
        return {"error": "Checkpoint not found"}
    return result


@router.post("")
async def create_checkpoint(
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    return await _service.create(data.get("novel_id", ""), data, user_id)


@router.post("/auto")
async def auto_create_checkpoint(
    data: Dict[str, Any] = Body(...),
):
    return await _service.auto_create(
        data.get("novel_id", ""),
        data.get("name", ""),
        data.get("snapshot_type", "auto"),
    )


@router.post("/{checkpoint_id}/restore")
async def restore_checkpoint(
    checkpoint_id: str = Path(...),
    user_id: str = Query("system"),
):
    return await _service.restore(checkpoint_id, user_id)


@router.delete("/{checkpoint_id}")
async def delete_checkpoint(
    checkpoint_id: str = Path(...),
    user_id: str = Query("system"),
):
    ok = await _service.delete(checkpoint_id, user_id)
    return {"success": ok}


# ──────────────── Snapshot ────────────────

@router.get("/{checkpoint_id}/snapshots")
async def list_snapshots(
    checkpoint_id: str = Path(...),
    user_id: str = Query("system"),
):
    return await _service.list_snapshots(checkpoint_id, user_id)


@router.get("/{checkpoint_id}/snapshots/{snapshot_id}")
async def get_snapshot(
    checkpoint_id: str = Path(...),
    snapshot_id: str = Path(...),
    user_id: str = Query("system"),
):
    result = await _service.get_snapshot(checkpoint_id, snapshot_id, user_id)
    if not result:
        return {"error": "Snapshot not found"}
    return result


@router.post("/{checkpoint_id}/snapshots")
async def create_snapshot(
    checkpoint_id: str = Path(...),
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    result = await _service.create_snapshot(checkpoint_id, data, user_id)
    if not result:
        return {"error": "Checkpoint not found"}
    return result


@router.get("/{checkpoint_id}/compare")
async def compare_snapshots(
    checkpoint_id: str = Path(...),
    from_snap: str = Query(..., alias="from"),
    to_snap: str = Query(..., alias="to"),
    user_id: str = Query("system"),
):
    return await _service.compare_snapshots(checkpoint_id, from_snap, to_snap, user_id)
