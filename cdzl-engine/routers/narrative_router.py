"""
Narrative Router (Narrative Intelligence Layer)
POST /api/v1/engine/narrative/extract-facts
POST /api/v1/engine/narrative/build-state-lock
GET  /api/v1/engine/narrative/health
"""
import json
import logging

from fastapi import APIRouter, HTTPException

from models.schemas import (
    ExtractFactsRequest,
    ExtractFactsResponse,
    NarrativeFactItem,
    BuildStateLockRequest,
    BuildStateLockResponse,
    HealthResponse,
)
from services.llm_service import llm_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine/narrative", tags=["Narrative-NI"])


@router.post("/extract-facts", response_model=ExtractFactsResponse)
async def extract_facts(request: ExtractFactsRequest):
    """
    Extract narrative facts from chapter content using LLM.
    Facts are structured triples: (subject, predicate, object) with types:
    - event: things that happened
    - character_state: character conditions, emotions, relationships
    - relationship: connections between characters
    - knowledge: information characters learn
    - location: where things are
    """
    try:
        system_prompt = (
            "你是一个叙事事实提取专家。你需要从章节文本中提取结构化叙事事实。\n"
            "每个事实是一个三元组（主体-谓词-宾语），并标注类型和置信度。\n"
            "事实类型：\n"
            "- event: 发生的事件\n"
            "- character_state: 角色状态（情感、位置、身体状况等）\n"
            "- relationship: 角色间关系变化\n"
            "- knowledge: 角色获得的信息或知识\n"
            "- location: 场景位置信息\n"
            "输出严格的JSON格式。"
        )

        user_prompt = (
            f"请从以下章节文本中提取叙事事实，输出严格的JSON格式。\n\n"
            f"小说ID: {request.novel_id}\n"
            f"章节编号: {request.chapter_number}\n\n"
            f"【章节内容】\n{request.chapter_content[:5000]}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"facts": ['
            f'{{"fact_type": "event|character_state|relationship|knowledge|location", '
            f'"subject": "主体（角色名/实体名）", '
            f'"predicate": "谓词（发生了什么/是什么状态）", '
            f'"object": "宾语（对象/结果/描述）", '
            f'"confidence": 0.85}}'
            f'], '
            f'"total_facts": 0, '
            f'"chapter_number": {request.chapter_number}}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.2,
            "maxTokens": 3072,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="narrative.extract_facts",
            input_params=input_params,
            model=request.model,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return ExtractFactsResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse extract facts JSON")
        return ExtractFactsResponse(
            facts=[],
            total_facts=0,
            chapter_number=request.chapter_number,
        )
    except RuntimeError as e:
        logger.error(f"Fact extraction failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in extract_facts: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/build-state-lock", response_model=BuildStateLockResponse)
async def build_state_lock(request: BuildStateLockRequest):
    """
    Build a narrative state lock from accumulated facts and debts.
    The state lock represents the "canonical" state of the narrative at a given chapter,
    combining all confirmed facts, active debts, and current scene state.
    """
    try:
        # Parse input data
        try:
            facts = json.loads(request.facts_json) if isinstance(request.facts_json, str) else request.facts_json
        except json.JSONDecodeError:
            facts = []

        try:
            debts = json.loads(request.debts_json) if isinstance(request.debts_json, str) else request.debts_json
        except json.JSONDecodeError:
            debts = []

        system_prompt = (
            "你是一个叙事状态锁定专家。你需要根据已累积的叙事事实和债务，"
            "构建当前章节的叙事状态锁。\n"
            "状态锁包含：\n"
            "- locked_facts: 已确认且不可更改的事实\n"
            "- active_debts: 当前活跃的叙事债务\n"
            "- scene_state: 当前场景状态（时间、地点、在场角色等）\n"
            "输出严格的JSON格式。"
        )

        facts_summary = json.dumps(facts, ensure_ascii=False, indent=2)[:3000]
        debts_summary = json.dumps(debts, ensure_ascii=False, indent=2)[:2000]

        user_prompt = (
            f"请构建叙事状态锁，输出严格的JSON格式。\n\n"
            f"小说ID: {request.novel_id}\n"
            f"章节编号: {request.chapter_number}\n\n"
            f"【叙事事实】\n{facts_summary}\n\n"
            f"【叙事债务】\n{debts_summary}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"novel_id": "{request.novel_id}", '
            f'"chapter_number": {request.chapter_number}, '
            f'"locked_facts": [{{"id": "fact_id", "type": "event", "subject": "主体", "predicate": "谓词", "object": "宾语"}}], '
            f'"active_debts": [{{"id": "debt_id", "description": "债务描述", "deadline": 50, "priority": "high|medium|low", "status": "open"}}], '
            f'"scene_state": {{"time_anchor": "时间锚点", "location": "当前地点", "present_characters": ["角色1"], "weather": "天气", "mood": "氛围"}}, '
            f'"summary": "状态锁摘要描述"}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.2,
            "maxTokens": 3072,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="narrative.build_state_lock",
            input_params=input_params,
            model=request.model,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return BuildStateLockResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse state lock JSON")
        return BuildStateLockResponse(
            novel_id=request.novel_id,
            chapter_number=request.chapter_number,
            locked_facts=[],
            active_debts=[],
            scene_state={},
            summary="LLM解析失败",
        )
    except RuntimeError as e:
        logger.error(f"Build state lock failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in build_state_lock: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.get("/health", response_model=HealthResponse)
async def health():
    """Narrative-NI service health check."""
    return HealthResponse()
