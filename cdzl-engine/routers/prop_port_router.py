"""
道具端口路由 — 导入/导出/模板 API 端点
"""
from fastapi import APIRouter, Query, Path, Body
from typing import Any, Dict, List, Optional

router = APIRouter(prefix="/api/v1/engine/prop-port", tags=["Prop Port"])

_service = None


def set_service(svc):
    global _service
    _service = svc


@router.get("/templates")
async def list_templates():
    """列出道具模板"""
    templates = _service.list_templates()
    return [t.__dict__ for t in templates]


@router.get("/templates/{template_id}")
async def get_template(template_id: str = Path(...)):
    """获取道具模板详情"""
    t = _service.get_template(template_id)
    if not t:
        return {"error": "Template not found"}
    return t.__dict__


@router.post("/import/template/{template_id}")
async def import_from_template(
    template_id: str = Path(...),
    novel_id: str = Query(...),
    overrides: Optional[Dict] = Body(None),
):
    """从模板创建道具"""
    result = await _service.import_from_template(novel_id, template_id, overrides)
    return result.__dict__


@router.post("/import/json")
async def import_from_json(
    novel_id: str = Query(...),
    json_data: str = Body(...),
):
    """从 JSON 批量导入道具"""
    result = await _service.import_from_json(novel_id, json_data)
    return result.__dict__


@router.get("/export/{prop_id}")
async def export_prop(prop_id: str = Path(...)):
    """导出单个道具"""
    data = await _service.export_prop(prop_id)
    if not data:
        return {"error": "Prop not found"}
    return data.__dict__


@router.get("/export/novel/{novel_id}")
async def export_all_props(novel_id: str = Path(...)):
    """导出小说全部道具"""
    items = await _service.export_all(novel_id)
    return [i.__dict__ for i in items]


@router.post("/batch/status")
async def batch_update_status(
    prop_ids: List[str] = Body(...),
    new_status: str = Body(...),
):
    """批量更新道具状态"""
    results = await _service.batch_update_status(prop_ids, new_status)
    return results
