"""
LLM Provider 实现

提供多 LLM 提供商支持：
- OpenAI / Azure OpenAI
- Anthropic Claude
- Ollama 本地模型
- vLLM / 自定义端点
"""
from __future__ import annotations

import logging
import os
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, AsyncIterator, Dict, List, Optional

logger = logging.getLogger(__name__)


class ProviderType(str, Enum):
    OPENAI = "openai"
    AZURE = "azure"
    ANTHROPIC = "anthropic"
    OLLAMA = "ollama"
    VLLM = "vllm"
    CUSTOM = "custom"


@dataclass
class ProviderConfig:
    """LLM 提供商配置"""
    provider_type: ProviderType
    api_key: str = ""
    api_base: str = ""
    model_name: str = "gpt-4"
    max_tokens: int = 8192
    temperature: float = 0.8
    extra_headers: Dict[str, str] = field(default_factory=dict)
    extra_params: Dict[str, Any] = field(default_factory=dict)


@dataclass
class LLMResponse:
    """统一的 LLM 响应格式"""
    content: str
    model: str = ""
    usage: Dict[str, int] = field(default_factory=dict)
    finish_reason: str = "stop"
    raw_response: Any = None


class BaseLLMProvider(ABC):
    """LLM 提供商抽象基类"""

    def __init__(self, config: ProviderConfig):
        self.config = config

    @abstractmethod
    async def generate(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: Optional[float] = None,
        max_tokens: Optional[int] = None,
    ) -> LLMResponse:
        ...

    @abstractmethod
    async def generate_stream(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: Optional[float] = None,
        max_tokens: Optional[int] = None,
    ) -> AsyncIterator[str]:
        ...

    def get_model_name(self) -> str:
        return self.config.model_name

    def get_provider_type(self) -> ProviderType:
        return self.config.provider_type


class OpenAIProvider(BaseLLMProvider):
    """OpenAI / Azure OpenAI 提供商"""

    async def generate(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: Optional[float] = None,
        max_tokens: Optional[int] = None,
    ) -> LLMResponse:
        try:
            import aiohttp
        except ImportError:
            raise ImportError("aiohttp is required for OpenAI provider")

        temp = temperature if temperature is not None else self.config.temperature
        max_tok = max_tokens if max_tokens is not None else self.config.max_tokens
        api_base = self.config.api_base or "https://api.openai.com/v1"

        headers = {
            "Authorization": f"Bearer {self.config.api_key}",
            "Content-Type": "application/json",
        }
        headers.update(self.config.extra_headers)

        payload = {
            "model": self.config.model_name,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": temp,
            "max_tokens": max_tok,
        }
        payload.update(self.config.extra_params)

        async with aiohttp.ClientSession() as session:
            async with session.post(
                f"{api_base}/chat/completions",
                json=payload,
                headers=headers,
                timeout=aiohttp.ClientTimeout(total=120),
            ) as resp:
                if resp.status != 200:
                    error_text = await resp.text()
                    raise RuntimeError(f"OpenAI API error {resp.status}: {error_text}")

                data = await resp.json()
                choice = data["choices"][0]
                return LLMResponse(
                    content=choice["message"]["content"],
                    model=data.get("model", self.config.model_name),
                    usage=data.get("usage", {}),
                    finish_reason=choice.get("finish_reason", "stop"),
                    raw_response=data,
                )

    async def generate_stream(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: Optional[float] = None,
        max_tokens: Optional[int] = None,
    ) -> AsyncIterator[str]:
        try:
            import aiohttp, json
        except ImportError:
            raise ImportError("aiohttp is required for OpenAI provider")

        temp = temperature if temperature is not None else self.config.temperature
        max_tok = max_tokens if max_tokens is not None else self.config.max_tokens
        api_base = self.config.api_base or "https://api.openai.com/v1"

        headers = {
            "Authorization": f"Bearer {self.config.api_key}",
            "Content-Type": "application/json",
        }
        headers.update(self.config.extra_headers)

        payload = {
            "model": self.config.model_name,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": temp,
            "max_tokens": max_tok,
            "stream": True,
        }
        payload.update(self.config.extra_params)

        async with aiohttp.ClientSession() as session:
            async with session.post(
                f"{api_base}/chat/completions",
                json=payload,
                headers=headers,
                timeout=aiohttp.ClientTimeout(total=300),
            ) as resp:
                if resp.status != 200:
                    error_text = await resp.text()
                    raise RuntimeError(f"OpenAI API error {resp.status}: {error_text}")

                async for line in resp.content:
                    line = line.decode("utf-8").strip()
                    if line.startswith("data: "):
                        data_str = line[6:]
                        if data_str == "[DONE]":
                            break
                        try:
                            chunk = json.loads(data_str)
                            delta = chunk["choices"][0].get("delta", {})
                            content = delta.get("content", "")
                            if content:
                                yield content
                        except Exception:
                            continue


