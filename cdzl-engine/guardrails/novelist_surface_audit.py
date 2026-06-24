"""
Novelist Surface Audit Guardrail — 表面质检护栏

检测小说文本中的表面质量问题：
- 重复段落/句子
- 人称代词滥用
- 对话标签单一化
- 分段异常（过长或过短）
- 标点符号异常

权重：10%，与《小说创作方法论》对齐
"""
from __future__ import annotations

import re
from collections import Counter
from typing import Any, Dict, List, Optional

from .base import BaseGuardrail, GuardrailResult


class NovelistSurfaceAuditGuardrail(BaseGuardrail):
    """表面质量审查——检测文本表层的写作规范问题"""

    name = "novelist_surface_audit"
    weight = 0.10

    # 人称代词
    _PRONOUNS: List[str] = ["他", "她", "它"]

    # 常见对话标签
    _DIALOGUE_TAGS: List[str] = [
        "说", "道", "问道", "回答", "答道", "喊道", "叫道",
        "低声道", "轻声道", "冷声道", "笑道", "叹道", "怒道",
    ]

    # 分段异常阈值
    _PARAGRAPH_MIN_CHARS: int = 20
    _PARAGRAPH_MAX_CHARS: int = 1200

    async def check(
        self,
        text: str,
        context: Optional[Dict[str, Any]] = None,
    ) -> GuardrailResult:
        issues: List[str] = []
        suggestions: List[str] = []
        score = 100.0
        details: Dict[str, Any] = {}

        if not text or len(text) < 100:
            return self._result(100.0, [], [], {"skipped": "text too short"})

        # 1. 重复段落检测
        sentences = self._split_sentences(text)
        repeat_score, repeat_issues, repeat_suggestions = self._check_repetition(sentences)
        score -= repeat_score
        issues.extend(repeat_issues)
        suggestions.extend(repeat_suggestions)
        details["sentence_count"] = len(sentences)

        # 2. 人称代词密度
        pronoun_score, pronoun_issues, pronoun_suggestions = self._check_pronoun_density(text, sentences)
        score -= pronoun_score
        issues.extend(pronoun_issues)
        suggestions.extend(pronoun_suggestions)

        # 3. 对话标签单一化
        dialogue_score, dialogue_issues, dialogue_suggestions = self._check_dialogue_tags(text)
        score -= dialogue_score
        issues.extend(dialogue_issues)
        suggestions.extend(dialogue_suggestions)

        # 4. 分段异常
        para_score, para_issues, para_suggestions = self._check_paragraphs(text)
        score -= para_score
        issues.extend(para_issues)
        suggestions.extend(para_suggestions)

        # 5. 标点异常
        punct_score, punct_issues, punct_suggestions = self._check_punctuation(text)
        score -= punct_score
        issues.extend(punct_issues)
        suggestions.extend(punct_suggestions)

        return self._result(max(0, score), issues, suggestions, details)

    def _split_sentences(self, text: str) -> List[str]:
        """分句"""
        raw = re.split(r"[。！？!?\n]+", text)
        return [s.strip() for s in raw if len(s.strip()) >= 5]

    def _check_repetition(
        self, sentences: List[str]
    ) -> tuple:
        """检测重复句子"""
        issues: List[str] = []
        suggestions: List[str] = []
        score_deduction = 0.0

        if len(sentences) < 3:
            return 0.0, [], []

        # 检测完全相同的句子
        counter = Counter(sentences)
        duplicates = {s: c for s, c in counter.items() if c >= 2}
        total_dup = sum(duplicates.values())

        if total_dup > 0:
            deduction = min(20, total_dup * 3)
            score_deduction += deduction
            dup_preview = list(duplicates.keys())[:3]
            issues.append(
                f"检测到 {total_dup} 处重复句子（完全重复 {len(duplicates)} 个不同句子），"
                f"扣 {deduction:.0f} 分"
            )
            suggestions.append(
                f"以下句子出现多次: {'; '.join(dup_preview[:2])}... "
                "请替换为不同的表达方式或删除重复内容。"
            )

        # 检测相似句子（编辑距离/公共子串 ≥80% 相似度）
        similar_pairs = 0
        for i in range(len(sentences)):
            for j in range(i + 1, min(i + 5, len(sentences))):
                if self._similarity(sentences[i], sentences[j]) >= 0.75:
                    similar_pairs += 1

        if similar_pairs > 2:
            deduction = min(15, similar_pairs * 2)
            score_deduction += deduction
            issues.append(f"检测到 {similar_pairs} 对高度相似的句子，扣 {deduction:.0f} 分")
            suggestions.append("相似句子过多，建议变化句式结构，丰富表达方式。")

        return score_deduction, issues, suggestions

    def _similarity(self, a: str, b: str) -> float:
        """简单 Jaccard 相似度"""
        set_a, set_b = set(a), set(b)
        union = len(set_a | set_b)
        if union == 0:
            return 0.0
        return len(set_a & set_b) / union

    def _check_pronoun_density(
        self, text: str, sentences: List[str]
    ) -> tuple:
        """检测人称代词密度"""
        issues: List[str] = []
        suggestions: List[str] = []
        score_deduction = 0.0

        text_len = len(text)
        pronoun_count = sum(text.count(p) for p in self._PRONOUNS)
        density = pronoun_count / max(1, text_len) * 100  # 每百字

        if density > 6.0:
            deduction = min(15, int(density - 5) * 2)
            score_deduction += deduction
            issues.append(
                f"人称代词密度过高（{density:.1f}/百字，共{pronoun_count}次），"
                f"扣 {deduction:.0f} 分"
            )
            suggestions.append(
                "减少「他/她」的重复使用：可以用角色名字、身份称谓、动作描写替代代词。"
            )

        # 检查连续多句以代词开头
        pronoun_starts = sum(
            1 for s in sentences if s[:1] in self._PRONOUNS
        )
        if len(sentences) >= 8 and pronoun_starts / len(sentences) > 0.4:
            score_deduction += 5
            issues.append("过多句子以人称代词开头，句式单调")
            suggestions.append("变换句子主语，增加场景描写、动作描写作为句首。")

        return score_deduction, issues, suggestions

    def _check_dialogue_tags(self, text: str) -> tuple:
        """检测对话标签是否单一"""
        issues: List[str] = []
        suggestions: List[str] = []
        score_deduction = 0.0

        # 统计对话标签
        tag_counts = Counter()
        for tag in self._DIALOGUE_TAGS:
            count = text.count(tag)
            if count > 0:
                tag_counts[tag] = count

        total_tags = sum(tag_counts.values())
        if total_tags == 0:
            return 0.0, [], []

        # 如果 80% 以上的对话标签都是同一个，视为单一
        if tag_counts:
            top_tag, top_count = tag_counts.most_common(1)[0]
            if top_count / total_tags > 0.8 and total_tags >= 5:
                deduction = 10
                score_deduction += deduction
                issues.append(
                    f"对话标签过于单一：'{top_tag}' 占 {top_count}/{total_tags}，"
                    f"扣 {deduction} 分"
                )
                suggestions.append(
                    "丰富对话标签：可以加入动作描写代替「XX说」，"
                    "如「他放下茶杯」「她转头看向窗外」等。"
                )

        return score_deduction, issues, suggestions

    def _check_paragraphs(self, text: str) -> tuple:
        """检测分段是否合理"""
        issues: List[str] = []
        suggestions: List[str] = []
        score_deduction = 0.0

        paragraphs = [p.strip() for p in text.split("\n") if p.strip()]

        if not paragraphs:
            return 0.0, [], []

        too_short = sum(1 for p in paragraphs if len(p) < self._PARAGRAPH_MIN_CHARS)
        too_long = sum(1 for p in paragraphs if len(p) > self._PARAGRAPH_MAX_CHARS)

        if len(paragraphs) >= 5 and too_short / len(paragraphs) > 0.5:
            deduction = min(10, too_short * 2)
            score_deduction += deduction
            issues.append(f"过半段落过短（<{self._PARAGRAPH_MIN_CHARS}字），扣 {deduction:.0f} 分")
            suggestions.append("过短的段落过多，建议合并相关内容，避免一二百字即分段。")

        if too_long > 0:
            deduction = min(10, too_long * 3)
            score_deduction += deduction
            issues.append(f"{too_long} 个段落过长（>{self._PARAGRAPH_MAX_CHARS}字），扣 {deduction:.0f} 分")
            suggestions.append(
                f"过长的段落（>{self._PARAGRAPH_MAX_CHARS}字）建议拆分，"
                "增加段落间呼吸感。"
            )

        return score_deduction, issues, suggestions

    def _check_punctuation(self, text: str) -> tuple:
        """检测标点异常"""
        issues: List[str] = []
        suggestions: List[str] = []
        score_deduction = 0.0

        # 省略号滥用（多个省略号在同一句）
        ellipsis_count = text.count("……") + text.count("...")
        if ellipsis_count > len(text) / 200:
            deduction = min(10, ellipsis_count // 3)
            score_deduction += deduction
            issues.append(f"省略号使用过于频繁（{ellipsis_count}处），扣 {deduction:.0f} 分")
            suggestions.append("减少省略号使用，用完整的叙述代替省略号的留白效果。")

        # 感叹号密度
        exclamation_count = text.count("！") + text.count("!")
        exclamation_density = exclamation_count / max(1, len(text)) * 100
        if exclamation_density > 1.5:
            deduction = min(10, int(exclamation_density * 3))
            score_deduction += deduction
            issues.append(f"感叹号密度偏高（{exclamation_density:.1f}/百字），扣 {deduction:.0f} 分")
            suggestions.append("减少感叹号使用，用叙述和张力的自然积累来表达强烈情感。")

        return score_deduction, issues, suggestions
