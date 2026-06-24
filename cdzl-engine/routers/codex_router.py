"""
知识法典路由 — 结构化知识 CRUD + 分类 + 搜索
"""
from fastapi import APIRouter, Query, Path, Body
from typing import Optional, Dict, Any

router = APIRouter(prefix="/api/v1/engine/codex", tags=["Codex"])

_service = None


def set_codex_service(svc):
    global _service
    _service = svc


@router.get("")
async def list_entries(
    novel_id: str = Query(...),
):
    return await _service.list_by_novel(novel_id)


@router.post("")
async def create_entry(
    data: Dict[str, Any] = Body(...),
):
    return await _service.create(data)


@router.get("/{entry_id}")
async def get_entry(
    entry_id: str = Path(...),
):
    result = await _service.get_one(entry_id)
    if not result:
        return {"error": "Entry not found"}
    return result


@router.put("/{entry_id}")
async def update_entry(
    entry_id: str = Path(...),
    data: Dict[str, Any] = Body(...),
):
    result = await _service.update(entry_id, data)
    if not result:
        return {"error": "Entry not found"}
    return result


@router.delete("/{entry_id}")
async def delete_entry(
    entry_id: str = Path(...),
):
    ok = await _service.delete(entry_id)
    return {"success": ok}


@router.get("/categories/{novel_id}")
async def list_categories(
    novel_id: str = Path(...),
):
    return await _service.list_categories(novel_id)


@router.post("/search")
async def search(
    data: Dict[str, Any] = Body(...),
):
    novel_id = data.get("novel_id", "")
    query = data.get("query", "")
    return await _service.search(novel_id, query)
