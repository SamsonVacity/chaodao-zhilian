"""
向量操作路由
POST /api/v1/engine/vector/embed
POST /api/v1/engine/vector/search
GET  /api/v1/engine/vector/health
"""
import logging

from fastapi import APIRouter, HTTPException

from models.schemas import (
    EmbedRequest,
    EmbedResponse,
    SearchRequest,
    SearchResponse,
    SearchResult,
    HealthResponse,
)
from services.vector_service import vector_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine/vector", tags=["Vector"])


@router.post("/embed", response_model=EmbedResponse)
async def embed(request: EmbedRequest):
    """
    文本向量化

    - 使用 sentence-transformers 本地模型
    - 向量自动存入指定索引（按 indexId 隔离）
    """
    try:
        result = await vector_service.embed(
            content=request.content,
            model=request.model,
            index_id=request.indexId,
        )
        return EmbedResponse(**result)

    except ImportError as e:
        logger.error(f"Embed model not available: {e}")
        raise HTTPException(
            status_code=503,
            detail="Embedding model not available. Install sentence-transformers.",
        )
    except Exception as e:
        logger.error(f"Embed failed: {e}")
        raise HTTPException(status_code=500, detail=f"Embed error: {str(e)}")


@router.post("/search", response_model=SearchResponse)
async def search(request: SearchRequest):
    """
    向量语义搜索

    - 查询文本 → 向量 → FAISS 索引搜索
    - 返回 topK 条最相似结果
    """
    try:
        result = await vector_service.search(
            query=request.query,
            top_k=request.topK,
            index_id=request.indexId,
        )

        results = [SearchResult(**r) for r in result["results"]]
        return SearchResponse(results=results)

    except ImportError as e:
        logger.error(f"Search model not available: {e}")
        raise HTTPException(
            status_code=503,
            detail="Search service not available. Install sentence-transformers + faiss.",
        )
    except Exception as e:
        logger.error(f"Search failed: {e}")
        raise HTTPException(status_code=500, detail=f"Search error: {str(e)}")


@router.get("/health", response_model=HealthResponse)
async def health():
    """向量服务健康检查"""
    vector_service.health_check()
    return HealthResponse()
