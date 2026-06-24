"""
Workflows Router — 工作流编排 API
"""
import json
import logging
from typing import Optional

from fastapi import APIRouter, HTTPException, Query, Body, Path

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine/workflows", tags=["workflows"])

_workflows_service = None


def set_workflows_service(service):
    global _workflows_service
    _workflows_service = service


# ========================================================================
# Workflow CRUD
# ========================================================================

@router.get("/novels/{novel_id}")
async def list_workflows(
    novel_id: str = Path(...),
    user_id: str = Query(..., description="用户ID"),
):
    if not _workflows_service:
        raise HTTPException(503, "Service not initialized")
    return await _workflows_service.list_workflows(user_id, novel_id)


@router.get("/{workflow_id}")
async def get_workflow(
    workflow_id: str = Path(...),
    user_id: str = Query(...),
):
    result = await _workflows_service.get_workflow(user_id, workflow_id)
    if not result:
        raise HTTPException(404, "Workflow not found")
    return result


@router.post("/novels/{novel_id}", status_code=201)
async def create_workflow(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    body: dict = Body(...),
):
    return await _workflows_service.create_workflow(user_id, novel_id, body)


@router.put("/{workflow_id}")
async def update_workflow(
    workflow_id: str = Path(...),
    user_id: str = Query(...),
    body: dict = Body(...),
):
    result = await _workflows_service.update_workflow(user_id, workflow_id, body)
    if not result:
        raise HTTPException(404, "Workflow not found")
    return result


@router.delete("/{workflow_id}")
async def delete_workflow(
    workflow_id: str = Path(...),
    user_id: str = Query(...),
):
    deleted = await _workflows_service.delete_workflow(user_id, workflow_id)
    if not deleted:
        raise HTTPException(404, "Workflow not found")
    return {"deleted": True}


# ========================================================================
# Workflow 执行
# ========================================================================

@router.post("/{workflow_id}/execute", status_code=201)
async def execute_workflow(
    workflow_id: str = Path(...),
    user_id: str = Query(...),
    chapter_id: str = Body(..., embed=True),
):
    try:
        return await _workflows_service.execute_workflow(user_id, workflow_id, chapter_id)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("/{workflow_id}/runs")
async def get_workflow_runs(
    workflow_id: str = Path(...),
    user_id: str = Query(...),
):
    return await _workflows_service.get_workflow_runs(user_id, workflow_id)


@router.get("/runs/{run_id}")
async def get_run_detail(
    run_id: str = Path(...),
    user_id: str = Query(...),
):
    result = await _workflows_service.get_run_detail(user_id, run_id)
    if not result:
        raise HTTPException(404, "Run not found")
    return result


# ========================================================================
# Governance Rules CRUD
# ========================================================================

@router.get("/novels/{novel_id}/rules")
async def list_rules(
    novel_id: str = Path(...),
    user_id: str = Query(...),
):
    return await _workflows_service.list_rules(user_id, novel_id)


@router.get("/rules/{rule_id}")
async def get_rule(
    rule_id: str = Path(...),
    user_id: str = Query(...),
):
    result = await _workflows_service.get_rule(user_id, rule_id)
    if not result:
        raise HTTPException(404, "Rule not found")
    return result


@router.post("/novels/{novel_id}/rules", status_code=201)
async def create_rule(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    body: dict = Body(...),
):
    return await _workflows_service.create_rule(user_id, novel_id, body)


@router.put("/rules/{rule_id}")
async def update_rule(
    rule_id: str = Path(...),
    user_id: str = Query(...),
    body: dict = Body(...),
):
    result = await _workflows_service.update_rule(user_id, rule_id, body)
    if not result:
        raise HTTPException(404, "Rule not found")
    return result


@router.delete("/rules/{rule_id}")
async def delete_rule(
    rule_id: str = Path(...),
    user_id: str = Query(...),
):
    deleted = await _workflows_service.delete_rule(user_id, rule_id)
    if not deleted:
        raise HTTPException(404, "Rule not found")
    return {"deleted": True}


# ========================================================================
# Governance Checks
# ========================================================================

@router.post("/novels/{novel_id}/checks", status_code=201)
async def run_governance_check(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    chapter_id: str = Body(..., embed=True),
    rule_id: Optional[str] = Body(None, embed=True),
):
    try:
        return await _workflows_service.run_governance_check(user_id, novel_id, chapter_id, rule_id)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("/novels/{novel_id}/checks")
async def list_checks(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    chapter_id: Optional[str] = Query(None),
):
    return await _workflows_service.list_checks(user_id, novel_id, chapter_id)


# ========================================================================
# Chapter Budget CRUD
# ========================================================================

@router.get("/novels/{novel_id}/budgets")
async def get_budget(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    chapter_id: Optional[str] = Query(None),
):
    result = await _workflows_service.get_budget(user_id, novel_id, chapter_id)
    if not result:
        raise HTTPException(404, "Budget not found")
    return result


@router.post("/novels/{novel_id}/budgets", status_code=201)
async def create_budget(
    novel_id: str = Path(...),
    user_id: str = Query(...),
    body: dict = Body(...),
):
    body["novel_id"] = novel_id
    return await _workflows_service.create_budget(user_id, novel_id, body)


@router.put("/budgets/{budget_id}")
async def update_budget(
    budget_id: str = Path(...),
    user_id: str = Query(...),
    body: dict = Body(...),
):
    result = await _workflows_service.update_budget(user_id, budget_id, body)
    if not result:
        raise HTTPException(404, "Budget not found")
    return result


# ========================================================================
# Presets
# ========================================================================

@router.get("/presets")
async def get_preset_workflows(
    type: Optional[str] = Query(None, description="类型: chapter/arc/novel/custom"),
):
    return _workflows_service.get_preset_workflows(type)


@router.get("/presets/default-rules")
async def get_default_rules():
    return _workflows_service.get_default_rules()
