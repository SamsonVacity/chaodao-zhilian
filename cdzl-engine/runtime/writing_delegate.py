"""WritingDelegate — LLM 写作交互委托"""

from __future__ import annotations

from typing import Any, Dict


class WritingDelegate:
    """处理 LLM 写作相关的所有交互"""

    def __init__(self):
        pass

    async def generate_chapter(self, context: Any, beat_contract: Any) -> str:
        """生成章节文本"""
        from ..pipeline.beat_contracts import beat_to_prompt_fragment
        from ..services.llm_service import llm_service

        beats_text = beat_to_prompt_fragment(beat_contract) if beat_contract else ""

        chapter_num = getattr(context, 'chapter_number', '?') if context else '?'
        phase = getattr(context, 'phase', 'development') if context else 'development'

        context_text = ""
        if context:
            if hasattr(context, 'assembled_context') and context.assembled_context:
                ac = context.assembled_context
                context_text = ac.full_context if hasattr(ac, 'full_context') else str(ac)[:4000]
            elif hasattr(context, 'to_dict'):
                context_text = str(context.to_dict())[:4000]

        prompt = f"""你是一位专业的中文小说作家。请撰写第{chapter_num}章。

【写作阶段】{phase}

【节拍指导】
{beats_text}

【上下文参考】
{context_text[:3000]}

请用中文撰写，注重场景描写、人物对话和情节推进。"""
        return await llm_service.generate_raw(
            prompt=prompt,
            system_prompt="你是一位专业的中文小说作家，擅长情节构建和人物塑造。",
            temperature=0.8,
            max_tokens=6000,
        )

    async def rewrite_section(self, chapter_text: str, section_marker: str, instruction: str) -> str:
        """重写特定段落"""
        from ..services.llm_service import llm_service

        prompt = f"""请根据以下指令修改小说片段。

【修改指令】
{instruction}

【标记位置】{section_marker}

【原始文本】
{chapter_text}

请只输出修改后的完整文本。"""

        return await llm_service.generate_raw(
            prompt=prompt,
            system_prompt="你是一位专业的中文小说编辑。",
            temperature=0.6,
            max_tokens=4000,
        )

    async def expand_scene(self, scene_description: str, word_count: int) -> str:
        """扩展场景"""
        from ..services.llm_service import llm_service

        prompt = f"""请将以下场景概要扩展为约{word_count}字的详细叙事：

{scene_description}

请注重细节描写、人物对话和氛围渲染。"""

        return await llm_service.generate_raw(
            prompt=prompt,
            system_prompt="你是一位专业的中文小说作家。",
            temperature=0.8,
            max_tokens=word_count * 2,
        )
