"""
Narrative Analysis Service
Provides pacing analysis, tension curve, beat extraction, style analysis, emotion detection.
All methods use LLM for analysis with structured JSON output.
"""
import json
import logging
import re
from typing import List, Optional, Dict, Any

from services.llm_service import llm_service

logger = logging.getLogger(__name__)


class NarrativeService:
    """Narrative analysis service using LLM."""

    async def analyze_pacing(
        self,
        chapter_text: str,
        model: Optional[str] = None,
    ) -> dict:
        """
        Analyze pacing of chapter text.
        Returns pacing breakdown: fast/medium/slow sections with positions.
        """
        # Split text into paragraphs for positional analysis
        paragraphs = [p.strip() for p in chapter_text.split("\n") if p.strip()]
        total_chars = sum(len(p) for p in paragraphs)

        system_prompt = (
            "你是一个专业的叙事节奏分析专家。你需要分析章节文本的节奏变化。"
            "将文本按照叙事节奏分为：快(fast)、中(medium)、慢(slow)三种类型。"
            "快节奏：动作密集、对话快速、情节推进迅速。"
            "中节奏：正常叙事推进，有描写有对话。"
            "慢节奏：详细描写、内心独白、背景交代。"
        )

        # Use a sample if text is too long
        sample_text = chapter_text[:8000] if len(chapter_text) > 8000 else chapter_text

        user_prompt = (
            f"请分析以下章节文本的叙事节奏，输出严格的JSON格式。\n\n"
            f"文本：\n{sample_text}\n\n"
            f"请按以下JSON结构输出（只输出JSON，不要其他文字）：\n"
            f'{{"overall_pacing": "medium", "sections": ['
            f'{{"type": "fast|medium|slow", "start_position": 0, "end_position": 500, "description": "简短描述", "word_count": 120, "intensity": 0.8}}, ...],'
            f'"pacing_distribution": {{"fast": 0.3, "medium": 0.5, "slow": 0.2}}, '
            f'"avg_sentence_length": 25, '
            f'"analysis": "整体节奏分析总结"}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.3,
            "maxTokens": 2048,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="narrative.analyze_pacing",
            input_params=input_params,
            model=model,
            response_format={"type": "json_object"},
        )

        try:
            parsed = json.loads(result["text"])
            parsed["_total_chars"] = total_chars
            parsed["_paragraph_count"] = len(paragraphs)
            return parsed
        except json.JSONDecodeError:
            logger.warning("Failed to parse pacing JSON, returning raw text")
            return {
                "overall_pacing": "unknown",
                "sections": [],
                "pacing_distribution": {"fast": 0, "medium": 1, "slow": 0},
                "analysis": result["text"],
                "_total_chars": total_chars,
                "_paragraph_count": len(paragraphs),
            }

    async def analyze_tension(
        self,
        chapter_text: str,
        chapter_number: Optional[int] = None,
        model: Optional[str] = None,
    ) -> dict:
        """
        Generate tension curve data for a chapter.
        Returns tension points that can be plotted as a curve.
        """
        sample_text = chapter_text[:8000] if len(chapter_text) > 8000 else chapter_text

        system_prompt = (
            "你是一个专业的叙事张力分析专家。你需要分析文本中的张力变化曲线。"
            "张力指读者感受到的紧张程度、冲突强度、情感投入度。"
            "将文本均匀分为10个段落，为每个段落评估0-10的张力值。"
        )

        ch_label = f"第{chapter_number}章" if chapter_number else "当前章节"

        user_prompt = (
            f"请分析以下文本的叙事张力曲线，输出严格的JSON格式。\n\n"
            f"章节：{ch_label}\n"
            f"文本：\n{sample_text}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"chapter": "{ch_label}", "tension_points": ['
            f'{{"position": 0.1, "tension": 3.5, "label": "开篇引入", "event": "描述关键事件"}}, ...'
            f'], '
            f'"peak_tension": 9.0, "peak_position": 0.7, '
            f'"avg_tension": 5.2, "tension_range": {{"min": 2.0, "max": 9.0}}, '
            f'"curve_type": "rising|falling|wave|flat|spike", '
            f'"analysis": "张力曲线总体分析"}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.3,
            "maxTokens": 2048,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="narrative.analyze_tension",
            input_params=input_params,
            model=model,
            response_format={"type": "json_object"},
        )

        try:
            return json.loads(result["text"])
        except json.JSONDecodeError:
            logger.warning("Failed to parse tension JSON, returning raw text")
            return {
                "chapter": ch_label,
                "tension_points": [],
                "peak_tension": 0,
                "analysis": result["text"],
            }

    async def extract_beats(
        self,
        chapter_text: str,
        model: Optional[str] = None,
    ) -> dict:
        """
        Extract narrative beats from chapter text.
        Beat types: hook, setup, conflict, rising_action, climax, resolution,
        cliffhanger, revelation, character_moment.
        """
        sample_text = chapter_text[:8000] if len(chapter_text) > 8000 else chapter_text

        system_prompt = (
            "你是一个专业的叙事节拍分析专家。你需要从章节文本中提取叙事节拍(beats)。"
            "节拍是叙事结构中的基本单元，每个节拍推动情节向前发展。"
            "节拍类型包括：\n"
            "- hook(钩子): 吸引读者的开头\n"
            "- setup(铺垫): 背景交代、环境描写、人物介绍\n"
            "- conflict(冲突): 人物之间或内心的冲突\n"
            "- rising_action(上升行动): 情节推进、紧张升级\n"
            "- climax(高潮): 情节最高潮\n"
            "- resolution(解决): 冲突解决、情节收束\n"
            "- cliffhanger(悬念): 章节末尾的悬念\n"
            "- revelation(揭示): 重要信息揭露\n"
            "- character_moment(人物时刻): 重要的人物情感/成长时刻"
        )

        user_prompt = (
            f"请从以下章节文本中提取叙事节拍，输出严格的JSON格式。\n\n"
            f"文本：\n{sample_text}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"beats": ['
            f'{{"type": "hook", "description": "节拍描述", "position_estimate": 0.05, '
            f'"characters_involved": ["角色名"], "emotional_tone": "好奇", '
            f'"importance": 0.8}}, ...'
            f'], '
            f'"beat_count": 10, '
            f'"dominant_beat_type": "rising_action", '
            f'"structure_summary": "叙事结构总结"}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.3,
            "maxTokens": 3072,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="narrative.extract_beats",
            input_params=input_params,
            model=model,
            response_format={"type": "json_object"},
        )

        try:
            return json.loads(result["text"])
        except json.JSONDecodeError:
            logger.warning("Failed to parse beats JSON, returning raw text")
            return {"beats": [], "beat_count": 0, "structure_summary": result["text"]}

    async def analyze_style(
        self,
        chapter_text: str,
        style_reference: Optional[str] = None,
        model: Optional[str] = None,
    ) -> dict:
        """
        Analyze writing style consistency.
        Compare chapter text with style reference, detect drift.
        """
        sample_text = chapter_text[:6000] if len(chapter_text) > 6000 else chapter_text

        system_prompt = (
            "你是一个专业的写作风格分析专家。你需要分析文本的写作风格特征，"
            "并与参考风格进行比较，检测风格漂移。"
            "分析维度包括：句式复杂度、词汇选择、修辞手法、叙述视角、语气语调、段落结构。"
        )

        ref_section = ""
        if style_reference:
            ref_sample = style_reference[:3000] if len(style_reference) > 3000 else style_reference
            ref_section = f"【参考风格文本】\n{ref_sample}\n\n"

        user_prompt = (
            f"请分析以下章节文本的写作风格，"
            f"{'并与参考风格进行对比' if style_reference else ''}，输出严格的JSON格式。\n\n"
            f"{ref_section}"
            f"【待分析文本】\n{sample_text}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"style_profile": {{'
            f'"sentence_complexity": "simple|moderate|complex", '
            f'"vocabulary_level": "basic|intermediate|advanced|literary", '
            f'"narrative_voice": "first_person|third_person_limited|third_person_omniscient", '
            f'"tone": "dark|light|neutral|humorous|serious|lyrical", '
            f'"paragraph_density": "sparse|moderate|dense", '
            f'"rhetoric_usage": "minimal|moderate|heavy"}}, '
            f'"consistency_score": 0.85, '
            f'"drift_detected": false, '
            f'"drift_details": [], '
            f'"recommendations": ["建议1", "建议2"], '
            f'"analysis": "风格分析总结"}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.3,
            "maxTokens": 2048,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="narrative.analyze_style",
            input_params=input_params,
            model=model,
            response_format={"type": "json_object"},
        )

        try:
            return json.loads(result["text"])
        except json.JSONDecodeError:
            logger.warning("Failed to parse style JSON, returning raw text")
            return {
                "style_profile": {},
                "consistency_score": 0,
                "drift_detected": False,
                "analysis": result["text"],
            }

    async def detect_emotion(
        self,
        chapter_text: str,
        model: Optional[str] = None,
    ) -> dict:
        """
        Detect emotional tone of text.
        Returns primary emotions, sentiment arc, and intensity.
        """
        sample_text = chapter_text[:6000] if len(chapter_text) > 6000 else chapter_text

        system_prompt = (
            "你是一个专业的情感分析专家。你需要检测文本的情感基调。"
            "情感类型包括：喜悦、悲伤、愤怒、恐惧、惊讶、厌恶、期待、焦虑、平静、好奇、"
            "紧张、感动、压抑、希望、绝望。"
            "同时分析情感强度(0-1)和情感变化趋势。"
        )

        user_prompt = (
            f"请分析以下文本的情感基调，输出严格的JSON格式。\n\n"
            f"文本：\n{sample_text}\n\n"
            f"请按以下JSON结构输出（只输出JSON）：\n"
            f'{{"primary_emotion": "紧张", '
            f'"emotion_distribution": {{"紧张": 0.4, "好奇": 0.3, "期待": 0.2, "焦虑": 0.1}}, '
            f'"intensity": 0.75, '
            f'"sentiment_score": -0.2, '
            f'"sentiment_label": "negative|neutral|positive", '
            f'"emotion_arc": ['
            f'{{"position": 0.1, "emotion": "平静", "intensity": 0.3}}, ...'
            f'], '
            f'"emotional_complexity": "simple|moderate|complex", '
            f'"analysis": "情感分析总结"}}'
        )

        input_params = {
            "systemPrompt": system_prompt,
            "userPrompt": user_prompt,
            "temperature": 0.3,
            "maxTokens": 2048,
            "responseFormat": {"type": "json_object"},
        }

        result = await llm_service.generate(
            prompt_node_key="narrative.detect_emotion",
            input_params=input_params,
            model=model,
            response_format={"type": "json_object"},
        )

        try:
            return json.loads(result["text"])
        except json.JSONDecodeError:
            logger.warning("Failed to parse emotion JSON, returning raw text")
            return {
                "primary_emotion": "unknown",
                "emotion_distribution": {},
                "intensity": 0,
                "analysis": result["text"],
            }


# Global singleton
narrative_service = NarrativeService()
