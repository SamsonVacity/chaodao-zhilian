"""
BaseThemeAgent — 题材 Agent 抽象基类

每种题材 Agent 继承此类，实现题材特定的写作策略。
题材 Agent 在生成管线的关键节点注入题材特定的行为：
1. 节拍合约构建 — 调整节拍类型和权重
2. Prompt 增强 — 注入题材风格指南
3. 护栏权重调整 — 不同题材有不同的质检侧重
4. 散文润色偏好 — 题材特定的语言风格
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional


@dataclass
class ThemeConfig:
    """题材配置"""

    # 基本标识
    theme_id: str                    # 如 "wuxia", "urban", "fantasy"
    theme_name: str                  # 如 "武侠", "都市", "奇幻"
    theme_name_en: str = ""          # 英文名

    # 风格指南
    style_guide: str = ""            # 核心写作风格描述
    narrative_voice: str = "第三人称"  # 叙事人称
    preferred_tone: str = "严肃"      # 偏好语调
    pace_preference: str = "中速"     # 节奏偏好

    # 节拍偏好（权重分配）
    beat_weights: Dict[str, float] = field(default_factory=lambda: {
        "OPENING_HOOK": 1.0,
        "CONFLICT_ESCALATION": 1.0,
        "REVELATION": 1.0,
        "CHARACTER_MOMENT": 1.0,
        "CLIFFHANGER": 1.0,
        "RESOLUTION": 1.0,
        "TRANSITION": 1.0,
        "ATMOSPHERE": 1.0,
        "ACTION_SEQUENCE": 1.0,
    })

    # 护栏权重调整（相对于默认权重 ±）
    guardrail_adjustments: Dict[str, float] = field(default_factory=dict)

    # 词汇约束
    forbidden_words: List[str] = field(default_factory=list)
    encouraged_words: List[str] = field(default_factory=list)

    # 经典元素/桥段
    tropes: List[str] = field(default_factory=list)
    must_have_elements: List[str] = field(default_factory=list)

    # 推荐配置
    recommended_temperature: float = 0.8
    recommended_max_tokens: int = 4096

    # 元数据
    metadata: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "theme_id": self.theme_id,
            "theme_name": self.theme_name,
            "theme_name_en": self.theme_name_en,
            "style_guide": self.style_guide,
            "narrative_voice": self.narrative_voice,
            "preferred_tone": self.preferred_tone,
            "pace_preference": self.pace_preference,
            "beat_weights": self.beat_weights,
            "guardrail_adjustments": self.guardrail_adjustments,
            "forbidden_words": self.forbidden_words,
            "encouraged_words": self.encouraged_words,
            "tropes": self.tropes,
            "must_have_elements": self.must_have_elements,
            "metadata": self.metadata,
        }


class BaseThemeAgent(ABC):
    """题材 Agent 抽象基类"""

    def __init__(self, config: ThemeConfig):
        self.config = config

    # ------------------------------------------------------------------
    # 必须实现的方法
    # ------------------------------------------------------------------

    @abstractmethod
    def get_system_prompt_enhancement(self) -> str:
        """
        返回注入到 system prompt 的题材风格指南。

        这个方法返回的文本会被追加到 LLM 调用的 system prompt 中，
        指导模型以该题材特有的风格写作。
        """
        ...

    @abstractmethod
    def get_user_prompt_enhancement(self, chapter_context: Dict[str, Any]) -> str:
        """
        返回注入到 user prompt 的题材特定指令。

        Args:
            chapter_context: 章节上下文（章节号、大纲、人物等）

        Returns:
            追加到 user prompt 的题材指令文本
        """
        ...

    # ------------------------------------------------------------------
    # 可选重写的方法
    # ------------------------------------------------------------------

    def get_beat_preferences(self) -> Dict[str, float]:
        """获取节拍权重偏好（相对于默认权重）"""
        return self.config.beat_weights

    def get_guardrail_adjustments(self) -> Dict[str, float]:
        """获取护栏权重调整"""
        return self.config.guardrail_adjustments

    def get_prose_style_rules(self) -> List[str]:
        """获取散文风格规则"""
        return [
            f"叙事人称：{self.config.narrative_voice}",
            f"偏好语调：{self.config.preferred_tone}",
            f"节奏偏好：{self.config.pace_preference}",
        ]

    def get_forbidden_words(self) -> List[str]:
        """获取禁用词列表"""
        return self.config.forbidden_words

    def get_encouraged_words(self) -> List[str]:
        """获取鼓励使用的词汇"""
        return self.config.encouraged_words

    def get_tropes_description(self) -> str:
        """获取题材桥段描述文本"""
        if not self.config.tropes:
            return ""
        tropes_text = "\n".join(f"- {t}" for t in self.config.tropes)
        return f"## {self.config.theme_name}经典元素\n{tropes_text}"

    def get_must_have_elements(self) -> List[str]:
        """获取必须包含的元素"""
        return self.config.must_have_elements

    def get_recommended_temperature(self) -> float:
        """获取推荐温度"""
        return self.config.recommended_temperature

    def get_recommended_max_tokens(self) -> int:
        """获取推荐最大 token 数"""
        return self.config.recommended_max_tokens

    # ------------------------------------------------------------------
    # 工具方法
    # ------------------------------------------------------------------

    def get_theme_id(self) -> str:
        return self.config.theme_id

    def get_theme_name(self) -> str:
        return self.config.theme_name

    def to_dict(self) -> Dict[str, Any]:
        return {
            "theme_id": self.config.theme_id,
            "theme_name": self.config.theme_name,
            "config": self.config.to_dict(),
        }
