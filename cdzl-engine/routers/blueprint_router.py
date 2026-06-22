"""Blueprint Router — 蓝图规划 API"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional, List, Dict, Any

from ..services.llm_service import llm_service

router = APIRouter(tags=["blueprint"])


class PlanActRequest(BaseModel):
    novel_id: str
    act_number: int = 1
    start_chapter: int = 1
    end_chapter: int = 10
    structure_type: Optional[str] = "THREE_ACT"
    existing_events: Optional[List[Dict]] = []

class PlanChapterRequest(BaseModel):
    novel_id: str
    chapter_number: int = 1
    phase: str = "development"
    total_chapters: int = 50
    character_focus: Optional[Dict[str, Any]] = {}
    foreshadows: Optional[List[Dict]] = []

class EvaluateRequest(BaseModel):
    novel_id: str
    chapter_number: int = 1
    chapter_content: str = ""
    plan_content: Optional[Dict[str, Any]] = {}


@router.post("/api/v1/engine/blueprint/plan-act")
async def plan_act(req: PlanActRequest):
    """LLM 规划一幕"""
    prompt = f"""请为一部小说的第{req.act_number}幕（第{req.start_chapter}章至第{req.end_chapter}章）进行规划。

结构类型：{req.structure_type}
已有事件：{req.existing_events}

请以 JSON 格式返回：
{{
  "act_number": {req.act_number},
  "major_events": [{{"chapter": 章节号, "event": "事件描述", "significance": "重要性"}}],
  "character_arcs": [{{"name": "角色名", "arc": "弧线描述", "key_chapter": 关键章节}}],
  "themes": ["主题1", "主题2"]
}}"""

    try:
        result = await llm_service.structured_json_generate(prompt)
        return {"code": 200, "data": result}
    except Exception as e:
        raise HTTPException(500, f"LLM 调用失败: {e}")

@router.post("/api/v1/engine/blueprint/plan-chapter")
async def plan_chapter(req: PlanChapterRequest):
    """LLM 规划单章"""
    prompt = f"""请为一部小说的第{req.chapter_number}章（阶段：{req.phase}，共{req.total_chapters}章）提供章节蓝图。

角色关注：{req.character_focus}
待注入伏笔：{req.foreshadows}

请以 JSON 格式返回：
{{
  "chapter_number": {req.chapter_number},
  "phase": "{req.phase}",
  "beat_contract": {{
    "beats": [{{"type": "节拍类型", "description": "节拍描述", "word_budget": 字数}}]
  }},
  "foreshadow_injections": [{{"id": "伏笔ID", "hint_text": "暗示文本"}}],
  "character_focus": {{"主角": "本意角色弧线进展"}},
  "word_budget": 3000
}}"""

    try:
        result = await llm_service.structured_json_generate(prompt)
        return {"code": 200, "data": result}
    except Exception as e:
        raise HTTPException(500, f"LLM 调用失败: {e}")

@router.post("/api/v1/engine/blueprint/evaluate")
async def evaluate_plan(req: EvaluateRequest):
    """LLM 评估章节是否符合规划"""
    if not req.chapter_content.strip():
        raise HTTPException(400, "章节内容不能为空")

    prompt = f"""请评估以下章节内容与规划的符合度。

【章节内容】
{req.chapter_content[:3000]}

【规划】
{req.plan_content}

请以 JSON 格式返回：
{{
  "compliance_score": 0-100,
  "issues": ["问题1", "问题2"],
  "suggestions": ["建议1", "建议2"]
}}"""

    try:
        result = await llm_service.structured_json_generate(prompt)
        return {"code": 200, "data": result}
    except Exception as e:
        raise HTTPException(500, f"LLM 调用失败: {e}")
