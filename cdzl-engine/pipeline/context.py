"""流水线上下文组装器——适配 ContextBuilder 为流水线步骤提供上下文"""

from __future__ import annotations

from typing import Any, Dict


class PipelineContextAssembler:
    """为不同流水线步骤筛选和适配上下文"""

    def __init__(self):
        self._context_builder = None

    def _get_builder(self):
        if self._context_builder is None:
            from ..core.context_builder import ContextBuilder
            self._context_builder = ContextBuilder()
        return self._context_builder

    def assemble_for_step(self, step_name: str, base_context: Any) -> Dict[str, Any]:
        """根据步骤需求筛选上下文"""
        if base_context is None:
            return {}

        # 尝试获取 full_context
        context_text = ""
        if hasattr(base_context, "full_context"):
            context_text = base_context.full_context
        elif isinstance(base_context, str):
            context_text = base_context
        elif isinstance(base_context, dict):
            context_text = base_context.get("full_context", str(base_context))

        result = {"raw": context_text}

        if step_name in ("compile_context", "generate_prompt"):
            result["full"] = context_text
        elif step_name == "build_beat_contract":
            result["summary"] = context_text[:2000]
        elif step_name == "invoke_llm":
            result["prompt_context"] = context_text[:4000]
        elif step_name == "quality_guardrails":
            result["check_context"] = context_text[:3000]
        else:
            result["basic"] = context_text[:1000]

        return result

    def assemble(self, novel_id: str, chapter_number: int, phase: Any, characters: Dict = None, ledger: Any = None) -> Any:
        """便捷方法：直接调用 ContextBuilder 组装"""
        builder = self._get_builder()
        return builder.assemble_context(
            novel_id=novel_id,
            chapter=chapter_number,
            token_budget=8000,
            phase=phase,
            characters=characters or {},
            ledger=ledger,
        )
