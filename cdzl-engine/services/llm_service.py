"""
LLM 调用服务
支持 OpenAI 兼容 API，带重试和超时
"""
import json
import logging
import time
from typing import Optional

import httpx

from config import (
    LLM_API_KEY,
    LLM_BASE_URL,
    LLM_DEFAULT_MODEL,
    LLM_TIMEOUT,
    LLM_MAX_RETRIES,
)

logger = logging.getLogger(__name__)


class LLMService:
    """LLM 调用服务"""

    def __init__(self):
        self.base_url = LLM_BASE_URL.rstrip("/")
        self.api_key = LLM_API_KEY
        self.default_model = LLM_DEFAULT_MODEL
        self.timeout = LLM_TIMEOUT
        self.max_retries = LLM_MAX_RETRIES

    def _build_headers(self) -> dict:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        return headers

    def _build_messages(self, prompt_node_key: str, input_params: dict) -> tuple:
        """根据提示词节点和输入参数构建消息列表"""
        # 解析 input_params
        system_prompt = input_params.get("systemPrompt", "你是一个专业的AI写作助手。")
        user_prompt = input_params.get("userPrompt", "")
        context = input_params.get("context", "")
        temperature = float(input_params.get("temperature", 0.7))
        max_tokens = int(input_params.get("maxTokens", 2048))
        response_format = input_params.get("responseFormat", None)  # 支持结构化输出

        messages = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})

        # 构建用户消息：上下文 + 用户提示
        user_content = ""
        if context:
            user_content += f"【上下文信息】\n{context}\n\n"
        if user_prompt:
            user_content += user_prompt
        else:
            user_content += f"请根据以下提示词节点执行任务: {prompt_node_key}"

        messages.append({"role": "user", "content": user_content})

        return messages, temperature, max_tokens, response_format

    async def generate(
        self,
        prompt_node_key: str,
        input_params: dict,
        model: Optional[str] = None,
        response_format: Optional[dict] = None,
    ) -> dict:
        """
        调用 LLM 生成文本

        Args:
            prompt_node_key: 提示词节点标识
            input_params: 输入参数字典
            model: 模型名称，默认使用配置中的默认模型

        Returns:
            {"text": "...", "usage": {...}, "model": "..."}
        """
        model = model or self.default_model
        messages, temperature, max_tokens, response_format = self._build_messages(prompt_node_key, input_params)

        payload = {
            "model": model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }

        # 支持结构化 JSON 输出（OpenAI 兼容）
        if response_format:
            payload["response_format"] = response_format

        last_error = None
        for attempt in range(self.max_retries):
            try:
                logger.info(
                    f"LLM request attempt {attempt + 1}/{self.max_retries} "
                    f"model={model} promptNodeKey={prompt_node_key}"
                )
                async with httpx.AsyncClient(timeout=self.timeout) as client:
                    response = await client.post(
                        f"{self.base_url}/chat/completions",
                        headers=self._build_headers(),
                        json=payload,
                    )
                    response.raise_for_status()
                    data = response.json()

                    choice = data.get("choices", [{}])[0]
                    text = choice.get("message", {}).get("content", "")

                    usage_raw = data.get("usage", {})
                    usage = {
                        "prompt_tokens": usage_raw.get("prompt_tokens", 0),
                        "completion_tokens": usage_raw.get("completion_tokens", 0),
                        "total_tokens": usage_raw.get("total_tokens", 0),
                    }

                    logger.info(
                        f"LLM request success: model={model} "
                        f"tokens={usage['total_tokens']}"
                    )
                    return {
                        "text": text,
                        "usage": usage,
                        "model": data.get("model", model),
                    }

            except httpx.TimeoutException as e:
                last_error = f"Request timeout after {self.timeout}s"
                logger.warning(f"LLM timeout (attempt {attempt + 1}): {e}")
            except httpx.HTTPStatusError as e:
                last_error = f"HTTP {e.response.status_code}: {e.response.text[:200]}"
                logger.error(f"LLM HTTP error (attempt {attempt + 1}): {last_error}")
                # 4xx 错误不重试
                if 400 <= e.response.status_code < 500:
                    raise RuntimeError(last_error)
            except Exception as e:
                last_error = str(e)
                logger.error(f"LLM unexpected error (attempt {attempt + 1}): {e}")

            # 重试前等待
            if attempt < self.max_retries - 1:
                wait_time = 2 ** attempt  # 指数退避
                logger.info(f"Retrying in {wait_time}s...")
                time.sleep(wait_time)

        raise RuntimeError(f"LLM request failed after {self.max_retries} attempts: {last_error}")

    def health_check(self) -> dict:
        """同步健康检查（不调用 API，仅检查配置）"""
        return {
            "status": "ok",
            "base_url": self.base_url,
            "model": self.default_model,
            "has_api_key": bool(self.api_key),
        }


# 全局单例
llm_service = LLMService()
