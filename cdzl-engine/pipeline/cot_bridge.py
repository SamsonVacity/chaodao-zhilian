"""
CoT Bridge — Chain-of-Thought 桥接

Bridges structured reasoning (Chain-of-Thought) into the generation pipeline.
Ensures LLM outputs maintain logical coherence via stepwise reasoning.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional


@dataclass
class CoTStep:
    """A single CoT reasoning step"""
    step_label: str
    instruction: str
    expected_output: str = ""
    context_keys: List[str] = field(default_factory=list)


@dataclass
class CoTPrompt:
    """Assembled CoT prompt"""
    system_prompt: str
    steps: List[CoTStep]
    final_instruction: str


class CoTBridge:
    """Builds Chain-of-Thought prompts for the generation pipeline"""

    # Pre-built CoT templates for common tasks
    _CHAPTER_TEMPLATE: List[CoTStep] = [
        CoTStep(
            step_label="分析前情",
            instruction="基于提供的上下文，总结上一章的关键事件和当前的故事状态。",
            context_keys=["t0", "t1"],
        ),
        CoTStep(
            step_label="确定角色动机",
            instruction="分析每个主要角色在本章中的目标和动机。",
            context_keys=["t2"],
        ),
        CoTStep(
            step_label="规划情节走向",
            instruction="基于节拍合约，规划本章的情节发展路径。",
            context_keys=[],
        ),
        CoTStep(
            step_label="考虑伏笔",
            instruction="检查哪些伏笔需要在本章铺设或回收。",
            context_keys=["t3"],
        ),
        CoTStep(
            step_label="写作策略",
            instruction="确定本章的写作策略：叙事视角、节奏控制、重点场景。",
            context_keys=[],
        ),
    ]

    _SCENE_TEMPLATE: List[CoTStep] = [
        CoTStep(
            step_label="场景设定",
            instruction="描述场景的时间、地点、氛围。",
        ),
        CoTStep(
            step_label="角色入场",
            instruction="确定哪些角色在场，他们的状态和关系。",
        ),
        CoTStep(
            step_label="冲突展开",
            instruction="场景的核心冲突或互动是什么？",
        ),
        CoTStep(
            step_label="场景收束",
            instruction="场景如何结束？产生了什么变化？",
        ),
    ]

    def build_chapter_cot(
        self,
        beat_contract,
        theme_context: Dict[str, Any] = None,
    ) -> CoTPrompt:
        """Build CoT prompt for chapter generation"""
        theme_context = theme_context or {}
        theme_name = theme_context.get("theme_name", "")

        system_prompt = (
            f"你是一位专业的{theme_name}小说作家。在开始写作之前，请先逐步分析以下要点。"
            if theme_name
            else "你是一位专业小说作家。在开始写作之前，请先逐步分析以下要点。"
        )

        return CoTPrompt(
            system_prompt=system_prompt,
            steps=list(self._CHAPTER_TEMPLATE),
            final_instruction="现在，基于以上分析，开始撰写本章内容。",
        )

    def build_scene_cot(self) -> CoTPrompt:
        """Build CoT prompt for scene generation"""
        return CoTPrompt(
            system_prompt="分析场景要素后开始写作。",
            steps=list(self._SCENE_TEMPLATE),
            final_instruction="现在撰写该场景。",
        )

    def build_custom_cot(
        self,
        steps: List[CoTStep],
        system_prompt: str = "",
        final_instruction: str = "",
    ) -> CoTPrompt:
        """Build custom CoT prompt"""
        return CoTPrompt(
            system_prompt=system_prompt or "逐步分析后给出最终答案。",
            steps=steps,
            final_instruction=final_instruction or "现在给出最终答案。",
        )

    def render(self, cot: CoTPrompt) -> str:
        """Render a CoT prompt into a user prompt string"""
        parts = [cot.system_prompt, ""]
        for i, step in enumerate(cot.steps, 1):
            parts.append(f"## 步骤 {i}: {step.step_label}")
            parts.append(step.instruction)
            parts.append("")
        parts.append(cot.final_instruction)
        return "\n".join(parts)

    def render_interleaved(
        self, cot: CoTPrompt, context: Dict[str, str]
    ) -> List[Dict[str, str]]:
        """
        Render CoT as interleaved messages (for multi-turn)
        Returns list of {step_label, content} dicts
        """
        result = []
        for step in cot.steps:
            instruction = step.instruction
            # Inject context
            for key in step.context_keys:
                if key in context and context[key]:
                    instruction += f"\n\n上下文信息：\n{context[key]}"
            result.append({"step_label": step.step_label, "content": instruction})
        result.append({"step_label": "最终", "content": cot.final_instruction})
        return result
