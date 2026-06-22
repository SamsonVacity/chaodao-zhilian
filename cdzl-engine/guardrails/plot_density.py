"""
Plot Density Guardrail (18% weight)

Checks:
- Adjective redundancy stacking detection
- Paragraph narrative advancement ratio
- Information density (info points per 1000 chars)
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

from .base import BaseGuardrail, GuardrailResult


class PlotDensityGuardrail(BaseGuardrail):
    """Detect plot density and pacing issues."""

    name = "plot_density"
    weight = 0.18

    # Common redundant adjective pairs in Chinese
    _ADJECTIVE_PAIRS: List[str] = [
        r"(?:非常|十分|极其|格外|特别|相当)\s*(?:非常|十分|极其|格外|特别|相当)",
        r"(?:美丽|漂亮)\s*(?:美丽|漂亮|动人|好看)",
        r"(?:巨大|庞大|宏大)\s*(?:巨大|庞大|宏大|硕大)",
        r"(?:快速|迅速|飞快)\s*(?:快速|迅速|飞快|急速)",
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

        text_len = len(text)

        # 1. Adjective redundancy stacking
        redundancy_count = 0
        for pattern in self._ADJECTIVE_PAIRS:
            matches = re.findall(pattern, text)
            redundancy_count += len(matches)

        if redundancy_count > 2:
            deduction = min(15, redundancy_count * 5)
            score -= deduction
            issues.append(
                f"检测到 {redundancy_count} 处形容词冗余堆叠，扣 {deduction} 分"
            )
            suggestions.append(
                "避免同类形容词的重复堆砌（如「非常非常」「巨大而庞大」），选择最精准的一个修饰词即可。"
            )
        details["redundancy_count"] = redundancy_count

        # 2. Paragraph narrative advancement ratio
        paragraphs = [p.strip() for p in text.split("\n") if p.strip()]
        total_paragraphs = len(paragraphs)

        # Heuristic: a paragraph advances the narrative if it contains action verbs
        # or dialogue (i.e., things happening, not just description)
        action_verbs = [
            "走", "跑", "跳", "说", "看", "听", "拿", "放", "推", "拉",
            "打", "杀", "哭", "笑", "喊", "叫", "冲", "飞", "落", "升",
            "进入", "离开", "转身", "回头", "举起", "放下", "打开", "关闭",
            "出现", "消失", "攻击", "防御", "追击", "逃离",
        ]
        advancing_paragraphs = 0
        for para in paragraphs:
            if any(verb in para for verb in action_verbs) or re.search(r"[「「『""]", para):
                advancing_paragraphs += 1

        if total_paragraphs > 0:
            advancement_ratio = advancing_paragraphs / total_paragraphs
            details["advancement_ratio"] = round(advancement_ratio, 2)
            details["total_paragraphs"] = total_paragraphs
            details["advancing_paragraphs"] = advancing_paragraphs

            if advancement_ratio < 0.3 and total_paragraphs > 10:
                deduction = min(15, int((0.3 - advancement_ratio) * 50))
                score -= deduction
                issues.append(
                    f"叙事推进比例偏低 ({advancement_ratio:.0%})，{total_paragraphs}段中仅{advancing_paragraphs}段在推进情节，扣 {deduction} 分"
                )
                suggestions.append(
                    "减少纯描写段落，增加动作/对话/事件来推进叙事。每段至少包含一个情节推进元素。"
                )

        # 3. Information density (info points per 1000 chars)
        # Info points = named entities + key events + revelations
        named_entity_count = len(re.findall(r"[A-Z\u4e00-\u9fff]{2,4}(?:城|国|山|河|门|殿|阁|楼|派|族|界)", text))
        event_markers = len(re.findall(r"(?:突然|忽然|这时|此刻|紧接着|随后|之后|于是|因此|然而|但是|却)", text))

        info_points = named_entity_count + event_markers
        info_density = info_points / max(1, text_len / 1000)
        details["info_density"] = round(info_density, 2)
        details["info_points"] = info_points

        if info_density < 2.0 and text_len > 1000:
            score -= 8
            issues.append(
                f"信息密度偏低 ({info_density:.1f} 信息点/千字)，文本可能信息量不足"
            )
            suggestions.append(
                "增加新信息（角色、地点、事件）的引入频率，避免长时间停留在单一场景。"
            )
        elif info_density > 15.0:
            score -= 5
            issues.append(
                f"信息密度过高 ({info_density:.1f} 信息点/千字)，可能导致读者信息过载"
            )
            suggestions.append(
                "适当放缓信息引入节奏，给读者消化和理解的空间。"
            )

        return self._result(score, issues, suggestions, details)
