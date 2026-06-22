"""Audit Router — 审计系统 API"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional, List

from ..services.llm_service import llm_service

router = APIRouter(tags=["audit"])


class AuditRequest(BaseModel):
    novel_id: str
    chapter_number: int = 1
    chapter_content: str = ""

class AntiAIRequest(BaseModel):
    novel_id: str
    chapter_number: int = 1
    chapter_content: str = ""

class ClicheScanRequest(BaseModel):
    novel_id: str
    chapter_number: int = 1
    chapter_content: str = ""

class ConflictDiagnosticRequest(BaseModel):
    novel_id: str
    chapter_number: int = 1
    chapter_content: str = ""

class ImprovementRequest(BaseModel):
    novel_id: str
    chapter_number: int = 1
    chapter_content: str = ""


@router.post("/api/v1/engine/audit/run")
async def run_audit(req: AuditRequest):
    """运行完整审计"""
    if not req.chapter_content.strip():
        raise HTTPException(400, "章节内容不能为空")

    prompt = f"""请对以下小说章节进行全面审计：

【章节内容】
{req.chapter_content[:4000]}

请以 JSON 格式返回：
{{
  "overall_score": 0-100,
  "prose_quality": {{"score": 0-100, "issues": []}},
  "character_consistency": {{"score": 0-100, "issues": []}},
  "plot_coherence": {{"score": 0-100, "issues": []}},
  "pacing": {{"score": 0-100, "issues": []}},
  "suggestions": ["改进建议1", "改进建议2"]
}}"""

    try:
        result = await llm_service.structured_json_generate(prompt)
        return {"code": 200, "data": result}
    except Exception as e:
        raise HTTPException(500, f"LLM 调用失败: {e}")

@router.post("/api/v1/engine/audit/anti-ai")
async def detect_anti_ai(req: AntiAIRequest):
    """AI 写作检测"""
    if not req.chapter_content.strip():
        raise HTTPException(400, "章节内容不能为空")

    prompt = f"""请分析以下小说的 AI 写作特征。关注：模式化句式、过度工整的结构、缺乏情感波动、陈词滥调。

【文本】
{req.chapter_content[:3000]}

请以 JSON 格式返回：
{{
  "ai_probability": 0-100,
  "flagged_phrases": ["可疑短语"],
  "style_markers": {{"repetition": "重复度", "formulaic": "公式化程度"}},
  "human_score": 0-100
}}"""

    try:
        result = await llm_service.structured_json_generate(prompt)
        return {"code": 200, "data": result}
    except Exception as e:
        raise HTTPException(500, f"LLM 调用失败: {e}")

@router.post("/api/v1/engine/audit/cliches")
async def scan_cliches(req: ClicheScanRequest):
    """陈词滥调扫描"""
    if not req.chapter_content.strip():
        raise HTTPException(400, "章节内容不能为空")

    prompt = f"""请扫描以下小说文本中的陈词滥调（网文俗套、老掉牙比喻、刻板描写）。

【文本】
{req.chapter_content[:3000]}

请以 JSON 格式返回：
{{
  "cliches": [{{"phrase": "陈词", "type": "类型", "suggestion": "改进建议"}}],
  "cliche_density": "低/中/高"
}}"""

    try:
        result = await llm_service.structured_json_generate(prompt)
        return {"code": 200, "data": result}
    except Exception as e:
        raise HTTPException(500, f"LLM 调用失败: {e}")

@router.post("/api/v1/engine/audit/conflicts")
async def diagnose_conflicts(req: ConflictDiagnosticRequest):
    """冲突诊断"""
    if not req.chapter_content.strip():
        raise HTTPException(400, "章节内容不能为空")

    prompt = f"""请诊断以下小说章节中的冲突质量。关注：冲突是否真实、解决是否合理、张力是否足够。

【文本】
{req.chapter_content[:3000]}

请以 JSON 格式返回：
{{
  "conflicts_found": [{{"type": "冲突类型", "description": "描述", "quality": 0-10}}],
  "resolution_quality": 0-10,
  "tension_score": 0-100
}}"""

    try:
        result = await llm_service.structured_json_generate(prompt)
        return {"code": 200, "data": result}
    except Exception as e:
        raise HTTPException(500, f"LLM 调用失败: {e}")

@router.post("/api/v1/engine/audit/improvement")
async def get_improvement_plan(req: ImprovementRequest):
    """生成改进计划"""
    if not req.chapter_content.strip():
        raise HTTPException(400, "章节内容不能为空")

    prompt = f"""请为以下小说章节生成改进计划。

【章节内容】
{req.chapter_content[:3000]}

请以 JSON 格式返回：
{{
  "action_items": [{{"priority": "高/中/低", "action": "改进项", "reason": "原因"}}],
  "overall_assessment": "总体评价"
}}"""

    try:
        result = await llm_service.structured_json_generate(prompt)
        return {"code": 200, "data": result}
    except Exception as e:
        raise HTTPException(500, f"LLM 调用失败: {e}")
