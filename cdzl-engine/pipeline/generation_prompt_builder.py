"""
Generation Prompt Builder — 独立 Prompt 构建器

负责根据管线上下文组装最终的 LLM 写作提示词，
支持题材 System Prompt 增强、节拍合约注入、上下文分层注入。
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

from .beat_contracts import BeatContract


@dataclass
class PromptAssembly:
    """组装后的 Prompt"""
    system_prompt: str
    user_prompt: str
    temperature: float = 0.8
    max_tokens: int = 4096


class GenerationPromptBuilder:
    """独立 Prompt 构建器"""

    # 上下文标记
    _SEPARATOR = "\n\n---\n\n"

    def build(
        self,
        genre_context: Dict[str, Any],
        beat_contract: BeatContract,
        assembled_context: Dict[str, str],
        chapter_number: int,
        word_budget: int = 3000,
    ) -> PromptAssembly:
        """
        构建完整的生成 Prompt

        Args:
            genre_context: 题材上下文（含 style_guide, beat_weights, tropes_description）
            beat_contract: 节拍合约
            assembled_context: 组装的 T0/T1/T2/T3 上下文
            chapter_number: 章节号
            word_budget: 字数预算
        """
        # System Prompt
        system_prompt = self._build_system_prompt(genre_context)

        # User Prompt
        user_prompt = self._build_user_prompt(
            genre_context=genre_context,
            beat_contract=beat_contract,
            assembled_context=assembled_context,
            chapter_number=chapter_number,
            word_budget=word_budget,
        )

        # 题材推荐参数
        temperature = genre_context.get("recommended_temperature", 0.8)
        max_tokens = genre_context.get("recommended_max_tokens", 4096)

        return PromptAssembly(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=temperature,
            max_tokens=max_tokens,
        )

    def _build_system_prompt(self, genre_context: Dict[str, Any]) -> str:
        """构建题材增强的 System Prompt"""
        theme_name = genre_context.get("theme_name", "通用")
        style_guide = genre_context.get("style_guide", "")
        tropes_desc = genre_context.get("tropes_description", "")
        prose_rules = genre_context.get("prose_style_rules", [])
        forbidden_words = genre_context.get("forbidden_words", [])
        encouraged_words = genre_context.get("encouraged_words", [])

        parts = [f"你是一位专业的{theme_name}小说作家。"]
        if style_guide:
            parts.append(f"\n## 写作风格\n{style_guide}")
        if tropes_desc:
            parts.append(f"\n## 题材套路\n{tropes_desc}")
        if prose_rules:
            parts.append("\n## 散文规则\n" + "\n".join(f"- {r}" for r in prose_rules))
        if forbidden_words:
            parts.append("\n## 禁用词汇\n" + "、".join(forbidden_words))
        if encouraged_words:
            parts.append("\n## 鼓励使用词汇\n" + "、".join(encouraged_words))

        return "\n".join(parts)

    def _build_user_prompt(
        self,
        genre_context: Dict[str, Any],
        beat_contract: BeatContract,
        assembled_context: Dict[str, str],
        chapter_number: int,
        word_budget: int,
    ) -> str:
        """构建分层的 User Prompt"""
        parts: List[str] = []

        # 1. 任务描述
        parts.append(
            f"请撰写第 {chapter_number} 章的内容，"
            f"目标字数 {word_budget} 字左右。"
        )
        parts.append(f"当前阶段：{self._translate_phase(beat_contract.phase)}")

        # 2. 节拍指导
        if beat_contract.beats:
            parts.append("\n## 本章节拍")
            for beat in beat_contract.beats:
                parts.append(
                    f"- [{beat.beat_type.value}]({beat.word_budget}字) {beat.description or ''}"
                )

        # 3. 上下文信息（T0-T3 分层）
        t0 = assembled_context.get("t0", "")
        t1 = assembled_context.get("t1", "")
        t2 = assembled_context.get("t2", "")
        t3 = assembled_context.get("t3", "")

        context_blocks: List[str] = []
        if t0:
            context_blocks.append(f"## 故事概述\n{t0}")
        if t1:
            context_blocks.append(f"## 近期事件\n{t1}")
        if t2:
            context_blocks.append(f"## 角色状态\n{t2}")
        if t3:
            context_blocks.append(f"## 伏笔清单\n{t3}")

        if context_blocks:
            parts.append("\n" + self._SEPARATOR.join(context_blocks))

        # 4. 题材特定的写作要求
        beat_weights = genre_context.get("beat_weights", {})
        if beat_weights:
            # 提示重点强化的节拍
            boosted = [k for k, v in beat_weights.items() if v > 1.2]
            if boosted:
                parts.append(
                    f"\n{beat_contract.phase}阶段重点强化：{'、'.join(boosted)}"
                )

        # 5. 输出要求
        parts.append("\n直接输出章节正文，不需要标题和额外说明。")

        return self._SEPARATOR.join(parts) if len(parts) > 1 else parts[0]

    @staticmethod
    def _translate_phase(phase: str) -> str:
        """翻译阶段名称"""
        phase_map = {
            "opening": "开篇/引入",
            "development": "发展/推进",
            "climax": "高潮/转折",
            "resolution": "收尾/过渡",
        }
        return phase_map.get(phase, phase)
