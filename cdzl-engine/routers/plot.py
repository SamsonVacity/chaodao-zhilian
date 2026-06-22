"""
Plot Engine Router
POST /api/v1/engine/plot/check-coherence
POST /api/v1/engine/plot/check-foreshadow-closure
POST /api/v1/engine/plot/suggest-plot-points
GET  /api/v1/engine/plot/health
"""
import json
import logging

from fastapi import APIRouter, HTTPException

from models.schemas import (
    CheckCoherenceRequest,
    CheckCoherenceResponse,
    CheckForeshadowClosureRequest,
    CheckForeshadowClosureResponse,
    SuggestPlotPointsRequest,
    SuggestPlotPointsResponse,
    HealthResponse,
)
from services.llm_service import llm_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine/plot", tags=["Plot"])


@router.post("/check-coherence", response_model=CheckCoherenceResponse)
async def check_coherence(request: CheckCoherenceRequest):
    """
    Check plot coherence.

    Analyze whether the chapter's plot is logically coherent,
    follows the outline, and maintains causality chains.
    """
    try:
        system_prompt = (
            "你是一个专业的情节连贯性分析专家。你需要检查章节情节是否逻辑连贯，"
            "是否符合大纲走向，因果关系链是否完整。"
            "检查维度：逻辑自洽、因果链条、情节线推进、与大纲一致性、"
            "转折合理性、节奏把控。"
        )

        context_block = ""
        if request.previous_events:
            context_block = f"【之前关键事件】\n{request.previous_events}\n\n"

        user_prompt = (
            f"请分析以下章节的情节连贯性，输出严格的JSON格式。\n\n"
            f"【情节大纲/预期走向】\n{request.plot_outline}\n\n"
            f"{context_block}"
            f"【章节内容】\n{request.chapter_content[:6000]}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"is_coherent": true, '
            f'"coherence_score": 0.85, '
            f'"gaps": ['
            f'{{"location": "问题位置描述", '
            f'"type": "logic_flaw|causality_break|contradiction|pacing_issue|missing_motivation", '
            f'"severity": "critical|major|minor", '
            f'"description": "问题描述", '
            f'"suggestion": "修改建议"}}, ...'
            f'], '
            f'"plot_threads": [{{"name": "情节线名称", "status": "推进状态", "progress": 0.6}}], '
            f'"causality_chain": "因果链描述", '
            f'"summary": "连贯性分析总结"}}'
        )

        result = await llm_service.generate_raw(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=0.2,
            max_tokens=3072,
            model=request.model,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return CheckCoherenceResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse coherence check JSON")
        return CheckCoherenceResponse(
            is_coherent=False,
            coherence_score=0,
            gaps=[],
            plot_threads=[],
            summary=result["text"],
        )
    except RuntimeError as e:
        logger.error(f"Coherence check failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in coherence check: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/check-foreshadow-closure", response_model=CheckForeshadowClosureResponse)
async def check_foreshadow_closure(request: CheckForeshadowClosureRequest):
    """
    Check foreshadowing closure.

    Review which foreshadowing items have been resolved, which remain open,
    and detect new foreshadowing planted in the chapter.
    """
    try:
        system_prompt = (
            "你是一个专业的伏笔分析专家。你需要检查章节中伏笔的铺设和闭合情况，"
            "追踪已登记伏笔的状态，发现新铺设的伏笔。"
            "分析维度：伏笔闭合质量、闭合时机合理性、新伏笔识别、"
            "过期未闭合伏笔警告、伏笔密度评估。"
        )

        user_prompt = (
            f"请分析以下章节的伏笔闭合情况，输出严格的JSON格式。\n\n"
            f"【伏笔登记表】\n{request.foreshadowing_register}\n\n"
            f"【章节内容】\n{request.chapter_content[:6000]}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"total_planted": 5, '
            f'"total_closed": 2, '
            f'"closure_rate": 0.4, '
            f'"items": ['
            f'{{"id": "伏笔ID", '
            f'"description": "伏笔描述", '
            f'"planted_in": "铺设位置", '
            f'"status": "open|hinted|closed|abandoned", '
            f'"closure_quality": "闭合质量评价", '
            f'"note": "备注"}}, ...'
            f'], '
            f'"new_foreshadowing_detected": ["新发现伏笔1"], '
            f'"overdue_foreshadowing": ["过期未闭合伏笔1"], '
            f'"summary": "伏笔分析总结"}}'
        )

        result = await llm_service.generate_raw(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=0.2,
            max_tokens=3072,
            model=request.model,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return CheckForeshadowClosureResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse foreshadow closure JSON")
        return CheckForeshadowClosureResponse(
            total_planted=0,
            total_closed=0,
            closure_rate=0,
            items=[],
            new_foreshadowing_detected=[],
            overdue_foreshadowing=[],
            summary=result["text"],
        )
    except RuntimeError as e:
        logger.error(f"Foreshadow closure check failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in foreshadow closure check: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/suggest-plot-points", response_model=SuggestPlotPointsResponse)
async def suggest_plot_points(request: SuggestPlotPointsRequest):
    """
    Suggest plot points for upcoming development.

    Generate plot point suggestions based on current chapter content
    and overall plot context, providing directions for the next narrative steps.
    """
    try:
        system_prompt = (
            "你是一个专业的情节策划专家。根据当前章节内容和情节上下文，"
            "你需要为后续情节发展提供建议。"
            "建议类型：关键事件、情节转折、冲突升级、问题解决、"
            "真相揭示、场景转换。考虑因素：叙事节奏、角色动机、"
            "主题一致性、读者期待。"
        )

        direction_block = ""
        if request.target_direction:
            direction_block = f"【期望情节方向】\n{request.target_direction}\n\n"

        user_prompt = (
            f"请为后续情节发展提供建议，输出严格的JSON格式。\n\n"
            f"【情节上下文】\n{request.plot_context}\n\n"
            f"【当前章节内容】\n{request.chapter_content[:6000]}\n\n"
            f"{direction_block}"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"suggestions": ['
            f'{{"title": "建议标题", '
            f'"type": "event|twist|conflict|resolution|revelation|transition", '
            f'"description": "详细描述", '
            f'"expected_impact": "预期影响", '
            f'"characters_involved": ["角色1", "角色2"], '
            f'"priority": "high|medium|low", '
            f'"rationale": "推荐理由"}}, ...'
            f'], '
            f'"narrative_momentum": "叙事动力分析", '
            f'"potential_conflicts": ["潜在冲突1"], '
            f'"summary": "情节建议总结"}}'
        )

        result = await llm_service.generate_raw(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=0.5,
            max_tokens=3072,
            model=request.model,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return SuggestPlotPointsResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse plot points JSON")
        return SuggestPlotPointsResponse(
            suggestions=[],
            summary=result["text"],
        )
    except RuntimeError as e:
        logger.error(f"Plot points suggestion failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in plot points suggestion: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.get("/health", response_model=HealthResponse)
async def health():
    """Plot engine health check."""
    return HealthResponse()
