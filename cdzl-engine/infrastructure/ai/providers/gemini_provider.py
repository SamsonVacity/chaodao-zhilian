"""
Gemini Provider — Google Gemini API
"""
from __future__ import annotations

import json
import logging
from typing import Any, Dict, List, Optional

import aiohttp

from ....providers.llm_provider import BaseLLMProvider, ProviderConfig

logger = logging.getLogger(__name__)


class GeminiProvider(BaseLLMProvider):
    """Google Gemini LLM provider"""

    def __init__(self, config: ProviderConfig):
        super().__init__(config)
        self._api_key = config.api_key
        self._default_model = config.model_name or "gemini-2.0-flash"
        self._timeout = config.timeout or 120
        self._base_url = config.base_url or "https://generativelanguage.googleapis.com"

    async def generate(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.8,
        max_tokens: int = 4096,
        **kwargs,
    ) -> Dict[str, Any]:
        """Generate via Gemini API"""
        # Build Gemini contents from messages
        system_instruction = None
        contents = []
        for msg in messages:
            if msg["role"] == "system":
                system_instruction = msg["content"]
            else:
                role = "model" if msg["role"] == "assistant" else "user"
                contents.append({
                    "role": role,
                    "parts": [{"text": msg["content"]}],
                })

        payload = {
            "contents": contents,
            "generationConfig": {
                "temperature": temperature,
                "maxOutputTokens": max_tokens,
            },
        }
        if system_instruction:
            payload["systemInstruction"] = {
                "parts": [{"text": system_instruction}],
            }

        headers = {"Content-Type": "application/json"}
        params = {"key": self._api_key}
        url = f"{self._base_url}/v1beta/models/{self._default_model}:generateContent"

        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=self._timeout)) as session:
            async with session.post(url, json=payload, headers=headers, params=params) as resp:
                if resp.status != 200:
                    error_text = await resp.text()
                    raise RuntimeError(f"Gemini API error: {error_text}")
                data = await resp.json()
                return {
                    "choices": [{
                        "message": {
                            "content": data["candidates"][0]["content"]["parts"][0]["text"],
                            "role": "assistant",
                        },
                    }],
                }

    async def generate_stream(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.8,
        max_tokens: int = 4096,
        **kwargs,
    ):
        """Generate streaming via Gemini"""
        system_instruction = None
        contents = []
        for msg in messages:
            if msg["role"] == "system":
                system_instruction = msg["content"]
            else:
                role = "model" if msg["role"] == "assistant" else "user"
                contents.append({
                    "role": role,
                    "parts": [{"text": msg["content"]}],
                })

        payload = {
            "contents": contents,
            "generationConfig": {
                "temperature": temperature,
                "maxOutputTokens": max_tokens,
            },
        }
        if system_instruction:
            payload["systemInstruction"] = {
                "parts": [{"text": system_instruction}],
            }

        headers = {"Content-Type": "application/json"}
        params = {"key": self._api_key, "alt": "sse"}
        url = f"{self._base_url}/v1beta/models/{self._default_model}:streamGenerateContent"

        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=self._timeout)) as session:
            async with session.post(url, json=payload, headers=headers, params=params) as resp:
                async for line in resp.content:
                    line = line.decode("utf-8").strip()
                    if line.startswith("data: "):
                        try:
                            yield json.loads(line[6:])
                        except json.JSONDecodeError:
                            continue
