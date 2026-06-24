"""
FusionConfig — 多题材融合配置

支持同时使用多个题材元素（如"都市+悬疑"、"武侠+奇幻"），
定义题材间的权重分配和融合策略。
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

from .theme_registry import theme_registry


@dataclass
class FusionConfig:
    """多题材融合配置"""

    # 主题材（权重最大）
    primary_theme_id: str
    primary_weight: float = 0.6

    # 副题材列表
    secondary_themes: List[Dict[str, Any]] = field(default_factory=list)
    # 每项格式: {"theme_id": "mystery", "weight": 0.3, "aspects": ["pacing", "tone"]}

    # 融合策略
    fusion_strategy: str = "weighted"  # weighted / layered / alternating
    # - weighted: 按权重混合所有题材特征
    # - layered: 主题材为基底，副题材叠加特定方面
    # - alternating: 不同章节切换不同题材风格

    # 冲突解决
    conflict_resolution: str = "primary_wins"  # primary_wins / merge / skip

    # 自定义规则
    custom_rules: List[str] = field(default_factory=list)

    def get_effective_beat_weights(self) -> Dict[str, float]:
        """计算融合后的节拍权重"""
        primary_agent = theme_registry.get(self.primary_theme_id)
        if not primary_agent:
            return {}

        weights = dict(primary_agent.get_beat_preferences())
        # 按主权重缩放
        for k in weights:
            weights[k] *= self.primary_weight

        # 叠加副题材权重
        for secondary in self.secondary_themes:
            agent = theme_registry.get(secondary.get("theme_id", ""))
            if not agent:
                continue
            sw = secondary.get("weight", 0.0)
            for k, v in agent.get_beat_preferences().items():
                if k in weights:
                    weights[k] += v * sw
                else:
                    weights[k] = v * sw

        return weights

    def get_effective_guardrail_adjustments(self) -> Dict[str, float]:
        """计算融合后的护栏调整"""
        primary_agent = theme_registry.get(self.primary_theme_id)
        if not primary_agent:
            return {}

        adjustments = dict(primary_agent.get_guardrail_adjustments())

        for secondary in self.secondary_themes:
            agent = theme_registry.get(secondary.get("theme_id", ""))
            if not agent:
                continue
            for k, v in agent.get_guardrail_adjustments().items():
                adjustments[k] = adjustments.get(k, 0.0) + v * secondary.get("weight", 0.0)

        return adjustments

    def to_dict(self) -> Dict[str, Any]:
        return {
            "primary_theme_id": self.primary_theme_id,
            "primary_weight": self.primary_weight,
            "secondary_themes": self.secondary_themes,
            "fusion_strategy": self.fusion_strategy,
            "conflict_resolution": self.conflict_resolution,
            "custom_rules": self.custom_rules,
        }


def create_fusion_config(
    primary: str,
    secondaries: Optional[List[tuple]] = None,
    strategy: str = "weighted",
) -> FusionConfig:
    """
    快速创建融合配置

    Args:
        primary: 主题材 ID
        secondaries: 副题材列表，如 [("mystery", 0.3), ("romance", 0.1)]
        strategy: 融合策略

    Returns:
        FusionConfig 实例
    """
    sec_list = []
    if secondaries:
        total_sec_weight = sum(w for _, w in secondaries)
        primary_weight = max(0.3, 1.0 - total_sec_weight)
        for tid, weight in secondaries:
            sec_list.append({"theme_id": tid, "weight": weight})
    else:
        primary_weight = 1.0

    return FusionConfig(
        primary_theme_id=primary,
        primary_weight=primary_weight,
        secondary_themes=sec_list,
        fusion_strategy=strategy,
    )
