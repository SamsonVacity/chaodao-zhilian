"""
Structure Router — 故事结构树 API
"""
import json
import logging
from typing import Optional

from fastapi import APIRouter, HTTPException, Query, Body, Path

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine/structure", tags=["structure"])

_structure_service = None


def set_structure_service(service):
    global _structure_service
    _structure_service = service


# ========================================================================
# Tree
# ========================================================================

@router.get("/novels/{novel_id}/tree")
async def get_tree(
    novel_id: str = Path(...),
    user_id: str = Query(...),
):
    """获取完整结构树"""
    try:
        return await _structure_service.get_tree(user_id, novel_id)
    except ValueError as e:
        raise HTTPException(400, str(e))


# ========================================================================
# Node CRUD
# ========================================================================

@router.post("/novels/{novel_id}/nodes", status_code=201)
async def create_node(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    body: dict = Body(...),
):
    """创建结构节点"""
    body["novel_id"] = novel_id
    try:
        return await _structure_service.create_node(user_id, body)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.put("/nodes/{node_id}")
async def update_node(
    node_id: str = Path(...),
    user_id: str = Query(...),
    body: dict = Body(...),
):
    """更新结构节点"""
    result = await _structure_service.update_node(user_id, node_id, body)
    if not result:
        raise HTTPException(404, "Node not found")
    return result


@router.delete("/nodes/{node_id}")
async def delete_node(
    node_id: str = Path(...),
    user_id: str = Query(...),
):
    """删除节点（递归删除子节点）"""
    try:
        return await _structure_service.delete_node(user_id, node_id)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.put("/nodes/reorder")
async def reorder_nodes(
    user_id: str = Query(...),
    body: dict = Body(...),
):
    """重排序节点"""
    try:
        return await _structure_service.reorder_nodes(user_id, body)
    except ValueError as e:
        raise HTTPException(400, str(e))
