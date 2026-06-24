"""
Mock Provider — For testing and development
"""
from __future__ import annotations

import random
from typing import Any, Dict, List, Optional

from ....providers.llm_provider import BaseLLMProvider, ProviderConfig

MOCK_CHAPTER_TEMPLATES = [
    "夜已深沉，万籁俱寂之中，{name}独自站立在山巅之上。\n\n"
    "风吹过他的衣襟，猎猎作响。月光洒在他的脸上，映出坚毅的轮廓。\n\n"
    "「该来的，终究会来。」他低声自语，眼中闪过一丝决绝。",

    "清晨的第一缕阳光穿过竹林，斑驳地洒在小径上。\n\n"
    "{name}推开木门，清新的空气扑面而来，夹杂着泥土和竹叶的气息。\n\n"
    "远处传来练剑的声响，整齐而有力，那是门派弟子们每日的晨课。",

    "谈判桌上，气氛凝重得几乎让人窒息。\n\n"
    "{name}的手指轻轻敲击着桌面，节奏缓慢而有压迫感。\n\n"
    "「我的条件很明确，」他终于开口，目光凌厉，「要么合作，要么——」",
]


class MockProvider(BaseLLMProvider):
    """Mock provider returning predefined responses for testing"""

    def __init__(self, config: ProviderConfig = None):
        config = config or ProviderConfig(provider_type="mock", model_name="mock", api_key="")
        super().__init__(config)
        self._counter = 0
        self._delay = 0  # simulate latency in seconds

    async def generate(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.8,
        max_tokens: int = 4096,
        **kwargs,
    ) -> Dict[str, Any]:
        """Return mock response"""
        self._counter += 1

        # Try to extract character name from messages
        name = "主角"
        for msg in messages:
            if "名字" in msg.get("content", ""):
                import re
                match = re.search(r"主角[名叫为](\w{2,3})", msg["content"])
                if match:
                    name = match.group(1)

        template = random.choice(MOCK_CHAPTER_TEMPLATES)
        content = template.format(name=name) + f"\n\n[Mock chapter #{self._counter}]"

        return {
            "choices": [{
                "message": {
                    "content": content,
                    "role": "assistant",
                },
                "finish_reason": "stop",
                "index": 0,
            }],
            "usage": {
                "prompt_tokens": 100,
                "completion_tokens": len(content),
                "total_tokens": 100 + len(content),
            },
        }

    async def generate_stream(self, messages, temperature=0.8, max_tokens=4096, **kwargs):
        """Generate mock streaming response"""
        result = await self.generate(messages, temperature, max_tokens, **kwargs)
        content = result["choices"][0]["message"]["content"]

        # Simulate streaming by yielding tokens
        words = content.split()
        for i, word in enumerate(words):
            chunk = word + (" " if i < len(words) - 1 else "")
            yield {
                "choices": [{
                    "delta": {"content": chunk},
                    "index": 0,
                }],
            }
