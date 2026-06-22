"""
Governance Router
POST /api/v1/engine/governance/check-continuity
POST /api/v1/engine/governance/check-budget
POST /api/v1/engine/governance/check-quality
GET  /api/v1/engine/governance/health
"""
import json
import logging

from fastapi import APIRouter, HTTPException

from models.schemas import (
    ContinuityCheckRequest,
    ContinuityCheckResponse,
    BudgetCheckRequest,
    BudgetCheckResponse,
    QualityCheckRequest,
    QualityCheckResponse,
    HealthResponse,
)
from services.llm_service import llm_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine/governance", tags=["Governance"])


@router.post("/check-continuity", response_model=ContinuityCheckResponse)
async def check_continuity(request: ContinuityCheckRequest):
    """
    Check continuity between chapters.
    Compare current chapter summary with previous chapter summary, detect inconsistencies.
    """
    try:
        system_prompt = (
            "你是一个专业的小说连续性审查专家。你需要对比前后章节，"
            "检测情节、人物、设定等方面的不一致之处。"
            "检查维度：人物状态一致性、时间线连贯性、地点转换合理性、"
            "情节逻辑连贯性、对话引用准确性、道具/物品状态一致性。"
        )

        user_prompt = (
            f"请对比以下两个章节，检测连续性问题和矛盾之处，输出严格的JSON格式。\n\n"
            f"【前一章摘要】\n{request.previous_summary}\n\n"
            f"【当前章摘要】\n{request.current_summary}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"is_consistent": true, '
            f'"consistency_score": 0.9, '
            f'"issues": ['
            f'{{"type": "character|timeline|location|plot|dialogue|prop", '
            f'"severity": "critical|major|minor", '
            f'"description": "问题描述", '
            f'"previous_state": "前一章状态", '
            f'"current_state": "当前章状态", '
            f'"suggestion": "修改建议"}}, ...'
            f'], '
            f'"timeline_check": {{"previous_time": "推断的前章时间点", "current_time": "推断的当前时间点", "gap": "时间间隔描述", "is_plausible": true}}, '
            f'"character_check": {{"characters_consistent": ["角色1"], "characters_changed": [{{"name": "角色2", "change": "变化描述"}}]}}, '
            f'"summary": "连续性检查总结"}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.2,
            "maxTokens": 3072,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="governance.check_continuity",
            input_params=input_params,
            model=request.model,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return ContinuityCheckResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse continuity check JSON")
        return ContinuityCheckResponse(
            is_consistent=False,
            consistency_score=0,
            issues=[{"type": "plot", "severity": "minor", "description": result["text"], "previous_state": "", "current_state": "", "suggestion": ""}],
            summary=result["text"],
        )
    except RuntimeError as e:
        logger.error(f"Continuity check failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in continuity check: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/check-budget", response_model=BudgetCheckResponse)
async def check_budget(request: BudgetCheckRequest):
    """
    Check chapter against budget constraints.
    Budget includes word count targets, scene count limits, character appearance limits, etc.
    """
    try:
        system_prompt = (
            "你是一个专业的小说预算/约束检查专家。你需要检查章节是否满足预设的预算约束。"
            "约束类型：字数预算、场景数量、角色出场次数、情节线推进程度、情感节奏分布。"
        )

        # Build budget summary for the prompt
        budget_summary = json.dumps(request.budget, ensure_ascii=False, indent=2)

        user_prompt = (
            f"请检查以下章节是否符合预算约束，输出严格的JSON格式。\n\n"
            f"【预算约束】\n{budget_summary}\n\n"
            f"【章节摘要】\n{request.chapter_summary}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"within_budget": true, '
            f'"checks": ['
            f'{{"constraint": "约束名称", "target": "目标值", "actual": "实际值", '
            f'"within_limit": true, "deviation": "偏差描述"}}, ...'
            f'], '
            f'"total_word_count": 3000, '
            f'"scene_count": 3, '
            f'"budget_usage_percent": 85.5, '
            f'"warnings": ["警告1"], '
            f'"summary": "预算检查总结"}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.2,
            "maxTokens": 2048,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="governance.check_budget",
            input_params=input_params,
            model=request.model,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return BudgetCheckResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse budget check JSON")
        return BudgetCheckResponse(
            within_budget=True,
            checks=[],
            total_word_count=0,
            budget_usage_percent=0,
            summary=result["text"],
        )
    except RuntimeError as e:
        logger.error(f"Budget check failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in budget check: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/check-quality", response_model=QualityCheckResponse)
async def check_quality(request: QualityCheckRequest):
    """
    Quality assessment of chapter.
    Evaluates prose quality, plot coherence, character depth, pacing, etc.
    """
    try:
        system_prompt = (
            "你是一个专业的小说质量评审专家。你需要对章节进行全面质量评估。"
            "评估维度：文笔质量、情节推进、人物塑造、对话质量、节奏控制、"
            "描写生动性、情感感染力、创新性、逻辑自洽、读者吸引力。"
            "每个维度评分0-100，给出具体评价和改进建议。"
        )

        user_prompt = (
            f"请对以下章节进行质量评估，输出严格的JSON格式。\n\n"
            f"【章节文本】\n{request.chapter_text[:6000]}\n\n"
            f"【章节摘要】\n{request.chapter_summary}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"overall_score": 78.5, '
            f'"grade": "A|B|C|D|F", '
            f'"dimensions": ['
            f'{{"name": "文笔质量", "score": 80, "comment": "评价", "suggestions": ["建议1"]}}, '
            f'{{"name": "情节推进", "score": 75, "comment": "评价", "suggestions": ["建议1"]}}, '
            f'{{"name": "人物塑造", "score": 82, "comment": "评价", "suggestions": ["建议1"]}}, '
            f'{{"name": "对话质量", "score": 70, "comment": "评价", "suggestions": ["建议1"]}}, '
            f'{{"name": "节奏控制", "score": 78, "comment": "评价", "suggestions": ["建议1"]}}, '
            f'{{"name": "描写生动性", "score": 85, "comment": "评价", "suggestions": ["建议1"]}}, '
            f'{{"name": "情感感染力", "score": 76, "comment": "评价", "suggestions": ["建议1"]}}, '
            f'{{"name": "创新性", "score": 72, "comment": "评价", "suggestions": ["建议1"]}}, '
            f'{{"name": "逻辑自洽", "score": 88, "comment": "评价", "suggestions": ["建议1"]}}, '
            f'{{"name": "读者吸引力", "score": 79, "comment": "评价", "suggestions": ["建议1"]}}'
            f'], '
            f'"strengths": ["优点1", "优点2"], '
            f'"weaknesses": ["不足1", "不足2"], '
            f'"priority_improvements": ["优先改进1", "优先改进2"], '
            f'"summary": "质量评估总结"}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.3,
            "maxTokens": 3072,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="governance.check_quality",
            input_params=input_params,
            model=request.model,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return QualityCheckResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse quality check JSON")
        return QualityCheckResponse(
            overall_score=0,
            grade="N/A",
            dimensions=[],
            strengths=[],
            weaknesses=[],
            summary=result["text"],
        )
    except RuntimeError as e:
        logger.error(f"Quality check failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in quality check: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.get("/health", response_model=HealthResponse)
async def health():
    """Governance service health check."""
    return HealthResponse()
