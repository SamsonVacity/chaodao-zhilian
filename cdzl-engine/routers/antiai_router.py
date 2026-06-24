"""
AI 防御路由 — 规则/白名单/扫描/统计
"""
from fastapi import APIRouter, Query, Path, Body
from typing import Optional, Dict, Any

router = APIRouter(prefix="/api/v1/engine/anti-ai", tags=["Anti-AI"])

_service = None


def set_antiai_service(svc):
    global _service
    _service = svc


# ──────────────── Rules ────────────────

@router.get("/novels/{novel_id}/anti-ai/rules")
async def list_rules(
    novel_id: str = Path(...),
    user_id: str = Query("system"),
    category: str = Query(""),
    active: bool = Query(True),
):
    return await _service.list_rules(novel_id, user_id, category, active)


@router.post("/novels/{novel_id}/anti-ai/rules")
async def create_rule(
    novel_id: str = Path(...),
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    return await _service.create_rule(novel_id, data, user_id)


@router.patch("/novels/{novel_id}/anti-ai/rules/{rule_id}")
async def update_rule(
    novel_id: str = Path(...),
    rule_id: str = Path(...),
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    result = await _service.update_rule(novel_id, rule_id, data, user_id)
    if not result:
        return {"error": "Rule not found"}
    return result


@router.delete("/novels/{novel_id}/anti-ai/rules/{rule_id}")
async def delete_rule(
    novel_id: str = Path(...),
    rule_id: str = Path(...),
    user_id: str = Query("system"),
):
    ok = await _service.delete_rule(novel_id, rule_id, user_id)
    return {"success": ok}


# ──────────────── Whitelist ────────────────

@router.get("/novels/{novel_id}/anti-ai/whitelist")
async def list_whitelist(
    novel_id: str = Path(...),
    user_id: str = Query("system"),
):
    return await _service.list_whitelist(novel_id, user_id)


@router.post("/novels/{novel_id}/anti-ai/whitelist")
async def add_whitelist(
    novel_id: str = Path(...),
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    return await _service.add_whitelist(novel_id, data, user_id)


@router.delete("/novels/{novel_id}/anti-ai/whitelist/{entry_id}")
async def remove_whitelist(
    novel_id: str = Path(...),
    entry_id: str = Path(...),
    user_id: str = Query("system"),
):
    ok = await _service.remove_whitelist(novel_id, entry_id, user_id)
    return {"success": ok}


# ──────────────── Scan ────────────────

@router.post("/novels/{novel_id}/anti-ai/scan")
async def scan(
    novel_id: str = Path(...),
    data: Dict[str, Any] = Body(...),
    user_id: str = Query("system"),
):
    return await _service.scan(novel_id, data, user_id)


@router.get("/novels/{novel_id}/anti-ai/scan/results")
async def get_scan_results(
    novel_id: str = Path(...),
    user_id: str = Query("system"),
    chapter_number: Optional[int] = Query(None),
):
    return await _service.get_scan_results(novel_id, user_id, chapter_number)


@router.get("/novels/{novel_id}/anti-ai/statistics")
async def get_statistics(
    novel_id: str = Path(...),
    user_id: str = Query("system"),
):
    return await _service.get_statistics(novel_id, user_id)
