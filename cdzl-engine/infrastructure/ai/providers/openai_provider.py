"""
OpenAI Provider — OpenAI-compatible API
"""
from __future__ import annotations

import json
import logging
from typing import Any, Dict, List, Optional

import aiohttp

from ....providers.llm_provider import BaseLLMProvider, ProviderConfig, ProviderType

logger = logging.getLogger(__name__)


class OpenAIClientConfig:
    """OpenAI client configuration"""
    def __init__(
        self,
        api_key: str,
        base_url: str = "https://api.openai.com/v1",
        default_model: str = "gpt-4o",
        timeout: int = 120,
        max_retries: int = 3,
    ):
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.default_model = default_model
        self.timeout = timeout
        self.max_retries = max_retries


class OpenAIProvider(BaseLLMProvider):
    """OpenAI-compatible LLM provider"""

    def __init__(self, config: ProviderConfig, client_config: OpenAIClientConfig = None):
        super().__init__(config)
        self._client_config = client_config or OpenAIClientConfig(
            api_key=config.api_key,
        )

    async def generate(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.8,
        max_tokens: int = 4096,
        **kwargs,
    ) -> Dict[str, Any]:
        """Generate completion via OpenAI API"""
        model = self._config.model_name or self._client_config.default_model
        payload = {
            "model": model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }

        if kwargs.get("response_format"):
            payload["response_format"] = kwargs["response_format"]

        url = f"{self._client_config.base_url}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self._client_config.api_key}",
            "Content-Type": "application/json",
        }

        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=self._client_config.timeout)) as session:
            async with session.post(url, json=payload, headers=headers) as resp:
                if resp.status != 200:
                    error_text = await resp.text()
                    logger.error(f"OpenAI API error {resp.status}: {error_text}")
                    raise RuntimeError(f"OpenAI API error: {error_text}")
                return await resp.json()

    async def generate_stream(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.8,
        max_tokens: int = 4096,
        **kwargs,
    ):
        """Generate streaming completion"""
        model = self._config.model_name or self._client_config.default_model
        payload = {
            "model": model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": True,
        }

        url = f"{self._client_config.base_url}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self._client_config.api_key}",
            "Content-Type": "application/json",
        }

        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=self._client_config.timeout)) as session:
            async with session.post(url, json=payload, headers=headers) as resp:
                if resp.status != 200:
                    error_text = await resp.text()
                    raise RuntimeError(f"OpenAI API error: {error_text}")

                async for line in resp.content:
                    line = line.decode("utf-8").strip()
                    if line.startswith("data: ") and line != "data: [DONE]":
                        try:
                            yield json.loads(line[6:])
                        except json.JSONDecodeError:
                            continue
