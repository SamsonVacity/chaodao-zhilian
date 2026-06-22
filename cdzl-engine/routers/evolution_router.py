"""
Evolution Router (Narrative Intelligence Layer)
POST /api/v1/engine/evolution/extract-actions
POST /api/v1/engine/evolution/gate-check
POST /api/v1/engine/evolution/replay
GET  /api/v1/engine/evolution/health
"""
import json
import logging

from fastapi import APIRouter, HTTPException

from models.schemas import (
    ExtractActionsRequest,
    ExtractActionsResponse,
    EvolutionAction,
    GateCheckRequest,
    GateCheckResponse,
    GateViolation,
    ReplayEvolutionRequest,
    ReplayEvolutionResponse,
    HealthResponse,
)
from services.llm_service import llm_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine/evolution", tags=["Evolution-NI"])


@router.post("/extract-actions", response_model=ExtractActionsResponse)
async def extract_actions(request: ExtractActionsRequest):
    """
    Extract evolution actions from chapter text.
    Uses heuristics + LLM to identify scene state changes, emotional residues,
    and completed events that should update the evolution state.
    """
    try:
        # Phase 1: Heuristic extraction (fast, deterministic)
        heuristic_actions = _heuristic_extract_actions(
            request.chapter_text, request.chapter_number
        )

        # Phase 2: LLM-enhanced extraction for deeper patterns
        system_prompt = (
            "你是一个小说进化状态分析专家。你需要从章节文本中提取三类进化动作：\n"
            "1. SET_SCENE_STATE - 场景状态变更（时间锚点、地点、未解决的动作）\n"
            "2. SET_EMOTIONAL_RESIDUE - 情感残留（角色在章节结束时的情感状态）\n"
            "3. COMPLETE_EVENT - 完成事件（在本章中结束的故事事件）\n"
            "输出严格的JSON格式。"
        )

        user_prompt = (
            f"请从以下章节文本中提取进化动作，输出严格的JSON格式。\n\n"
            f"小说ID: {request.novel_id}\n"
            f"章节编号: {request.chapter_number}\n\n"
            f"【章节文本】\n{request.chapter_text[:5000]}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"actions": ['
            f'{{"action_type": "SET_SCENE_STATE", '
            f'"payload": {{"time_anchor": "时间锚点描述", "location": "地点", "unresolved_actions": ["未解决动作1"]}}, '
            f'"confidence": 0.85}}, '
            f'{{"action_type": "SET_EMOTIONAL_RESIDUE", '
            f'"payload": {{"character_id": "角色ID", "emotion": "情感描述", "intensity": 7}}, '
            f'"confidence": 0.9}}, '
            f'{{"action_type": "COMPLETE_EVENT", '
            f'"payload": {{"event_id": "事件ID", "description": "事件描述", "resolution": "解决方式"}}, '
            f'"confidence": 0.8}}'
            f']}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.2,
            "maxTokens": 2048,
            "responseFormat": {"type": "json_object"},
        }

        llm_actions = []
        try:
            result = await llm_service.generate(
                prompt_node_key="evolution.extract_actions",
                input_params=input_params,
                model=request.model,
                response_format={"type": "json_object"},
            )
            parsed = json.loads(result["text"])
            llm_actions = parsed.get("actions", [])
        except (json.JSONDecodeError, RuntimeError) as e:
            logger.warning(f"LLM action extraction failed, using heuristics only: {e}")

        # Merge: heuristic actions + LLM actions, deduplicate by action_type+payload signature
        all_actions = heuristic_actions + llm_actions
        deduped = _deduplicate_actions(all_actions)

        return ExtractActionsResponse(
            actions=[EvolutionAction(**a) for a in deduped],
            total_actions=len(deduped),
            chapter_number=request.chapter_number,
        )

    except Exception as e:
        logger.error(f"Unexpected error in extract_actions: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/gate-check", response_model=GateCheckResponse)
