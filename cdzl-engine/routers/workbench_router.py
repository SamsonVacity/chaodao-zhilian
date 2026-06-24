"""
工作台路由 — 聚合上下文
"""
from fastapi import APIRouter, Query, Path

router = APIRouter(prefix="/api/v1/engine/workbench", tags=["Workbench"])

_service = None


def set_workbench_service(svc):
    global _service
    _service = svc


@router.get("/novels/{novel_id}/workbench-context")
async def get_context(
    novel_id: str = Path(...),
    user_id: str = Query("system"),
):
    return await _service.get_context(novel_id, user_id)
