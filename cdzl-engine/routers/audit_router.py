"""Audit Router — 审计系统 API（重构：使用 AuditService）"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional, List

from services.audit_service import audit_service

router = APIRouter(tags=["audit"])


class AuditRequest(BaseModel):
    novel_id: str
    chapter_number: int = 1
    chapter_content: str = ""

class FullAuditRequest(BaseModel):
    novel_id: str
    chapter_number: int = 1
    chapter_content: str = ""


@router.post("/api/v1/engine/audit/run")
async def run_audit(req: AuditRequest):
    """运行完整审计（5维度）"""
    if not req.chapter_content.strip():
        raise HTTPException(400, "章节内容不能为空")

    try:
        result = await audit_service.run_audit(
            novel_id=req.novel_id,
            chapter_number=req.chapter_number,
            chapter_content=req.chapter_content,
        )
        return {"code": 200, "data": result.to_dict()}
    except Exception as e:
        raise HTTPException(500, f"审计失败: {e}")

@router.post("/api/v1/engine/audit/anti-ai")
async def detect_anti_ai(req: AuditRequest):
    """AI 写作检测（规则+LLM双层）"""
    if not req.chapter_content.strip():
        raise HTTPException(400, "章节内容不能为空")

    try:
        result = await audit_service.detect_anti_ai(
            novel_id=req.novel_id,
            chapter_number=req.chapter_number,
            chapter_content=req.chapter_content,
        )
        return {"code": 200, "data": result.to_dict()}
    except Exception as e:
        raise HTTPException(500, f"AI检测失败: {e}")

@router.post("/api/v1/engine/audit/cliches")
async def scan_cliches(req: AuditRequest):
    """陈词滥调扫描（规则+LLM双层）"""
    if not req.chapter_content.strip():
        raise HTTPException(400, "章节内容不能为空")

    try:
        result = await audit_service.scan_cliches(
            novel_id=req.novel_id,
            chapter_number=req.chapter_number,
            chapter_content=req.chapter_content,
        )
        return {"code": 200, "data": result.to_dict()}
    except Exception as e:
        raise HTTPException(500, f"陈词滥调扫描失败: {e}")

@router.post("/api/v1/engine/audit/conflicts")
async def diagnose_conflicts(req: AuditRequest):
    """冲突诊断"""
    if not req.chapter_content.strip():
        raise HTTPException(400, "章节内容不能为空")

    try:
        result = await audit_service.diagnose_conflicts(
            novel_id=req.novel_id,
            chapter_number=req.chapter_number,
            chapter_content=req.chapter_content,
        )
        return {"code": 200, "data": result.to_dict()}
    except Exception as e:
        raise HTTPException(500, f"冲突诊断失败: {e}")

@router.post("/api/v1/engine/audit/improvement")
async def get_improvement_plan(req: AuditRequest):
    """生成改进计划"""
    if not req.chapter_content.strip():
        raise HTTPException(400, "章节内容不能为空")

    try:
        result = await audit_service.get_improvement_plan(
            novel_id=req.novel_id,
            chapter_number=req.chapter_number,
            chapter_content=req.chapter_content,
        )
        return {"code": 200, "data": result.to_dict()}
    except Exception as e:
        raise HTTPException(500, f"改进计划生成失败: {e}")

@router.post("/api/v1/engine/audit/full")
async def run_full_audit(req: FullAuditRequest):
    """运行全套审计（所有子项并行）"""
    if not req.chapter_content.strip():
        raise HTTPException(400, "章节内容不能为空")

    try:
        result = await audit_service.run_full_audit(
            novel_id=req.novel_id,
            chapter_number=req.chapter_number,
            chapter_content=req.chapter_content,
        )
        return {"code": 200, "data": result}
    except Exception as e:
        raise HTTPException(500, f"全套审计失败: {e}")