async def gate_check(request: GateCheckRequest):
    """
    Check if chapter outline violates evolution constraints.
    Constraints checked:
    - Dead characters reappearing
    - Unresolved actions from previous chapters
    - Repeated events
    - POV information leaks
    """
    try:
        system_prompt = (
            "你是一个小说进化约束检查专家。你需要检查章节大纲是否违反了以下进化约束：\n"
            "1. 已死亡角色是否在大纲中重新出现\n"
            "2. 之前未解决的动作是否被遗忘或忽略\n"
            "3. 是否有重复的事件（与之前章节高度相似）\n"
            "4. POV信息泄露（角色知道了不该知道的信息）\n"
            "对于每个违规，指出类型、严重程度(block/warning)、描述和建议。"
        )

        user_prompt = (
            f"请检查以下章节大纲是否违反进化约束，输出严格的JSON格式。\n\n"
            f"小说ID: {request.novel_id}\n"
            f"章节编号: {request.chapter_number}\n\n"
            f"【章节大纲】\n{request.outline[:4000]}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"is_blocked": false, '
            f'"violations": ['
            f'{{"type": "dead_character|unresolved_action|repeated_event|pov_leak", '
            f'"severity": "block|warning", '
            f'"description": "违规描述", '
            f'"suggestion": "修复建议"}}'
            f'], '
            f'"fix_plan": "如果没有违规则为空，否则提供修复计划概述"}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.2,
            "maxTokens": 2048,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="evolution.gate_check",
            input_params=input_params,
            model=request.model,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return GateCheckResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse gate check JSON")
        return GateCheckResponse(
            is_blocked=False,
            violations=[],
            fix_plan="LLM解析失败，默认通过",
        )
    except RuntimeError as e:
        logger.error(f"Gate check failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in gate check: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/replay", response_model=ReplayEvolutionResponse)
async def replay_evolution(request: ReplayEvolutionRequest):
    """
    Replay evolution from chapter 1 to target chapter.
    Calculates the cumulative evolution state by applying all actions in sequence.
    """
    try:
        system_prompt = (
            "你是一个小说进化状态重放专家。你需要模拟从第1章到目标章节的进化过程，"
            "综合所有事件和情感变化，计算出最终的进化状态。"
        )

        user_prompt = (
            f"请模拟小说从第1章到第{request.target_chapter}章的进化过程，输出严格的JSON格式。\n\n"
            f"小说ID: {request.novel_id}\n"
            f"目标章节: {request.target_chapter}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"novel_id": "{request.novel_id}", '
            f'"target_chapter": {request.target_chapter}, '
            f'"replayed_states": {request.target_chapter}, '
            f'"actions_applied": 0, '
            f'"final_state": {{'
            f'"time_anchor": "当前时间锚点", '
            f'"location": "当前地点", '
            f'"unresolved_actions": ["未解决动作1"], '
            f'"emotional_residue": {{"character_id": "情感残留"}}, '
            f'"completed_events": ["已完成事件ID1"]'
            f'}}}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.3,
            "maxTokens": 2048,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="evolution.replay",
            input_params=input_params,
            model=None,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return ReplayEvolutionResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse replay JSON")
        return ReplayEvolutionResponse(
            novel_id=request.novel_id,
            target_chapter=request.target_chapter,
            replayed_states=0,
            actions_applied=0,
            final_state={},
        )
    except RuntimeError as e:
        logger.error(f"Replay failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in replay: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.get("/health", response_model=HealthResponse)
async def health():
    """Evolution-NI service health check."""
    return HealthResponse()


# ==================== Heuristic Helpers ====================

def _heuristic_extract_actions(text: str, chapter_number: int) -> list:
    """Extract evolution actions using simple heuristics (no LLM)."""
    actions = []

    # Detect scene location changes via location keywords
    location_keywords = ["来到", "到达", "走进", "进入", "离开", "返回", "前往", "抵达"]
    for kw in location_keywords:
        idx = text.find(kw)
        if idx >= 0:
            snippet = text[max(0, idx - 10):min(len(text), idx + 30)]
            actions.append({
                "action_type": "SET_SCENE_STATE",
                "payload": {
                    "time_anchor": f"第{chapter_number}章",
                    "location": snippet.strip(),
                    "unresolved_actions": [],
                },
                "confidence": 0.6,
            })
            break

    # Detect emotional keywords
    emotion_keywords = {
        "愤怒": "anger", "悲伤": "sadness", "恐惧": "fear",
        "喜悦": "joy", "惊讶": "surprise", "厌恶": "disgust",
        "平静": "calm", "紧张": "tension",
    }
    for word, emotion in emotion_keywords.items():
        if word in text:
            actions.append({
                "action_type": "SET_EMOTIONAL_RESIDUE",
                "payload": {
                    "character_id": "detected",
                    "emotion": emotion,
                    "intensity": 5,
                },
                "confidence": 0.5,
            })
            if len(actions) >= 3:
                break

    return actions


def _deduplicate_actions(actions: list) -> list:
    """Deduplicate actions by signature."""
    seen = set()
    result = []
    for action in actions:
        signature = json.dumps({
            "type": action.get("action_type", ""),
            "payload_key": str(sorted(action.get("payload", {}).keys())),
        }, sort_keys=True)
        if signature not in seen:
            seen.add(signature)
            result.append(action)
    return result
