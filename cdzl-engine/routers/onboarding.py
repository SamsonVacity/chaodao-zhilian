"""
Onboarding Router
POST /api/v1/engine/onboarding/generate-concept
POST /api/v1/engine/onboarding/generate-world
POST /api/v1/engine/onboarding/generate-characters
POST /api/v1/engine/onboarding/generate-outline
GET  /api/v1/engine/onboarding/health
"""
import json
import logging

from fastapi import APIRouter, HTTPException

from models.schemas import (
    ConceptGenerationRequest,
    ConceptGenerationResponse,
    WorldGenerationRequest,
    WorldGenerationResponse,
    CharacterGenerationRequest,
    CharacterGenerationResponse,
    OutlineGenerationRequest,
    OutlineGenerationResponse,
    HealthResponse,
)
from services.llm_service import llm_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine/onboarding", tags=["Onboarding"])


@router.post("/generate-concept", response_model=ConceptGenerationResponse)
async def generate_concept(request: ConceptGenerationRequest):
    """Generate a novel concept based on user preferences."""
    try:
        system_prompt = (
            "你是一个专业的小说创意策划专家。你需要根据用户的偏好生成新颖、有趣的小说概念。"
            "概念应包括：核心创意、故事梗概、目标读者、类型标签、独特卖点。"
            "创作原则：原创性强、逻辑自洽、情感共鸣、市场潜力。"
        )

        preferences_text = json.dumps(request.preferences, ensure_ascii=False) if request.preferences else "无特殊偏好"

        user_prompt = (
            f"请根据以下偏好生成一个小说创意概念，输出严格的JSON格式。\n\n"
            f"【用户偏好】\n{preferences_text}\n\n"
            f"【灵感关键词】（如有）\n{request.inspiration or '无'}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"title_suggestion": "建议书名", '
            f'"core_concept": "核心创意（一句话概括）", '
            f'"synopsis": "故事梗概（200-300字）", '
            f'"genre_tags": ["标签1", "标签2", "标签3"], '
            f'"target_audience": "目标读者群体", '
            f'"unique_selling_points": ["卖点1", "卖点2", "卖点3"], '
            f'"tone": "dark|light|neutral|epic|intimate", '
            f'"estimated_chapters": 50, '
            f'"world_setting_type": "东方玄幻|西方奇幻|科幻未来|现代都市|历史架空|末世生存", '
            f'"protagonist_archetype": "主角原型描述", '
            f'"central_conflict": "核心冲突描述", '
            f'"themes": ["主题1", "主题2"], '
            f'"inspiration_sources": ["灵感来源1"]}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.8,
            "maxTokens": 2048,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="onboarding.generate_concept",
            input_params=input_params,
            model=request.model,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return ConceptGenerationResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse concept JSON")
        return ConceptGenerationResponse(
            title_suggestion="未命名",
            core_concept=result["text"][:100],
            synopsis=result["text"],
            genre_tags=[],
            target_audience="",
        )
    except RuntimeError as e:
        logger.error(f"Concept generation failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in concept generation: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/generate-world", response_model=WorldGenerationResponse)
async def generate_world(request: WorldGenerationRequest):
    """Generate world setting for a novel."""
    try:
        system_prompt = (
            "你是一个专业的世界观构建专家。你需要根据小说概念生成详细的世界设定。"
            "世界设定应包括：地理环境、历史背景、社会结构、文化习俗、魔法/科技体系、"
            "势力分布、种族设定、重要地点等。"
        )

        concept_text = request.concept_summary or "未提供概念"

        user_prompt = (
            f"请根据以下小说概念生成详细的世界设定，输出严格的JSON格式。\n\n"
            f"【小说概念】\n{concept_text}\n\n"
            f"【世界观类型】{request.world_type or '待定'}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"world_name": "世界名称", '
            f'"world_type": "东方玄幻|西方奇幻|科幻未来|现代都市|历史架空|末世生存", '
            f'"geography": {{"description": "地理环境描述", "key_locations": [{{"name": "地点名", "type": "city|wilderness|dungeon|realm", "description": "描述", "significance": "重要性"}}]}}, '
            f'"history": {{"timeline": [{{"era": "时代名称", "events": ["事件1"]}}], "major_events": ["重大事件"]}}, '
            f'"society": {{"structure": "社会结构描述", "factions": [{{"name": "势力名", "type": "kingdom|sect|guild|family|rebel", "description": "描述", "goals": "目标"}}], "culture": "文化特征", "customs": ["习俗1"]}}, '
            f'"power_system": {{"type": "魔法|修仙|科技|异能|内力|无", "description": "力量体系描述", "levels": ["等级1"], "rules": "规则说明", "limitations": "限制条件"}}, '
            f'"races_species": [{{"name": "种族名", "description": "描述", "traits": ["特征"], "population": "人口规模"}}], '
            f'"atmosphere": "世界氛围描述", '
            f'"conflicts": [{{"name": "冲突名", "sides": ["方1", "方2"], "stakes": "利害关系"}}], '
            f'"unique_elements": ["独特元素1", "独特元素2"]}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.8,
            "maxTokens": 4096,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="onboarding.generate_world",
            input_params=input_params,
            model=request.model,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return WorldGenerationResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse world JSON")
        return WorldGenerationResponse(
            world_name="未命名世界",
            world_type=request.world_type or "待定",
            geography={"description": result["text"], "key_locations": []},
        )
    except RuntimeError as e:
        logger.error(f"World generation failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in world generation: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/generate-characters", response_model=CharacterGenerationResponse)
async def generate_characters(request: CharacterGenerationRequest):
    """Generate character suggestions based on concept and world."""
    try:
        system_prompt = (
            "你是一个专业的小说角色设计专家。你需要根据小说概念和世界观生成角色建议。"
            "角色应包括：基本信息、外貌、性格、背景故事、动机目标、能力、人际关系。"
            "角色类型应覆盖：主角、重要配角、反派、导师、盟友等。"
        )

        context = f"小说概念：{request.concept_summary or '未提供'}\n世界观：{request.world_summary or '未提供'}"

        user_prompt = (
            f"请根据以下信息生成角色建议，输出严格的JSON格式。\n\n"
            f"【背景信息】\n{context}\n\n"
            f"【期望角色数量】{request.character_count or '5-8'}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"characters": ['
            f'{{"name": "角色名", "role": "protagonist|antagonist|supporting|mentor|ally|rival|love_interest|comic_relief", '
            f'"age": "年龄", "gender": "性别", '
            f'"appearance": "外貌描述", '
            f'"personality": {{"traits": ["性格特征1"], "mbti_hint": "INTJ", "flaws": ["缺点1"], "strengths": ["优点1"]}}, '
            f'"background": "背景故事", '
            f'"motivation": "核心动机", '
            f'"goals": {{"short_term": "短期目标", "long_term": "长期目标"}}, '
            f'"abilities": [{{"name": "能力名", "type": "combat|magic|tech|social|knowledge", "description": "描述", "limitations": "限制"}}], '
            f'"relationships": [{{"with": "关联角色", "type": "friend|enemy|family|master|student|lover", "description": "关系描述"}}], '
            f'"arc_summary": "角色弧光概述", '
            f'"secret": "角色秘密", '
            f'"voice_style": "说话风格"}}, ...'
            f'], '
            f'"total_count": 6, '
            f'"character_web_summary": "角色关系网络总结", '
            f'"balance_notes": "角色平衡性说明"}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.8,
            "maxTokens": 4096,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="onboarding.generate_characters",
            input_params=input_params,
            model=request.model,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return CharacterGenerationResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse characters JSON")
        return CharacterGenerationResponse(
            characters=[],
            total_count=0,
            character_web_summary=result["text"],
        )
    except RuntimeError as e:
        logger.error(f"Character generation failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in character generation: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/generate-outline", response_model=OutlineGenerationResponse)
async def generate_outline(request: OutlineGenerationRequest):
    """Generate a plot outline based on concept, world, and characters."""
    try:
        system_prompt = (
            "你是一个专业的小说大纲策划专家。你需要根据已有的概念、世界观和角色，"
            "生成一个完整的情节大纲。大纲应包含：三幕结构、章节划分、关键情节点、"
            "伏笔设置、高潮安排。"
        )

        context_parts = []
        if request.concept_summary:
            context_parts.append(f"【小说概念】\n{request.concept_summary}")
        if request.world_summary:
            context_parts.append(f"【世界观】\n{request.world_summary}")
        if request.characters_summary:
            context_parts.append(f"【角色信息】\n{request.characters_summary}")
        context = "\n\n".join(context_parts) if context_parts else "请自由发挥"

        ch_count = request.total_chapters or 50

        user_prompt = (
            f"请根据以下信息生成一个完整的情节大纲，输出严格的JSON格式。\n\n"
            f"{context}\n\n"
            f"【目标章节数】{ch_count}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"outline_title": "大纲标题", '
            f'"structure": "three_act|four_act|episodic|hero_journey", '
            f'"acts": ['
            f'{{"act_number": 1, "act_name": "第一幕：建立", "chapter_range": "1-15", '
            f'"description": "本幕概述", '
            f'"key_events": [{{"chapter": 1, "event": "事件描述", "type": "setup|conflict|climax|resolution|twist", "characters_involved": ["角色1"], "foreshadowing": ["伏笔1"]}}], '
            f'"climax_chapter": 12, '
            f'"emotional_arc": "上升"}}, ...'
            f'], '
            f'"main_plot": {{"description": "主线描述", "key_turning_points": [{{"chapter": 10, "event": "转折点", "impact": "影响"}}]}}, '
            f'"subplots": [{{"name": "支线名", "description": "描述", "related_characters": ["角色"], "resolution_chapter": 30}}], '
            f'"foreshadowing_register": [{{"id": "F001", "setup_chapter": 3, "payoff_chapter": 25, "description": "伏笔描述", "status": "planned"}}], '
            f'"pacing_map": {{"fast_sections": ["1-3"], "medium_sections": ["4-10"], "slow_sections": ["11-15"]}}, '
            f'"ending_type": "closed|open|cliffhanger|circular|bittersweet", '
            f'"total_chapters": {ch_count}}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.7,
            "maxTokens": 4096,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="onboarding.generate_outline",
            input_params=input_params,
            model=request.model,
            response_format={"type": "json_object"},
        )

        parsed = json.loads(result["text"])
        return OutlineGenerationResponse(**parsed)

    except json.JSONDecodeError:
        logger.warning("Failed to parse outline JSON")
        return OutlineGenerationResponse(
            outline_title="未命名大纲",
            structure="three_act",
            acts=[],
            main_plot={"description": result["text"], "key_turning_points": []},
            total_chapters=request.total_chapters or 50,
        )
    except RuntimeError as e:
        logger.error(f"Outline generation failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in outline generation: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.get("/health", response_model=HealthResponse)
async def health():
    """Onboarding service health check."""
    return HealthResponse()
