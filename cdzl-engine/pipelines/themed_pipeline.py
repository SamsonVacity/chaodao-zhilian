"""
Themed Pipeline — 通用题材管线

根据题材配置动态组装生成步骤的管线，支持：
- 题材特定的 System Prompt
- 题材节拍权重
- 题材护栏调整
- 题材专属技能注入（战斗编排/修炼体系/推理逻辑/情感节奏）
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

from engine.theme.theme_integrator import ThemeIntegrator
from pipeline.base import StoryPipeline, PipelineContext
from pipeline.beat_contracts import BeatContractBuilder
from pipeline.generation_prompt_builder import GenerationPromptBuilder


@dataclass
class ThemedPipelineConfig:
    """题材管线配置"""
    theme_id: str = "general"
    enable_skills: bool = True
    enable_tropes: bool = True
    enable_style_rules: bool = True
    override_temperature: Optional[float] = None
    override_max_tokens: Optional[int] = None
    skill_names: List[str] = field(default_factory=list)  # 要启用的技能


class ThemedPipeline:
    """通用题材管线——在 StoryPipeline 基础上注入题材逻辑"""

    def __init__(self, config: ThemedPipelineConfig):
        self._config = config
        self._integrator = ThemeIntegrator(config.theme_id)
        self._genre_context: Dict[str, Any] = {}

    @property
    def has_theme(self) -> bool:
        return self._integrator.has_theme

    @property
    def theme_name(self) -> str:
        return self._genre_context.get("theme_name", "通用")

    def initialize(self) -> Dict[str, Any]:
        """
        初始化题材管线，加载题材上下文

        Returns:
            题材上下文字典
        """
        # 构建基础题材上下文
        self._genre_context = self._integrator.build_genre_context()

        # 应用配置覆盖
        if self._config.override_temperature is not None:
            self._genre_context["recommended_temperature"] = self._config.override_temperature
        if self._config.override_max_tokens is not None:
            self._genre_context["recommended_max_tokens"] = self._config.override_max_tokens

        # 加载指定技能
        if self._config.enable_skills and self._config.skill_names:
            self._genre_context["_active_skills"] = self._load_skills(self._config.skill_names)

        return self._genre_context

    def _load_skills(self, skill_names: List[str]) -> Dict[str, Any]:
        """加载题材技能"""
        from engine.theme.skills import (
            CombatChoreographySkill,
            CultivationSystemSkill,
            DeductionLogicSkill,
            EmotionRhythmSkill,
            CustomThemeWrapper,
        )

        skill_map = {
            "combat_choreography": CombatChoreographySkill,
            "cultivation_system": CultivationSystemSkill,
            "deduction_logic": DeductionLogicSkill,
            "emotion_rhythm": EmotionRhythmSkill,
            "custom_wrapper": CustomThemeWrapper,
        }

        skills: Dict[str, Any] = {}
        for name in skill_names:
            if name in skill_map:
                skills[name] = skill_map[name]()

        return skills

    def build_beat_contract(
        self,
        novel_id: str,
        chapter_number: int,
        phase: str,
        budget: Dict[str, Any],
        foreshadows: List[Dict] = None,
        emotion_ledger: Any = None,
    ):
        """构建题材敏感的节拍合约"""
        builder = BeatContractBuilder()
        beat_weights = self._genre_context.get("beat_weights", {})
        return builder.build(
            novel_id=novel_id,
            chapter_number=chapter_number,
            phase=phase,
            budget=budget,
            foreshadows=foreshadows,
            emotion_ledger=emotion_ledger,
            beat_weights=beat_weights,
        )

    def build_generation_prompt(
        self,
        beat_contract,
        assembled_context: Dict[str, str],
        chapter_number: int,
        word_budget: int = 3000,
    ):
        """构建题材增强的生成 Prompt"""
        prompt_builder = GenerationPromptBuilder()
        return prompt_builder.build(
            genre_context=self._genre_context,
            beat_contract=beat_contract,
            assembled_context=assembled_context,
            chapter_number=chapter_number,
            word_budget=word_budget,
        )

    def get_system_prompt(self) -> str:
        """获取题材增强的 System Prompt"""
        style_guide = self._genre_context.get("style_guide", "")
        theme_name = self._genre_context.get("theme_name", "通用")
        return f"你是一位专业的{theme_name}小说作家。\n{style_guide}"

    def get_recommended_params(self) -> Dict[str, Any]:
        """获取题材推荐的 LLM 参数"""
        return {
            "temperature": self._genre_context.get("recommended_temperature", 0.8),
            "max_tokens": self._genre_context.get("recommended_max_tokens", 4096),
            "beat_weights": self._genre_context.get("beat_weights", {}),
            "guardrail_adjustments": self._genre_context.get("guardrail_adjustments", {}),
        }

    def apply_skills_to_text(self, text: str, context: Dict[str, Any] = None) -> str:
        """
        对生成文本应用已加载的技能

        Args:
            text: 原始文本
            context: 上下文信息
        Returns:
            技能处理后的文本
        """
        context = context or {}
        skills = self._genre_context.get("_active_skills", {})

        result = text
        for skill_name, skill_instance in skills.items():
            try:
                if hasattr(skill_instance, "apply_to_text"):
                    result = skill_instance.apply_to_text(result, context)
            except Exception:
                pass

        return result
