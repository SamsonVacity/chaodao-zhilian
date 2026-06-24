"""
题材管理 API 路由

GET  /api/v1/engine/themes              — 列出所有题材
GET  /api/v1/engine/themes/{id}         — 获取题材详情
GET  /api/v1/engine/themes/search?q=    — 搜索题材
POST /api/v1/engine/themes/fusion       — 创建融合配置
GET  /api/v1/engine/themes/{id}/context — 获取题材写作上下文
"""
import logging
from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from ..services.theme_service import theme_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/themes", tags=["题材管理"])


@router.get("")
async def list_themes():
    """列出所有可用题材"""
    themes = theme_service.list_themes()
    return {"total": len(themes), "themes": themes}


@router.get("/search")
async def search_themes(q: str = Query(..., min_length=1, description="搜索关键词")):
    """搜索题材"""
    results = theme_service.search_themes(q)
    return {"total": len(results), "themes": results}


@router.get("/{theme_id}")
async def get_theme_detail(theme_id: str):
    """获取题材详细信息"""
    detail = theme_service.get_theme_detail(theme_id)
    if not detail:
        raise HTTPException(status_code=404, detail=f"Theme '{theme_id}' not found")
    return detail


@router.get("/{theme_id}/context")
async def get_theme_context(theme_id: str):
    """获取题材写作上下文（用于注入 PipelineContext）"""
    context = theme_service.build_genre_context(theme_id)
    if context.get("theme_id") == "general":
        raise HTTPException(status_code=404, detail=f"Theme '{theme_id}' not found")
    return context


@router.post("/fusion")
async def create_theme_fusion(body: dict):
    """创建多题材融合配置"""
    primary = body.get("primary", "")
    secondaries_raw = body.get("secondaries", [])
    strategy = body.get("strategy", "weighted")

    if not primary:
        raise HTTPException(status_code=400, detail="Primary theme is required")

    # 转换 secondary 格式
    secondaries = []
    for s in secondaries_raw:
        if isinstance(s, dict):
            secondaries.append((s.get("theme_id", ""), s.get("weight", 0.1)))
        elif isinstance(s, (list, tuple)) and len(s) >= 2:
            secondaries.append((s[0], s[1]))

    result = theme_service.create_fusion(primary, secondaries, strategy)
    return result
