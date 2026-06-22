"""
LLM 调用路由
POST /api/v1/engine/llm/generate
POST /api/v1/engine/llm/generate-raw
GET  /api/v1/engine/llm/health
"""
import json
import logging

from fastapi import APIRouter, HTTPException

from models.schemas import (
    GenerateRequest,
    GenerateResponse,
    GenerateRawRequest,
    GenerateRawResponse,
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


@router.post("/generate-raw", response_model=GenerateRawResponse)
async def generate_raw(request: GenerateRawRequest):
    """
    直接使用 system/user prompt 调用 LLM，绕过 prompt node 查找。

    接受:
    - systemPrompt: 系统提示词（可选）
    - userPrompt: 用户提示词（必填）
    - temperature: 温度参数
    - maxTokens: 最大 token 数
    - responseFormat: 响应格式（如 'json_object'）
    """
    try:
        # 解析 responseFormat
        response_format = None
        if request.responseFormat:
            response_format = {"type": request.responseFormat}

        result = await llm_service.generate_raw(
            system_prompt=request.systemPrompt,
            user_prompt=request.userPrompt,
            temperature=request.temperature or 0.7,
            max_tokens=request.maxTokens or 2048,
            model=request.model,
            response_format=response_format,
        )

        return GenerateRawResponse(
            text=result["text"],
            usage=UsageInfo(**result["usage"]),
            model=result["model"],
        )

    except RuntimeError as e:
        logger.error(f"LLM raw generation failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in LLM raw generate: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.get("/health", response_model=HealthResponse)
async def health():
    """LLM 服务健康检查"""
    llm_service.health_check()
    return HealthResponse()
