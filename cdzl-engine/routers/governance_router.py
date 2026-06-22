"""
Governance Router (Narrative Intelligence Layer)
POST /api/v1/engine/governance/evaluate
POST /api/v1/engine/governance/budget
GET  /api/v1/engine/governance/health
"""
import json
import logging

from fastapi import APIRouter, HTTPException

from models.schemas import (
    EvaluateGovernanceRequest,
    EvaluateGovernanceResponse,
    GovernanceIssue,
    CalculateBudgetRequest,
    CalculateBudgetResponse,
    ChapterBudget,
    HealthResponse,
)
from services.llm_service import llm_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine/governance", tags=["Governance-NI"])


@router.post("/evaluate", response_model=EvaluateGovernanceResponse)
async def evaluate_governance(request: EvaluateGovernanceRequest):
    """
    Evaluate chapter against narrative governance rules.
    Checks for: promise drift, premature resolution, storyline inflation, theme deviation.
    """
    try:
        system_prompt = (
            "你是一个小说治理评估专家。你需要根据书籍承诺、核心问题和主题锚点，"
            "评估当前章节是否存在以下治理问题：\n"
            "1. promise_drift - 承诺漂移（章节内容偏离了书籍的承诺和预期）\n"
            "2. premature_resolution - 过早解决（核心问题被过早解答）\n"
            "3. storyline_inflation - 故事线膨胀（引入了过多的新故事线）\n"
            "4. theme_deviation - 主题偏离（内容与主题锚点不一致）\n"
            "输出严格的JSON格式。"
        )

        user_prompt = (
            f"请评估以下章节的治理状态，输出严格的JSON格式。\n\n"
            f"小说ID: {request.novel_id}\n"
            f"章节编号: {request.chapter_number}\n"
            f"书籍承诺: {request.book_promise or '未指定'}\n"
            f"核心问题: {request.core_question or '未指定'}\n"
            f"主题锚点: {', '.join(request.theme_anchors) if request.theme_anchors else '未指定'}\n\n"
            f"【章节内容】\n{request.chapter_content[:5000]}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"issues": ['
            f'{{"type": "promise_drift|premature_resolution|storyline_inflation|theme_deviation", '
            f'"severity": "critical|warning|info", '
            f'"description": "问题描述", '
            f'"suggestion": "改进建议"}}'
            f'], '
            f'"promise_drift_score": 0.0, '
            f'"premature_resolution_detected": false, '
            f'"storyline_inflation": false, '
            f'"overall_health": "healthy|warning|critical"}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.2,
            "maxTokens": 2048,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="governance.evaluate",
            input_params=input_params,
            model=request.model,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return EvaluateGovernanceResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse governance evaluation JSON")
        return EvaluateGovernanceResponse(
            issues=[],
            promise_drift_score=0,
            premature_resolution_detected=False,
            storyline_inflation=False,
            overall_health="healthy",
        )
    except RuntimeError as e:
        logger.error(f"Governance evaluation failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in governance evaluation: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/budget", response_model=CalculateBudgetResponse)
async def calculate_budget(request: CalculateBudgetRequest):
    """
    Calculate chapter budget by phase.
    Determines the narrative phase and returns budget constraints for the chapter.
    """
    try:
        # Determine phase based on chapter position if "auto"
        phase = request.phase
        if phase == "auto":
            phase = _determine_phase(request.chapter_number, request.total_chapters)

        # Calculate budget using phase rules
        budget = _calculate_phase_budget(phase, request.chapter_number, request.total_chapters)

        # Optionally refine with LLM
        if request.model:
            budget = await _llm_refine_budget(budget, request, phase)

        return CalculateBudgetResponse(
            chapter_number=request.chapter_number,
            budget=ChapterBudget(**budget),
        )

    except Exception as e:
        logger.error(f"Budget calculation failed: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.get("/health", response_model=HealthResponse)
async def health():
    """Governance-NI service health check."""
    return HealthResponse()


# ==================== Phase Helpers ====================

def _determine_phase(chapter_number: int, total_chapters: int) -> str:
    """Determine narrative phase based on chapter position."""
    ratio = chapter_number / max(total_chapters, 1)

    if ratio <= 0.25:
        return "opening"
    elif ratio <= 0.60:
        return "development"
    elif ratio <= 0.85:
        return "convergence"
    else:
        return "finale"


def _calculate_phase_budget(phase: str, chapter_number: int, total_chapters: int) -> dict:
    """Calculate budget constraints based on narrative phase."""
    phase_configs = {
        "opening": {
            "max_new_storylines": 3,
            "debt_closures_allowed": 0,
            "allowed_reveal_level": 1,
            "phase_description": "开局阶段 - 引入核心角色和世界观，建立主要故事线",
            "max_word_count": 4000,
            "recommended_scenes": 4,
            "max_characters": 8,
        },
        "development": {
            "max_new_storylines": 2,
            "debt_closures_allowed": 1,
            "allowed_reveal_level": 2,
            "phase_description": "发展阶段 - 推进故事线，深化角色关系",
            "max_word_count": 5000,
            "recommended_scenes": 3,
            "max_characters": 7,
        },
        "convergence": {
            "max_new_storylines": 1,
            "debt_closures_allowed": 2,
            "allowed_reveal_level": 3,
            "phase_description": "收束阶段 - 故事线开始汇聚，逐步解答谜题",
            "max_word_count": 5500,
            "recommended_scenes": 3,
            "max_characters": 6,
        },
        "finale": {
            "max_new_storylines": 0,
            "debt_closures_allowed": 3,
            "allowed_reveal_level": 4,
            "phase_description": "终局阶段 - 所有故事线收束，解答核心问题",
            "max_word_count": 6000,
            "recommended_scenes": 2,
            "max_characters": 5,
        },
    }

    config = phase_configs.get(phase, phase_configs["development"])
    return {
        "phase": phase,
        **config,
    }


async def _llm_refine_budget(budget: dict, request: CalculateBudgetRequest, phase: str) -> dict:
    """Optionally refine budget using LLM for context-aware adjustments."""
    try:
        system_prompt = (
            "你是一个小说预算规划专家。根据章节位置和叙事阶段，对预算进行微调。"
            "只需要在合理范围内调整数值，保持JSON格式。"
        )
        user_prompt = (
            f"当前预算: {json.dumps(budget, ensure_ascii=False)}\n"
            f"章节编号: {request.chapter_number}/{request.total_chapters}\n"
            f"阶段: {phase}\n"
            f"请返回调整后的预算JSON（只做微小调整，保持结构不变）。"
        )

        result = await llm_service.generate_raw(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=0.3,
            max_tokens=500,
            model=request.model,
            response_format={"type": "json_object"},
        )

        refined = json.loads(result["text"])
        # Merge, keeping original keys as defaults
        for key in budget:
            if key not in refined:
                refined[key] = budget[key]
        return refined

    except Exception:
        logger.warning("LLM budget refinement failed, using calculated budget")
        return budget