class AnthropicProvider(BaseLLMProvider):
    """Anthropic Claude 提供商"""

    async def generate(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: Optional[float] = None,
        max_tokens: Optional[int] = None,
    ) -> LLMResponse:
        try:
            import aiohttp
        except ImportError:
            raise ImportError("aiohttp is required for Anthropic provider")

        temp = temperature if temperature is not None else self.config.temperature
        max_tok = max_tokens if max_tokens is not None else self.config.max_tokens
        api_base = self.config.api_base or "https://api.anthropic.com/v1"

        headers = {
            "x-api-key": self.config.api_key,
            "Content-Type": "application/json",
            "anthropic-version": "2023-06-01",
        }
        headers.update(self.config.extra_headers)

        payload = {
            "model": self.config.model_name,
            "system": system_prompt,
            "messages": [
                {"role": "user", "content": user_prompt},
            ],
            "temperature": temp,
            "max_tokens": max_tok,
        }
        payload.update(self.config.extra_params)

        async with aiohttp.ClientSession() as session:
            async with session.post(
                f"{api_base}/messages",
                json=payload,
                headers=headers,
                timeout=aiohttp.ClientTimeout(total=120),
            ) as resp:
                if resp.status != 200:
                    error_text = await resp.text()
                    raise RuntimeError(f"Anthropic API error {resp.status}: {error_text}")

                data = await resp.json()
                content_blocks = data.get("content", [])
                text = "".join(
                    block.get("text", "") for block in content_blocks
                    if block.get("type") == "text"
                )
                return LLMResponse(
                    content=text,
                    model=data.get("model", self.config.model_name),
                    usage=data.get("usage", {}),
                    finish_reason=data.get("stop_reason", "stop"),
                    raw_response=data,
                )

    async def generate_stream(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: Optional[float] = None,
        max_tokens: Optional[int] = None,
    ) -> AsyncIterator[str]:
        response = await self.generate(system_prompt, user_prompt, temperature, max_tokens)
        yield response.content


