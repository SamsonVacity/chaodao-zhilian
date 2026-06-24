"""
Generation Token Policy — Token 预算策略

管理每次 LLM 调用的 token 分配，根据：
- 章节阶段（opening / development / climax / resolution）
- 题材权重（通过 genre_context 传入）
- 上下文长度预算
- 输出长度预算
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, Optional


@dataclass
class TokenBudget:
    """Token 预算"""
    total_limit: int = 8192
    context_tokens: int = 0
    system_prompt_tokens: int = 0
    output_tokens: int = 2048

    @property
    def available_for_user_prompt(self) -> int:
        return max(0, self.total_limit - self.context_tokens - self.system_prompt_tokens - self.output_tokens)

    @property
    def utilization(self) -> float:
        if self.total_limit == 0:
            return 0.0
        return (self.context_tokens + self.system_prompt_tokens + self.output_tokens) / self.total_limit


class GenerationTokenPolicy:
    """Token 预算策略引擎"""

    # 阶段基础输出 token 映射
    _PHASE_BASE_OUTPUT_TOKENS: Dict[str, int] = {
        "opening": 2048,
        "development": 3072,
        "climax": 4096,
        "resolution": 2048,
    }

    # 上下文预算占比（占总 limit 的比例）
    _CONTEXT_BUDGET_RATIO: float = 0.45
    _SYSTEM_PROMPT_BUDGET_RATIO: float = 0.10
    _OUTPUT_BUDGET_RATIO: float = 0.45

    def __init__(self, total_limit: int = 8192):
        self._total_limit = total_limit

    def build(
        self,
        phase: str,
        word_budget: int = 3000,
        genre_context: Optional[Dict[str, Any]] = None,
        context_chars: int = 0,
    ) -> TokenBudget:
        """
        构建 token 预算

        Args:
            phase: 章节阶段
            word_budget: 预期输出字数
            genre_context: 题材上下文（含 recommended_max_tokens 等）
            context_chars: 上下文已有字符数
        """
        budget = TokenBudget(total_limit=self._total_limit)

        # 上下文 tokens（粗略估算：1 token ≈ 1.5 中文字符）
        est_context_tokens = int(context_chars / 1.5)
        budget.context_tokens = min(
            est_context_tokens,
            int(self._total_limit * self._CONTEXT_BUDGET_RATIO),
        )

        # System prompt tokens
        budget.system_prompt_tokens = int(
            self._total_limit * self._SYSTEM_PROMPT_BUDGET_RATIO
        )

        # 输出 tokens：优先使用题材推荐值，否则按阶段+字数计算
        if genre_context and "recommended_max_tokens" in genre_context:
            budget.output_tokens = genre_context["recommended_max_tokens"]
        else:
            base_output = self._PHASE_BASE_OUTPUT_TOKENS.get(phase, 2048)
            # 按字数缩放
            scale = word_budget / 3000
            budget.output_tokens = min(
                int(base_output * scale),
                int(self._total_limit * self._OUTPUT_BUDGET_RATIO),
            )

        # 确保不超总 limit
        total_used = budget.context_tokens + budget.system_prompt_tokens + budget.output_tokens
        if total_used > self._total_limit:
            # 优先裁剪上下文
            excess = total_used - self._total_limit
            budget.context_tokens = max(0, budget.context_tokens - excess)

        return budget

    def should_truncate_context(self, budget: TokenBudget, ideal_context_chars: int) -> bool:
        """判断是否需要截断上下文"""
        ideal_context_tokens = int(ideal_context_chars / 1.5)
        return ideal_context_tokens > budget.context_tokens

    def estimate_output_chinese_chars(self, output_tokens: int) -> int:
        """估算输出中文字数（1 token ≈ 1.5 中文）"""
        return int(output_tokens * 1.5)


# 默认实例
default_token_policy = GenerationTokenPolicy(total_limit=8192)
