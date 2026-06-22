"""
Language Style Guardrail (23% weight)

Detects problematic writing patterns:
- 八股文 patterns (formulaic, bureaucratic language)
- Digital metaphors (数字比喻) — overuse of tech/digital analogies in non-tech contexts
- Overly rational tone — lack of emotional/sensory language
- Convoluted descriptions — excessive adjective stacking, run-on descriptions
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

from .base import BaseGuardrail, GuardrailResult


class LanguageStyleGuardrail(BaseGuardrail):
    """Detect language style issues via regex patterns and heuristics."""

    name = "language_style"
    weight = 0.23

    # Patterns
    _FORMULAIC_PATTERNS: List[str] = [
        r"综上所述",
        r"总而言之",
        r"由此可见",
        r"不难看出",
        r"毋庸置疑",
        r"众所周知",
        r"显而易见",
        r"在此背景下",
        r"值得注意的是",
        r"需要指出的是",
        r"必须承认",
        r"毫无疑问",
        r"究其原因",
        r"从某种意义上说",
        r"进一步来说",
        r"与此同时",
    ]

    _DIGITAL_METAPHOR_PATTERNS: List[str] = [
        r"数据[流潮]",
        r"算[法力]",
        r"算法",
        r"接口",
        r"模块[化]",
        r"系统[性]",
        r"迭代",
        r"优化",
        r"引擎",
        r"驱动",
        r"架构",
        r"底层逻辑",
        r"底层",
        r"链路",
        r"闭环",
        r"赋能",
        r"对标",
        r"颗粒度",
        r"维度",
        r"抓手",
        r"矩阵",
    ]

    _CONVOLUTED_INDICATORS: List[str] = [
        r"(?:\w{2,}的){4,}",  # 连续4个以上的"的"
        r"(?:[\u4e00-\u9fff]{2,}、){5,}[\u4e00-\u9fff]{2,}",  # 连续5个以上顿号并列
    ]

    async def check(
        self,
        text: str,
        context: Optional[Dict[str, Any]] = None,
    ) -> GuardrailResult:
        issues: List[str] = []
        suggestions: List[str] = []
        score = 100.0
        details: Dict[str, Any] = {}

        # 1. Check formulaic patterns
        formulaic_count = 0
        formulaic_hits: List[str] = []
        for pattern in self._FORMULAIC_PATTERNS:
            matches = re.findall(pattern, text)
            if matches:
                formulaic_count += len(matches)
                formulaic_hits.append(f"{pattern}(x{len(matches)})")

        if formulaic_count > 0:
            deduction = min(25, formulaic_count * 5)
            score -= deduction
            issues.append(
                f"检测到 {formulaic_count} 处八股文/套话表达，扣 {deduction} 分"
            )
            suggestions.append(
                "建议替换套话表达为具体的叙述或描写。例如将「综上所述」替换为场景收束或角色感悟。"
            )
        details["formulaic_count"] = formulaic_count
        details["formulaic_hits"] = formulaic_hits

        # 2. Check digital metaphors
        digital_count = 0
        digital_hits: List[str] = []
        for pattern in self._DIGITAL_METAPHOR_PATTERNS:
            matches = re.findall(pattern, text)
            if matches:
                digital_count += len(matches)
                digital_hits.extend(matches)

        # Only penalize if text is long enough to have meaningful content
        text_len = len(text)
        digital_density = digital_count / max(1, text_len / 500)  # per 500 chars
        if digital_density > 2.0:
            deduction = min(20, int(digital_density * 5))
            score -= deduction
            issues.append(
                f"数字/科技隐喻密度过高 ({digital_count}次/{text_len}字)，扣 {deduction} 分"
            )
            suggestions.append(
                "减少「赋能」「底层逻辑」「闭环」等科技行业术语，使用更自然的文学语言。"
            )
        details["digital_metaphor_count"] = digital_count
        details["digital_density"] = round(digital_density, 2)

        # 3. Check convoluted descriptions
        convoluted_count = 0
        for pattern in self._CONVOLUTED_INDICATORS:
            matches = re.findall(pattern, text)
            convoluted_count += len(matches)

        if convoluted_count > 3:
            deduction = min(15, convoluted_count * 3)
            score -= deduction
            issues.append(
                f"检测到 {convoluted_count} 处过度堆砌的修饰或并列，扣 {deduction} 分"
            )
            suggestions.append(
                "拆分过长的并列结构和多层修饰，增强句子节奏感。"
            )
        details["convoluted_count"] = convoluted_count

        # 4. Emotional/sensory language check
        sensory_keywords = [
            "感到", "感觉", "触感", "气味", "声音", "味道", "温暖", "寒冷",
            "刺痛", "柔软", "粗糙", "嗡", "轰鸣", "低语", "颤抖", "悸动",
        ]
        sensory_count = sum(1 for kw in sensory_keywords if kw in text)
        sensory_density = sensory_count / max(1, text_len / 500)

        if sensory_density < 0.5 and text_len > 500:
            issues.append("感官/情感描写密度偏低，文本可能过于理性冷静")
            suggestions.append("适当增加感官描写（触觉、嗅觉、听觉）和情感词汇，增强沉浸感。")
            # Don't deduct — this is a suggestion, not a hard violation
        details["sensory_density"] = round(sensory_density, 2)

        return self._result(score, issues, suggestions, details)
