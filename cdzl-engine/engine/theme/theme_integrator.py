"""
ThemeIntegrator — 题材集成器

将题材 Agent 注入到生成管线的关键节点：
1. PipelineContext 中添加 genre_config 字段
2. _step_generate_prompt 中注入题材风格指南
3. _step_build_beat_contract 中调整节拍权重
4. _step_prose_compose 中应用题材风格规则
5. _step_quality_guardrails 中调整护栏权重
"""

from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

from .base_theme_agent import BaseThemeAgent
from .theme_registry import theme_registry

logger = logging.getLogger(__name__)


class ThemeIntegrator:
    """
    题材集成器

    负责将题材 Agent 的策略注入到写作管线的各个环节。
    在调用 StoryPipeline 之前，通过此类获取题材增强参数。
    """

    def __init__(self, theme_id: Optional[str] = None):
        """
        Args:
            theme_id: 题材 ID。如果为 None 或未注册，使用通用模式。
        """
        self.theme_id = theme_id
        self._agent: Optional[BaseThemeAgent] = None
        if theme_id:
            self._agent = theme_registry.get(theme_id)

    # ------------------------------------------------------------------
    # Prompt 增强
    # ------------------------------------------------------------------

    def enhance_system_prompt(self, base_system_prompt: str) -> str:
        """增强 system prompt，注入题材风格指南"""
        if not self._agent:
            return base_system_prompt

        enhancement = self._agent.get_system_prompt_enhancement()
        if enhancement:
            return f"{base_system_prompt}\n\n{enhancement}"
        return base_system_prompt

    def enhance_user_prompt(
        self, base_user_prompt: str, chapter_context: Dict[str, Any]
    ) -> str:
        """增强 user prompt，注入题材特定指令"""
        if not self._agent:
            return base_user_prompt

        enhancement = self._agent.get_user_prompt_enhancement(chapter_context)
        if enhancement:
            return f"{base_user_prompt}\n\n{enhancement}"
        return base_user_prompt

    # ------------------------------------------------------------------
    # 节拍合约增强
    # ------------------------------------------------------------------

    def get_beat_weights(self) -> Dict[str, float]:
        """获取题材调整后的节拍权重"""
        if not self._agent:
            return {}
        return self._agent.get_beat_preferences()

    # ------------------------------------------------------------------
    # 护栏调整
    # ------------------------------------------------------------------

    def get_guardrail_adjustments(self) -> Dict[str, float]:
        """获取护栏权重调整"""
        if not self._agent:
            return {}
        return self._agent.get_guardrail_adjustments()

    # ------------------------------------------------------------------
    # 风格规则
    # ------------------------------------------------------------------

    def get_prose_style_rules(self) -> List[str]:
        """获取题材散文风格规则"""
        if not self._agent:
            return []
        return self._agent.get_prose_style_rules()

    # ------------------------------------------------------------------
    # 词汇约束
    # ------------------------------------------------------------------

    def get_forbidden_words(self) -> List[str]:
        if not self._agent:
            return []
        return self._agent.get_forbidden_words()

    def get_encouraged_words(self) -> List[str]:
        if not self._agent:
            return []
        return self._agent.get_encouraged_words()

    # ------------------------------------------------------------------
    # 推荐参数
    # ------------------------------------------------------------------

    def get_recommended_temperature(self) -> float:
        if not self._agent:
            return 0.8
        return self._agent.get_recommended_temperature()

    def get_recommended_max_tokens(self) -> int:
        if not self._agent:
            return 4096
        return self._agent.get_recommended_max_tokens()

    # ------------------------------------------------------------------
    # 上下文构建
    # ------------------------------------------------------------------

    def build_genre_context(self) -> Dict[str, Any]:
        """构建题材上下文（注入到 PipelineContext）"""
        if not self._agent:
            return {
                "theme_id": "general",
                "theme_name": "通用",
                "style_guide": "",
                "tropes_description": "",
                "beat_weights": {},
                "guardrail_adjustments": {},
                "prose_style_rules": [],
                "forbidden_words": [],
                "encouraged_words": [],
                "recommended_temperature": 0.8,
                "recommended_max_tokens": 4096,
            }

        return {
            "theme_id": self._agent.get_theme_id(),
            "theme_name": self._agent.get_theme_name(),
            "style_guide": self._agent.get_system_prompt_enhancement(),
            "tropes_description": self._agent.get_tropes_description(),
            "beat_weights": self._agent.get_beat_preferences(),
            "guardrail_adjustments": self._agent.get_guardrail_adjustments(),
            "prose_style_rules": self._agent.get_prose_style_rules(),
            "forbidden_words": self._agent.get_forbidden_words(),
            "encouraged_words": self._agent.get_encouraged_words(),
            "recommended_temperature": self._agent.get_recommended_temperature(),
            "recommended_max_tokens": self._agent.get_recommended_max_tokens(),
        }

    @property
    def has_theme(self) -> bool:
        return self._agent is not None
