"""
LLM 调用路由
POST /api/v1/engine/llm/generate
GET  /api/v1/engine/llm/health
"""
import json
import logging

from fastapi import APIRouter, HTTPException

from models.schemas import (
    GenerateRequest,
    GenerateResponse,
    UsageInfo,
    HealthResponse,
)
from services.llm_service import llm_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine/llm", tags=["LLM"])


@router.post("/generate", response_model=GenerateResponse)
async def generate(request: GenerateRequest):
    """
    调用 LLM 生成文本

    - 支持 OpenAI 兼容 API
    - 自动重试和超时处理
    """
    try:
        # 解析 inputParams JSON 字符串
        try:
            input_params = json.loads(request.inputParams)
        except json.JSONDecodeError:
            input_params = {}

        result = await llm_service.generate(
            prompt_node_key=request.promptNodeKey,
            input_params=input_params,
            model=request.model,
            response_format=request.responseFormat,
        )

        return GenerateResponse(
            text=result["text"],
            usage=UsageInfo(**result["usage"]),
            model=result["model"],
        )

    except RuntimeError as e:
        logger.error(f"LLM generation failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in LLM generate: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.get("/health", response_model=HealthResponse)
async def health():
    """LLM 服务健康检查"""
    llm_service.health_check()
    return HealthResponse()
