"""
故事汇合点路由 — 多线汇聚管理
"""
from fastapi import APIRouter, Query, Path, Body
from typing import Optional, Dict, Any

router = APIRouter(prefix="/api/v1/engine/confluence", tags=["Confluence"])

_service = None


def set_confluence_service(svc):
    global _service
    _service = svc


@router.get("/novels/{novel_id}/confluence")
async def list_points(
    novel_id: str = Path(...),
    user_id: str = Query("system"),
):
    return await _service.list_by_novel(novel_id, user_id)


@router.post("/novels/{novel_id}/confluence")
async def create_point(
    novel_id: str = Path(...),
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    return await _service.create(novel_id, data, user_id)


@router.get("/novels/{novel_id}/confluence/{point_id}")
async def get_point(
    point_id: str = Path(...),
    user_id: str = Query("system"),
):
    result = await _service.get_one(point_id, user_id)
    if not result:
        return {"error": "Confluence point not found"}
    return result


@router.patch("/novels/{novel_id}/confluence/{point_id}")
async def update_point(
    point_id: str = Path(...),
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    result = await _service.update(point_id, data, user_id)
    if not result:
        return {"error": "Confluence point not found"}
    return result


@router.delete("/novels/{novel_id}/confluence/{point_id}")
async def delete_point(
    point_id: str = Path(...),
    user_id: str = Query("system"),
):
    ok = await _service.delete(point_id, user_id)
    return {"success": ok}


@router.post("/novels/{novel_id}/confluence/{point_id}/resolve")
async def resolve_point(
    point_id: str = Path(...),
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    result = await _service.resolve(point_id, data, user_id)
    if not result:
        return {"error": "Confluence point not found"}
    return result
