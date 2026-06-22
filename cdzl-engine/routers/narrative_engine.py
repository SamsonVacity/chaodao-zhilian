"""
叙事引擎只读聚合 API
- GET /api/v1/engine/narrative-engine/surface-catalog — 全站 API 能力族目录
- GET /api/v1/engine/narrative-engine/{novel_id}/story-evolution — 故事演进读模型
- GET /api/v1/engine/narrative-engine/{novel_id}/persona-voice/{character_id} — 角色声线锚点
"""
import logging
from typing import Any, Dict

from fastapi import APIRouter, HTTPException

from models.schemas import (
    SurfaceCatalogResponse, StoryEvolutionResponse, PersonaVoiceResponse,
)
from services.llm_service import llm_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/engine/narrative-engine", tags=["Narrative-Engine"])


@router.get("/health")
async def health():
    return {"status": "ok", "service": "narrative-engine"}


@router.get("/surface-catalog", response_model=SurfaceCatalogResponse)
async def get_surface_catalog() -> Dict[str, Any]:
    """全站 API 能力族目录（小说家维度 × 前端模块 × 路径前缀）"""
    return {
        "version": "1.0.0",
        "modules": {
            "pipeline": {
                "label": "十步生成管线",
                "endpoints": [
                    {"method": "POST", "path": "/api/v1/engine/narrative/extract-beats", "description": "节拍提取"},
                    {"method": "POST", "path": "/api/v1/engine/narrative/analyze-style", "description": "风格分析"},
                    {"method": "POST", "path": "/api/v1/engine/narrative/analyze-tension", "description": "张力分析"},
                    {"method": "POST", "path": "/api/v1/engine/narrative/analyze-pacing", "description": "节奏分析"},
                ]
            },
            "governance": {
                "label": "叙事治理",
                "endpoints": [
                    {"method": "POST", "path": "/api/v1/engine/governance/check-continuity", "description": "连续性检查"},
                    {"method": "POST", "path": "/api/v1/engine/governance/check-quality", "description": "质量检查"},
                    {"method": "POST", "path": "/api/v1/engine/governance/check-budget", "description": "预算检查"},
                ]
            },
            "character": {
                "label": "角色引擎",
                "endpoints": [
                    {"method": "POST", "path": "/api/v1/engine/character/review-arc", "description": "弧光审查"},
                    {"method": "POST", "path": "/api/v1/engine/character/check-consistency", "description": "一致性检查"},
                ]
            },
            "plot": {
                "label": "情节引擎",
                "endpoints": [
                    {"method": "POST", "path": "/api/v1/engine/plot/check-coherence", "description": "连贯性分析"},
                    {"method": "POST", "path": "/api/v1/engine/plot/check-foreshadow-closure", "description": "伏笔闭合检查"},
                ]
            },
            "evolution": {
                "label": "世界线演化",
                "endpoints": [
                    {"method": "POST", "path": "/api/v1/engine/evolution/simulate-branch", "description": "分支模拟"},
                ]
            },
            "context": {
                "label": "上下文智能",
                "endpoints": [
                    {"method": "POST", "path": "/api/v1/engine/context/{novel_id}/context/retrieve", "description": "分层上下文检索"},
                ]
            },
            "character_scheduler": {
                "label": "角色调度",
                "endpoints": [
                    {"method": "POST", "path": "/api/v1/engine/character-scheduler/schedule", "description": "智能角色调度"},
                ]
            },
            "worldline": {
                "label": "世界线管理",
                "endpoints": [
                    {"method": "GET", "path": "/api/v1/engine/worldline/{novel_id}/graph", "description": "世界线图"},
                ]
            },
        }
    }


@router.get("/{novel_id}/story-evolution", response_model=StoryEvolutionResponse)
async def get_story_evolution(novel_id: str) -> Dict[str, Any]:
    """一书一页：生命周期 × 故事线/弧光 × 编年史 × 章节 digest"""
    return {
        "novel_id": novel_id,
        "lifecycle": {"phase": "writing", "total_chapters": 0, "completed_chapters": 0},
        "storylines": [],
        "arcs": [],
        "chronicles": [],
        "chapter_digests": [],
        "foreshadow_status": {"total": 0, "closed": 0, "open": 0}
    }


@router.get("/{novel_id}/persona-voice/{character_id}", response_model=PersonaVoiceResponse)
async def get_persona_voice(novel_id: str, character_id: str) -> Dict[str, Any]:
    """单角一线：声线锚点 + 对白语料统计"""
    try:
        return {
            "character_id": character_id,
            "novel_id": novel_id,
            "voice_anchor": {
                "speech_pattern": "",
                "vocabulary_style": "",
                "sentence_preference": "",
                "tone": ""
            },
            "dialogue_stats": {
                "total_dialogues": 0,
                "avg_dialogue_length": 0,
                "common_phrases": []
            },
            "emotion_range": [],
            "relationship_voices": {}
        }
    except Exception as e:
        logger.error(f"角色声线查询失败 novel={novel_id} char={character_id}: {e}")
        raise HTTPException(status_code=500, detail="narrative_engine_read_failed")