class OllamaProvider(BaseLLMProvider):
    """Ollama 本地模型提供商"""

    async def generate(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: Optional[float] = None,
        max_tokens: Optional[int] = None,
    ) -> LLMResponse:
        try:
            import aiohttp
        except ImportError:
            raise ImportError("aiohttp is required for Ollama provider")

        temp = temperature if temperature is not None else self.config.temperature
        max_tok = max_tokens if max_tokens is not None else self.config.max_tokens
        api_base = self.config.api_base or "http://localhost:11434"

        combined = f"{system_prompt}\n\n{user_prompt}"

        payload = {
            "model": self.config.model_name,
            "prompt": combined,
            "stream": False,
            "options": {
                "temperature": temp,
                "num_predict": max_tok,
            },
        }

        async with aiohttp.ClientSession() as session:
            async with session.post(
                f"{api_base}/api/generate",
                json=payload,
                timeout=aiohttp.ClientTimeout(total=300),
            ) as resp:
                if resp.status != 200:
                    error_text = await resp.text()
                    raise RuntimeError(f"Ollama API error {resp.status}: {error_text}")

                data = await resp.json()
                return LLMResponse(
                    content=data.get("response", ""),
                    model=data.get("model", self.config.model_name),
                    usage={"total_tokens": data.get("eval_count", 0)},
                    finish_reason="stop" if data.get("done", False) else "length",
                    raw_response=data,
                )

    async def generate_stream(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: Optional[float] = None,
        max_tokens: Optional[int] = None,
    ) -> AsyncIterator[str]:
        try:
            import aiohttp, json
        except ImportError:
            raise ImportError("aiohttp is required for Ollama provider")

        temp = temperature if temperature is not None else self.config.temperature
        max_tok = max_tokens if max_tokens is not None else self.config.max_tokens
        api_base = self.config.api_base or "http://localhost:11434"

        combined = f"{system_prompt}\n\n{user_prompt}"

        payload = {
            "model": self.config.model_name,
            "prompt": combined,
            "stream": True,
            "options": {
                "temperature": temp,
                "num_predict": max_tok,
            },
        }

        async with aiohttp.ClientSession() as session:
            async with session.post(
                f"{api_base}/api/generate",
                json=payload,
                timeout=aiohttp.ClientTimeout(total=300),
            ) as resp:
                if resp.status != 200:
                    raise RuntimeError(f"Ollama API error {resp.status}")

                async for line in resp.content:
                    line = line.decode("utf-8").strip()
                    if line:
                        try:
                            chunk = json.loads(line)
                            text = chunk.get("response", "")
                            if text:
                                yield text
                        except json.JSONDecodeError:
                            continue


class LLMProviderFactory:
    """LLM 提供商工厂"""

    _providers: Dict[str, BaseLLMProvider] = {}

    @classmethod
    def create(cls, config: ProviderConfig) -> BaseLLMProvider:
        provider_map = {
            ProviderType.OPENAI: OpenAIProvider,
            ProviderType.AZURE: OpenAIProvider,
            ProviderType.ANTHROPIC: AnthropicProvider,
            ProviderType.OLLAMA: OllamaProvider,
            ProviderType.VLLM: OpenAIProvider,
            ProviderType.CUSTOM: OpenAIProvider,
        }

        provider_class = provider_map.get(config.provider_type, OpenAIProvider)
        provider = provider_class(config)

        cache_key = f"{config.provider_type.value}:{config.model_name}"
        cls._providers[cache_key] = provider

        return provider

    @classmethod
    def get_or_create(cls, config: ProviderConfig) -> BaseLLMProvider:
        cache_key = f"{config.provider_type.value}:{config.model_name}"
        if cache_key in cls._providers:
            return cls._providers[cache_key]
        return cls.create(config)

    @classmethod
    def clear_cache(cls):
        cls._providers.clear()


def get_default_provider_config() -> ProviderConfig:
    provider_type_str = os.getenv("LLM_PROVIDER", "openai").lower()
    provider_type_map = {
        "openai": ProviderType.OPENAI,
        "azure": ProviderType.AZURE,
        "anthropic": ProviderType.ANTHROPIC,
        "ollama": ProviderType.OLLAMA,
        "vllm": ProviderType.VLLM,
        "custom": ProviderType.CUSTOM,
    }

    return ProviderConfig(
        provider_type=provider_type_map.get(provider_type_str, ProviderType.OPENAI),
        api_key=os.getenv("LLM_API_KEY", os.getenv("OPENAI_API_KEY", "")),
        api_base=os.getenv("LLM_API_BASE", os.getenv("OPENAI_API_BASE", "")),
        model_name=os.getenv("LLM_MODEL", "gpt-4"),
        max_tokens=int(os.getenv("LLM_MAX_TOKENS", "8192")),
        temperature=float(os.getenv("LLM_TEMPERATURE", "0.8")),
    )
