"""
上下文智能 API
- POST /api/v1/engine/context/{novel_id}/scene-director/analyze — 场景导演分析
- POST /api/v1/engine/context/{novel_id}/context/retrieve — 检索分层上下文
"""
import json
import logging

from fastapi import APIRouter, HTTPException

from models.schemas import (
    SceneDirectorAnalyzeRequest, SceneDirectorAnalyzeResponse,
    ContextRetrieveRequest, ContextRetrieveResponse,
)
from services.llm_service import llm_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/engine/context", tags=["Context-Intelligence"])


@router.get("/health")
async def health():
    return {"status": "ok", "service": "context"}


@router.post("/{novel_id}/scene-director/analyze", response_model=SceneDirectorAnalyzeResponse)
async def analyze_scene(novel_id: str, request: SceneDirectorAnalyzeRequest):
    """场景导演分析：分析章节大纲，提取场景信息"""
    try:
        system_prompt = """你是一位经验丰富的小说场景导演。分析以下章节大纲，提取场景信息。
返回严格的 JSON 格式，包含：
- scenes: 场景列表，每个场景含 title/description/estimated_words/pov_character/characters_present/location/emotional_tone/conflict_level
- scene_count: 场景总数
- suggested_pacing: 建议的节奏安排
- key_moments: 关键节点列表"""

        user_prompt = f"""章节大纲：
{request.outline}

请分析以上大纲，提取场景信息。"""

        result = await llm_service.generate_raw(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=0.3,
            max_tokens=2000,
            response_format="json_object"
        )

        data = json.loads(result["text"]) if isinstance(result, dict) else {}
        return SceneDirectorAnalyzeResponse(
            scenes=data.get("scenes", []),
            scene_count=data.get("scene_count", 0),
            suggested_pacing=data.get("suggested_pacing", ""),
            key_moments=data.get("key_moments", [])
        )
    except json.JSONDecodeError as e:
        logger.error(f"场景分析JSON解析失败: {e}")
        raw_text = result.get("text", "") if isinstance(result, dict) else ""
        return SceneDirectorAnalyzeResponse(
            scenes=[], scene_count=0,
            suggested_pacing="", key_moments=[],
            _raw_text=raw_text
        )
    except Exception as e:
        logger.error(f"场景分析失败 novel={novel_id}: {e}")
        raise HTTPException(status_code=500, detail=f"场景分析失败: {str(e)}")


@router.post("/{novel_id}/context/retrieve", response_model=ContextRetrieveResponse)
async def retrieve_context(novel_id: str, request: ContextRetrieveRequest):
    """检索分层上下文（layer1/2/3 + token使用情况）"""
    try:
        system_prompt = """你是小说创作上下文构建器。根据章节大纲和可选的场景分析结果，构建三层上下文：
- layer1 (核心上下文): 直接相关的角色、当前情节线、最近事件
- layer2 (扩展上下文): 世界观设定、背景信息、次要角色
- layer3 (全局上下文): 长期伏笔、主题线索、整体故事走向

返回 JSON 格式：{ "layer1": "...", "layer2": "...", "layer3": "...", "token_usage": {...} }"""

        scene_hint = ""
        if request.scene_director_result:
            scene_hint = f"\n\n场景分析结果：\n{json.dumps(request.scene_director_result, ensure_ascii=False)}"

        user_prompt = f"""小说ID: {novel_id}
当前章节: 第{request.chapter_number}章
章节大纲: {request.outline}{scene_hint}

请构建分层上下文。"""

        result = await llm_service.generate_raw(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=0.3,
            max_tokens=request.max_tokens or 3000,
            response_format="json_object"
        )

        data = json.loads(result["text"]) if isinstance(result, dict) else {}
        usage = result.get("usage", {}) if isinstance(result, dict) else {}
        return ContextRetrieveResponse(
            layer1={"content": data.get("layer1", "")},
            layer2={"content": data.get("layer2", "")},
            layer3={"content": data.get("layer3", "")},
            token_usage={
                "prompt_tokens": usage.get("prompt_tokens", 0),
                "completion_tokens": usage.get("completion_tokens", 0),
                "total_tokens": usage.get("total_tokens", 0)
            }
        )
    except json.JSONDecodeError:
        raw_text = result.get("text", "") if isinstance(result, dict) else ""
        return ContextRetrieveResponse(
            layer1={"content": ""}, layer2={"content": ""}, layer3={"content": raw_text},
            token_usage={}
        )
    except Exception as e:
        logger.error(f"上下文检索失败 novel={novel_id}: {e}")
        raise HTTPException(status_code=500, detail=f"上下文检索失败: {str(e)}")
