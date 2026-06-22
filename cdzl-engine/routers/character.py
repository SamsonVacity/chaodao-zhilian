"""
Character Engine Router
POST /api/v1/engine/character/review-arc
POST /api/v1/engine/character/check-consistency
POST /api/v1/engine/character/update-state
GET  /api/v1/engine/character/health
"""
import json
import logging

from fastapi import APIRouter, HTTPException

from models.schemas import (
    ReviewArcRequest,
    ReviewArcResponse,
    CheckConsistencyRequest,
    CheckConsistencyResponse,
    UpdateStateRequest,
    UpdateStateResponse,
    HealthResponse,
)
from services.llm_service import llm_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine/character", tags=["Character"])


@router.post("/review-arc", response_model=ReviewArcResponse)
async def review_arc(request: ReviewArcRequest):
    """
    Review character arc development.

    Analyze whether the character's development arc is reasonable and well-paced
    based on chapter content and character information.
    """
    try:
        system_prompt = (
            "你是一个专业的角色弧光审查专家。你需要分析角色的发展弧光是否合理，"
            "检查角色成长轨迹、行为动机、情感变化是否符合叙事规律。"
            "评估维度：弧光阶段定位、推进速度、转折点合理性、行为与动机一致性、"
            "角色深度与复杂度。"
        )

        user_prompt = (
            f"请分析以下角色的弧光发展情况，输出严格的JSON格式。\n\n"
            f"【角色信息】\n{request.character_info}\n\n"
            f"【章节内容】\n{request.chapter_content[:6000]}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"arc_stage": "当前弧光阶段名称", '
            f'"arc_health": "healthy|moderate|broken", '
            f'"arc_progression": 0.6, '
            f'"issues": ['
            f'{{"type": "inconsistency|regression|stagnation|acceleration", '
            f'"severity": "critical|major|minor", '
            f'"description": "问题描述", '
            f'"expected_behavior": "期望行为", '
            f'"actual_behavior": "实际行为", '
            f'"suggestion": "修改建议"}}, ...'
            f'], '
            f'"strengths": ["弧光优点1", "优点2"], '
            f'"recommendations": ["改进建议1", "建议2"], '
            f'"summary": "弧光审查总结"}}'
        )

        result = await llm_service.generate_raw(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=0.3,
            max_tokens=3072,
            model=request.model,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return ReviewArcResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse review arc JSON")
        return ReviewArcResponse(
            arc_stage="unknown",
            arc_health="moderate",
            arc_progression=0,
            issues=[],
            strengths=[],
            recommendations=[],
            summary=result["text"],
        )
    except RuntimeError as e:
        logger.error(f"Arc review failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in arc review: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/check-consistency", response_model=CheckConsistencyResponse)
async def check_consistency(request: CheckConsistencyRequest):
    """
    Check character consistency.

    Verify whether character behavior, dialogue, and traits remain consistent
    with their established profile throughout the chapter.
    """
    try:
        system_prompt = (
            "你是一个专业的角色一致性检查专家。你需要检查角色在章节中的行为、"
            "对话、动机是否与角色档案一致。"
            "检查维度：性格一致性、语言风格、行为模式、知识水平、能力范围、"
            "外貌特征、人际关系表现。"
        )

        context_block = ""
        if request.previous_appearances:
            context_block = f"【之前出场记录】\n{request.previous_appearances}\n\n"

        user_prompt = (
            f"请检查以下角色在当前章节中的表现是否一致，输出严格的JSON格式。\n\n"
            f"【角色档案】\n{request.character_profile}\n\n"
            f"{context_block}"
            f"【章节内容】\n{request.chapter_content[:6000]}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"is_consistent": true, '
            f'"consistency_score": 0.85, '
            f'"issues": ['
            f'{{"category": "behavior|dialogue|motivation|knowledge|ability|appearance", '
            f'"severity": "critical|major|minor", '
            f'"description": "不一致描述", '
            f'"expected": "期望表现", '
            f'"actual": "实际表现", '
            f'"suggestion": "修改建议"}}, ...'
            f'], '
            f'"consistent_aspects": ["一致方面1", "方面2"], '
            f'"summary": "一致性检查总结"}}'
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
        return CheckConsistencyResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse consistency check JSON")
        return CheckConsistencyResponse(
            is_consistent=False,
            consistency_score=0,
            issues=[],
            consistent_aspects=[],
            summary=result["text"],
        )
    except RuntimeError as e:
        logger.error(f"Consistency check failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in consistency check: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/update-state", response_model=UpdateStateResponse)
async def update_state(request: UpdateStateRequest):
    """
    Suggest character state updates based on chapter content.

    Analyze what changes should be made to the character's state
    (emotional, relational, trait-based) after the events of this chapter.
    """
    try:
        system_prompt = (
            "你是一个专业的角色状态追踪专家。根据章节内容，你需要分析角色在"
            "本章结束后应该发生哪些状态变化。"
            "分析维度：情感变化、关系变化、性格特征演变、知识/技能增长、"
            "目标/动机调整、身心状态变化。"
        )

        user_prompt = (
            f"请分析角色在经历本章后应该发生的状态变化，输出严格的JSON格式。\n\n"
            f"【角色名称】{request.character_name}\n"
            f"【当前状态】\n{request.character_current_state}\n\n"
            f"【章节内容】\n{request.chapter_content[:6000]}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"character_name": "{request.character_name}", '
            f'"suggested_state": {{"emotional": "新的情感状态", "physical": "身体状况", "mental": "心理状态", "social": "社交状态"}}, '
            f'"changes": ['
            f'{{"attribute": "属性名称", '
            f'"previous_value": "之前值", '
            f'"suggested_value": "建议值", '
            f'"reason": "变化原因", '
            f'"confidence": 0.8}}, ...'
            f'], '
            f'"emotional_shift": "情感转变描述", '
            f'"relationship_updates": [{{"character": "角色名", "change": "关系变化描述"}}], '
            f'"new_traits": ["新增特征"], '
            f'"lost_traits": ["消失特征"], '
            f'"summary": "状态更新总结"}}'
        )

        result = await llm_service.generate_raw(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=0.3,
            max_tokens=3072,
            model=request.model,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return UpdateStateResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse update state JSON")
        return UpdateStateResponse(
            character_name=request.character_name,
            suggested_state={},
            changes=[],
            summary=result["text"],
        )
    except RuntimeError as e:
        logger.error(f"State update failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in state update: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.get("/health", response_model=HealthResponse)
async def health():
    """Character engine health check."""
    return HealthResponse()
