"""Blueprint Router — 蓝图规划 API（重构：使用 BlueprintService）"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional, List, Dict, Any

from services.blueprint_service import blueprint_service

router = APIRouter(tags=["blueprint"])


class PlanActRequest(BaseModel):
    novel_id: str
    act_number: int = 1
    start_chapter: int = 1
    end_chapter: int = 10
    structure_type: Optional[str] = "THREE_ACT"
    existing_events: Optional[List[Dict]] = []
    novel_premise: str = ""
    genre: str = ""

class PlanChapterRequest(BaseModel):
    novel_id: str
    chapter_number: int = 1
    phase: str = "development"
    total_chapters: int = 50
    character_focus: Optional[Dict[str, Any]] = {}
    foreshadows: Optional[List[Dict]] = []
    accumulated_outline: str = ""

class EvaluateRequest(BaseModel):
    novel_id: str
    chapter_number: int = 1
    chapter_content: str = ""
    plan_content: Optional[Dict[str, Any]] = {}

class FullOutlineRequest(BaseModel):
    novel_id: str
    total_chapters: int = 50
    structure_type: str = "THREE_ACT"
    novel_premise: str = ""
    genre: str = ""


@router.post("/api/v1/engine/blueprint/plan-act")
async def plan_act(req: PlanActRequest):
    """LLM 规划一幕"""
    try:
        result = await blueprint_service.plan_act(
            novel_id=req.novel_id,
            act_number=req.act_number,
            start_chapter=req.start_chapter,
            end_chapter=req.end_chapter,
            structure_type=req.structure_type,
            existing_events=req.existing_events,
            novel_premise=req.novel_premise,
            genre=req.genre,
        )
        return {"code": 200, "data": result.to_dict()}
    except Exception as e:
        raise HTTPException(500, f"幕级规划失败: {e}")

@router.post("/api/v1/engine/blueprint/plan-chapter")
async def plan_chapter(req: PlanChapterRequest):
    """LLM 规划单章蓝图"""
    try:
        result = await blueprint_service.plan_chapter(
            novel_id=req.novel_id,
            chapter_number=req.chapter_number,
            phase=req.phase,
            total_chapters=req.total_chapters,
            character_focus=req.character_focus,
            foreshadows=req.foreshadows,
            accumulated_outline=req.accumulated_outline,
        )
        return {"code": 200, "data": result.to_dict()}
    except Exception as e:
        raise HTTPException(500, f"章节规划失败: {e}")

@router.post("/api/v1/engine/blueprint/evaluate")
async def evaluate_plan(req: EvaluateRequest):
    """LLM 评估章节是否符合规划"""
    if not req.chapter_content.strip():
        raise HTTPException(400, "章节内容不能为空")

    try:
        result = await blueprint_service.evaluate_plan(
            novel_id=req.novel_id,
            chapter_number=req.chapter_number,
            chapter_content=req.chapter_content,
            plan_content=req.plan_content,
        )
        return {"code": 200, "data": result.to_dict()}
    except Exception as e:
        raise HTTPException(500, f"规划评估失败: {e}")

@router.post("/api/v1/engine/blueprint/full-outline")
async def generate_full_outline(req: FullOutlineRequest):
    """生成完整多幕大纲"""
    try:
        results = await blueprint_service.generate_full_outline(
            novel_id=req.novel_id,
            total_chapters=req.total_chapters,
            structure_type=req.structure_type,
            novel_premise=req.novel_premise,
            genre=req.genre,
        )
        return {"code": 200, "data": [r.to_dict() for r in results]}
    except Exception as e:
        raise HTTPException(500, f"完整大纲生成失败: {e}")
