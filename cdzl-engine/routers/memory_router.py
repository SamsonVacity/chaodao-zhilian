"""
Memory Router (Narrative Intelligence Layer)
POST /api/v1/engine/memory/build-projection
POST /api/v1/engine/memory/compile-context
GET  /api/v1/engine/memory/health
"""
import json
import logging

from fastapi import APIRouter, HTTPException

from models.schemas import (
    BuildProjectionRequest,
    BuildProjectionResponse,
    CompileContextRequest,
    CompileContextResponse,
    HealthResponse,
)
from services.llm_service import llm_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine/memory", tags=["Memory-NI"])


@router.post("/build-projection", response_model=BuildProjectionResponse)
async def build_projection(request: BuildProjectionRequest):
    """
    Build a character projection from memory atoms.
    Uses LLM to synthesize atoms into a coherent character state at a given chapter.
    """
    try:
        system_prompt = (
            "你是一个角色心理建模专家。你需要根据记忆原子（事件、情感、决策、创伤的记录），"
            "构建角色在特定章节时刻的完整心理投射。\n"
            "投射维度包括：公开面孔(public_face)、核心信念(core_belief)、禁忌(taboos)、"
            "创伤(traumas)、驱动力(drives)、声纹(voice_fingerprint)、活跃伤口(active_wounds)、"
            "叙事债务(narrative_debts)。\n"
            "输出严格的JSON格式。"
        )

        # Parse atoms for context
        try:
            atoms = json.loads(request.atoms_json) if isinstance(request.atoms_json, str) else request.atoms_json
        except json.JSONDecodeError:
            atoms = []

        atoms_summary = json.dumps(atoms[:20], ensure_ascii=False, indent=2) if atoms else "无记忆原子"

        user_prompt = (
            f"请根据以下记忆原子构建角色投射，输出严格的JSON格式。\n\n"
            f"小说ID: {request.novel_id}\n"
            f"角色ID: {request.character_id}\n"
            f"章节编号: {request.chapter_number}\n\n"
            f"【记忆原子】\n{atoms_summary}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"character_id": "{request.character_id}", '
            f'"chapter_number": {request.chapter_number}, '
            f'"public_face": "角色对外展现的形象描述", '
            f'"core_belief": "角色的核心信念", '
            f'"taboos": ["禁忌1", "禁忌2"], '
            f'"traumas": ["创伤1", "创伤2"], '
            f'"drives": ["驱动力1", "驱动力2"], '
            f'"voice_fingerprint": "角色的语言风格指纹描述", '
            f'"active_wounds": ["当前活跃的心理伤口"], '
            f'"narrative_debts": ["角色背负的叙事债务"]}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.4,
            "maxTokens": 2048,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="memory.build_projection",
            input_params=input_params,
            model=request.model,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return BuildProjectionResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse projection JSON")
        return BuildProjectionResponse(
            character_id=request.character_id,
            chapter_number=request.chapter_number,
            public_face="解析失败",
            core_belief="",
        )
    except RuntimeError as e:
        logger.error(f"Build projection failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in build_projection: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/compile-context", response_model=CompileContextResponse)
async def compile_context(request: CompileContextRequest):
    """
    Compile T0/T1/T2/T3 context for a chapter.
    T0: Immutable facts (locked, never changes)
    T1: Current state (dynamic, changes with each chapter)
    T2: Predicted near-future (LLM-generated, what might happen soon)
    T3: Long-term projections (LLM-generated, distant future possibilities)
    """
    try:
        # Parse T0 and T1 data
        try:
            t0_data = json.loads(request.t0_data) if isinstance(request.t0_data, str) else request.t0_data
        except json.JSONDecodeError:
            t0_data = {}

        try:
            t1_data = json.loads(request.t1_data) if isinstance(request.t1_data, str) else request.t1_data
        except json.JSONDecodeError:
            t1_data = {}

        # T2/T3 require LLM
        system_prompt = (
            "你是一个小说上下文编译器。你需要根据T0（不可变事实）和T1（当前状态）数据，"
            "生成T2（近期预测）和T3（远期投射）上下文。\n"
            "T2: 根据当前状态预测接下来2-3章可能发生的事件、角色状态变化、故事线推进。\n"
            "T3: 根据整体走向预测长远的可能性、主题发展、结局方向。\n"
            "输出严格的JSON格式。"
        )

        t0_summary = json.dumps(t0_data, ensure_ascii=False, indent=2)[:2000]
        t1_summary = json.dumps(t1_data, ensure_ascii=False, indent=2)[:2000]
        characters_str = ", ".join(request.character_ids) if request.character_ids else "未指定"

        user_prompt = (
            f"请编译T2和T3上下文，输出严格的JSON格式。\n\n"
            f"小说ID: {request.novel_id}\n"
            f"章节编号: {request.chapter_number}\n"
            f"涉及角色: {characters_str}\n\n"
            f"【T0 不可变事实】\n{t0_summary}\n\n"
            f"【T1 当前状态】\n{t1_summary}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"novel_id": "{request.novel_id}", '
            f'"chapter_number": {request.chapter_number}, '
            f'"t0_lock": {json.dumps(t0_data, ensure_ascii=False)}, '
            f'"t1_context": {json.dumps(t1_data, ensure_ascii=False)}, '
            f'"t2_context": {{"predicted_events": ["近期事件1"], "character_states": {{"角色ID": "预测状态"}}, "storyline_progress": {{"故事线ID": "预测进展"}}}}, '
            f'"t3_context": {{"long_term_trajectory": "长期走向描述", "theme_evolution": "主题演化预测", "ending_scenarios": ["结局可能性1"], "key_milestones": ["关键里程碑1"]}}}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.5,
            "maxTokens": 3072,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="memory.compile_context",
            input_params=input_params,
            model=request.model,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return CompileContextResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse compile context JSON")
        return CompileContextResponse(
            novel_id=request.novel_id,
            chapter_number=request.chapter_number,
            t0_lock=t0_data if 't0_data' in dir() else {},
            t1_context=t1_data if 't1_data' in dir() else {},
            t2_context={"note": "LLM解析失败"},
            t3_context={"note": "LLM解析失败"},
        )
    except RuntimeError as e:
        logger.error(f"Compile context failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in compile_context: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.get("/health", response_model=HealthResponse)
async def health():
    """Memory-NI service health check."""
    return HealthResponse()
