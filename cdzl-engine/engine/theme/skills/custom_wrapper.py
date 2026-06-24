"""
自定义包装器技能 — 为用户自定义题材/融合题材提供扩展机制

支持的场景：
- 用户自定义题材参数
- 多题材融合时的冲突处理
- 临时覆盖特定风格参数
"""
from typing import Any, Dict, List, Optional

from ..base_theme_agent import BaseThemeAgent, ThemeConfig


class CustomThemeWrapper:
    """自定义题材包装器：允许用户动态创建/修改题材配置"""

    @staticmethod
    def create_custom_theme(config_dict: Dict[str, Any]) -> BaseThemeAgent:
        """从字典创建自定义题材 Agent"""
        config = ThemeConfig(
            theme_id=config_dict.get("theme_id", "custom"),
            theme_name=config_dict.get("theme_name", "自定义"),
            theme_name_en=config_dict.get("theme_name_en", "Custom"),
            style_guide=config_dict.get("style_guide", ""),
            narrative_voice=config_dict.get("narrative_voice", "第三人称"),
            preferred_tone=config_dict.get("preferred_tone", "中性"),
            pace_preference=config_dict.get("pace_preference", "中速"),
            beat_weights=config_dict.get("beat_weights", {}),
            guardrail_adjustments=config_dict.get("guardrail_adjustments", {}),
            forbidden_words=config_dict.get("forbidden_words", []),
            encouraged_words=config_dict.get("encouraged_words", []),
            tropes=config_dict.get("tropes", []),
            must_have_elements=config_dict.get("must_have_elements", []),
            recommended_temperature=config_dict.get("recommended_temperature", 0.8),
            recommended_max_tokens=config_dict.get("recommended_max_tokens", 4096),
            metadata=config_dict.get("metadata", {}),
        )

        return _DynamicThemeAgent(config)

    @staticmethod
    def override_params(
        agent: BaseThemeAgent,
        overrides: Dict[str, Any],
    ) -> BaseThemeAgent:
        """在现有 Agent 基础上覆盖特定参数"""
        base_config = agent.config.to_dict()
        base_config.update(overrides)
        return CustomThemeWrapper.create_custom_theme(base_config)

    @staticmethod
    def merge_themes(
        agents: List[BaseThemeAgent],
        weights: Optional[List[float]] = None,
    ) -> Dict[str, Any]:
        """合并多个题材的参数（加权平均）"""
        if not agents:
            return {}

        n = len(agents)
        if weights is None:
            weights = [1.0 / n] * n

        # 归一化权重
        total = sum(weights)
        weights = [w / total for w in weights]

        # 合并 beat_weights
        merged_beats = {}
        for agent, weight in zip(agents, weights):
            for beat, w in agent.config.beat_weights.items():
                merged_beats[beat] = merged_beats.get(beat, 0) + w * weight

        # 合并 guardrail_adjustments
        merged_guardrails = {}
        for agent, weight in zip(agents, weights):
            for g, w in agent.config.guardrail_adjustments.items():
                merged_guardrails[g] = merged_guardrails.get(g, 0) + w * weight

        # 合并词汇（取并集）
        all_forbidden = set()
        all_encouraged = set()
        all_tropes = set()
        for agent in agents:
            all_forbidden.update(agent.config.forbidden_words)
            all_encouraged.update(agent.config.encouraged_words)
            all_tropes.update(agent.config.tropes)

        # 温度取加权平均
        merged_temp = sum(
            agent.config.recommended_temperature * w
            for agent, w in zip(agents, weights)
        )

        return {
            "theme_name": "融合题材",
            "beat_weights": merged_beats,
            "guardrail_adjustments": merged_guardrails,
            "forbidden_words": list(all_forbidden),
            "encouraged_words": list(all_encouraged),
            "tropes": list(all_tropes),
            "recommended_temperature": round(merged_temp, 2),
            "weights": weights,
        }


class _DynamicThemeAgent(BaseThemeAgent):
    """动态创建的题材 Agent（内部类）"""

    def __init__(self, config: ThemeConfig):
        super().__init__(config)

    def get_system_prompt_enhancement(self) -> str:
        return self.config.style_guide

    def get_user_prompt_enhancement(self, chapter_context: dict) -> str:
        tropes_text = "、".join(self.config.tropes[:5]) if self.config.tropes else "自由发挥"
        return (
            f"请以{self.config.theme_name}风格写作。"
            f"语调：{self.config.preferred_tone}。"
            f"节奏：{self.config.pace_preference}。"
            f"参考元素：{tropes_text}。"
        )


# 全局单例
custom_wrapper = CustomThemeWrapper()
