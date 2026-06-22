"""
Evolution Router
POST /api/v1/engine/evolution/simulate-branch
POST /api/v1/engine/evolution/analyze-consequences
GET  /api/v1/engine/evolution/health
"""
import json
import logging

from fastapi import APIRouter, HTTPException

from models.schemas import (
    SimulateBranchRequest,
    SimulateBranchResponse,
    AnalyzeConsequencesRequest,
    AnalyzeConsequencesResponse,
    HealthResponse,
)
from services.llm_service import llm_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine/evolution", tags=["Evolution"])


@router.post("/simulate-branch", response_model=SimulateBranchResponse)
async def simulate_branch(request: SimulateBranchRequest):
    """
    Simulate a what-if branch from a divergence point.
    Given the current state and a "what if" scenario, generate an alternative plot branch.
    """
    try:
        system_prompt = (
            "你是一个专业的小说分支推演专家。你需要根据当前情节状态和一个'如果...会怎样'的假设，"
            "推演出一个合理的替代情节分支。"
            "推演应包含：分支触发点、替代事件链、对后续章节的影响、可能的新结局。"
            "保持角色性格一致性，遵循已建立的世界观规则。"
        )

        current_state_summary = (
            f"当前情节：{request.current_state}\n"
            f"当前章节：{request.current_chapter or '未知'}"
        )

        user_prompt = (
            f"请推演以下'如果...会怎样'的情节分支，输出严格的JSON格式。\n\n"
            f"【当前状态】\n{current_state_summary}\n\n"
            f"【假设分支】\n{request.what_if_scenario}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"branch_name": "分支名称", '
            f'"divergence_point": "分叉点描述", '
            f'"divergence_chapter": {request.current_chapter or 1}, '
            f'"alternative_events": ['
            f'{{"sequence": 1, "event": "事件描述", "characters_affected": ["角色1"], '
            f'"immediate_consequence": "即时后果", "emotional_impact": "情感影响"}}, ...'
            f'], '
            f'"affected_characters": ['
            f'{{"name": "角色名", "original_path": "原路线发展", "branch_path": "分支路线发展", "fate_change": "命运变化描述"}}, ...'
            f'], '
            f'"timeline_divergence": "时间线分叉描述", '
            f'"new_ending_possibility": "可能的新结局", '
            f'"ripple_effects": ["连锁反应1", "连锁反应2"], '
            f'"plausibility_score": 0.85, '
            f'"thematic_consistency": "主题一致性分析", '
            f'"recommended": true, '
            f'"recommendation_reason": "推荐或不推荐的原因"}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.7,
            "maxTokens": 3072,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="evolution.simulate_branch",
            input_params=input_params,
            model=request.model,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return SimulateBranchResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse branch simulation JSON")
        return SimulateBranchResponse(
            branch_name="未命名分支",
            divergence_point=request.what_if_scenario[:100],
            alternative_events=[],
            affected_characters=[],
            new_ending_possibility=result["text"],
        )
    except RuntimeError as e:
        logger.error(f"Branch simulation failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in branch simulation: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/analyze-consequences", response_model=AnalyzeConsequencesResponse)
async def analyze_consequences(request: AnalyzeConsequencesRequest):
    """
    Analyze the consequences of a simulated branch.
    Evaluates the impact on plot, characters, world, and overall narrative.
    """
    try:
        system_prompt = (
            "你是一个专业的情节后果分析专家。你需要分析一个假设的情节分支对整个故事的全面影响。"
            "分析维度：情节影响、角色影响、世界观影响、主题影响、读者体验影响。"
            "对比原路线和分支路线，给出量化评分。"
        )

        branch_summary = json.dumps(request.branch_data, ensure_ascii=False, indent=2) if request.branch_data else "无分支数据"

        user_prompt = (
            f"请分析以下情节分支的全面后果，输出严格的JSON格式。\n\n"
            f"【原始路线】\n{request.original_path or '未提供'}\n\n"
            f"【分支路线】\n{branch_summary}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"consequence_analysis": {{'
            f'"plot_impact": {{"score": 0.7, "description": "情节影响描述", "key_changes": ["变化1"]}}, '
            f'"character_impact": {{"score": 0.8, "description": "角色影响描述", "affected_arcs": [{{"character": "角色名", "change": "变化描述"}}]}}, '
            f'"world_impact": {{"score": 0.5, "description": "世界影响描述"}}, '
            f'"theme_impact": {{"score": 0.6, "description": "主题影响描述"}}, '
            f'"reader_experience": {{"score": 0.75, "description": "读者体验影响描述", "surprise_factor": 0.8, "satisfaction_factor": 0.7}}}}, '
            f'"comparison": {{"original_strengths": ["优点1"], "branch_strengths": ["优点1"], "original_weaknesses": ["缺点1"], "branch_weaknesses": ["缺点1"]}}, '
            f'"risk_assessment": {{"overall_risk": "low|medium|high", "risks": [{{"type": "类型", "description": "描述", "mitigation": "缓解措施"}}]}}, '
            f'"net_benefit_score": 0.65, '
            f'"verdict": "recommended|cautious|not_recommended", '
            f'"verdict_reason": "判决理由", '
            f'"cascade_effects": [{{"chapter_range": "章节范围", "effect": "级联效应描述"}}]}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.4,
            "maxTokens": 3072,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="evolution.analyze_consequences",
            input_params=input_params,
            model=request.model,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return AnalyzeConsequencesResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse consequences JSON")
        return AnalyzeConsequencesResponse(
            consequence_analysis={"plot_impact": {"score": 0, "description": result["text"]}},
            net_benefit_score=0,
            verdict="not_recommended",
            verdict_reason="解析失败",
        )
    except RuntimeError as e:
        logger.error(f"Consequence analysis failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in consequence analysis: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.get("/health", response_model=HealthResponse)
async def health():
    """Evolution service health check."""
    return HealthResponse()
