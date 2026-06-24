"""
Anthropic Provider — Claude API
"""
from __future__ import annotations

import json
import logging
from typing import Any, Dict, List, Optional

import aiohttp

from ....providers.llm_provider import BaseLLMProvider, ProviderConfig, ProviderType

logger = logging.getLogger(__name__)


class AnthropicProvider(BaseLLMProvider):
    """Anthropic Claude LLM provider"""

    def __init__(self, config: ProviderConfig):
        super().__init__(config)
        self._api_key = config.api_key
        self._base_url = config.base_url or "https://api.anthropic.com"
        self._default_model = config.model_name or "claude-sonnet-4-20250514"
        self._timeout = config.timeout or 120

    async def generate(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.8,
        max_tokens: int = 4096,
        **kwargs,
    ) -> Dict[str, Any]:
        """Generate via Anthropic Messages API"""
        # Convert OpenAI-compatible messages to Anthropic format
        system = ""
        anthropic_messages = []
        for msg in messages:
            if msg["role"] == "system":
                system = msg["content"]
            else:
                anthropic_messages.append({
                    "role": msg["role"],
                    "content": [{"type": "text", "text": msg["content"]}],
                })

        payload = {
            "model": self._default_model,
            "max_tokens": max_tokens,
            "temperature": temperature,
            "messages": anthropic_messages,
        }
        if system:
            payload["system"] = system

        headers = {
            "x-api-key": self._api_key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        }

        url = f"{self._base_url}/v1/messages"
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=self._timeout)) as session:
            async with session.post(url, json=payload, headers=headers) as resp:
                if resp.status != 200:
                    error_text = await resp.text()
                    raise RuntimeError(f"Anthropic API error: {error_text}")
                data = await resp.json()
                # Convert to OpenAI-compatible format
                return {
                    "choices": [{
                        "message": {
                            "content": data["content"][0]["text"],
                            "role": "assistant",
                        },
                        "finish_reason": data.get("stop_reason", "stop"),
                    }],
                }

    async def generate_stream(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.8,
        max_tokens: int = 4096,
        **kwargs,
    ):
        """Generate streaming via Anthropic"""
        system = ""
        anthropic_messages = []
        for msg in messages:
            if msg["role"] == "system":
                system = msg["content"]
            else:
                anthropic_messages.append({
                    "role": msg["role"],
                    "content": [{"type": "text", "text": msg["content"]}],
                })

        payload = {
            "model": self._default_model,
            "max_tokens": max_tokens,
            "temperature": temperature,
            "messages": anthropic_messages,
            "stream": True,
        }
        if system:
            payload["system"] = system

        headers = {
            "x-api-key": self._api_key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        }

        url = f"{self._base_url}/v1/messages"
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=self._timeout)) as session:
            async with session.post(url, json=payload, headers=headers) as resp:
                async for line in resp.content:
                    line = line.decode("utf-8").strip()
                    if line.startswith("data: "):
                        try:
                            event = json.loads(line[6:])
                            if event.get("type") == "content_block_delta":
                                yield event["delta"]
                        except json.JSONDecodeError:
                            continue
