"""
Macro Pacing Guardrail (8% weight)

Checks:
- Early premature resolution detection
- Revelation overload
- Antagonist premature exit detection
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

from .base import BaseGuardrail, GuardrailResult


class MacroPacingGuardrail(BaseGuardrail):
    """Detect macro-level pacing issues."""

    name = "macro_pacing"
    weight = 0.08

    # Premature resolution indicators
    _PREMATURE_RESOLUTION_KEYWORDS: List[str] = [
        "终于解决", "彻底消灭", "完全击败", "尘埃落定",
        "从此以后", "结局", "终局", "圆满", "大结局",
        "永绝后患", "一劳永逸", "彻底结束",
    ]

    # Revelation overload indicators
    _REVELATION_KEYWORDS: List[str] = [
        "原来", "真相是", "其实是", "竟然", "没想到",
        "原来如此", "一直以为", "终于明白", "揭露", "揭秘",
        "秘密是", "隐藏的", "不为人知",
    ]

    # Antagonist exit indicators
    _ANTAGONIST_EXIT_KEYWORDS: List[str] = [
        "消失", "死亡", "陨落", "灰飞烟灭", "化为",
        "陨灭", "形神俱灭", "毙命", "阵亡", "败亡",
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

        context = context or {}
        chapter_number = context.get("chapter_number", 1)
        total_chapters = context.get("total_chapters", 50)
        progress = chapter_number / max(1, total_chapters)

        # 1. Early premature resolution detection
        premature_count = sum(
            1 for kw in self._PREMATURE_RESOLUTION_KEYWORDS if kw in text
        )
        details["premature_resolution_count"] = premature_count

        if premature_count > 0 and progress < 0.5:
            deduction = min(15, premature_count * 8)
            score -= deduction
            issues.append(
                f"故事仅进行到 {progress:.0%} ({chapter_number}/{total_chapters})，"
                f"但检测到 {premature_count} 处提前收束信号，扣 {deduction} 分"
            )
            suggestions.append(
                "过早解决核心冲突会破坏叙事张力。保留主要威胁和悬念，让它们在高潮处才揭晓。"
            )

        # 2. Revelation overload
        revelation_count = sum(
            1 for kw in self._REVELATION_KEYWORDS if kw in text
        )
        text_len = max(1, len(text))
        revelation_density = revelation_count / max(1, text_len / 1000)
        details["revelation_count"] = revelation_count
        details["revelation_density"] = round(revelation_density, 2)

        if revelation_density > 5.0:
            deduction = min(12, int((revelation_density - 5) * 2))
            score -= deduction
            issues.append(
                f"揭示密度过高 ({revelation_density:.1f} 次/千字)，"
                f"{revelation_count} 处揭示可能削弱单个揭示的冲击力，扣 {deduction} 分"
            )
            suggestions.append(
                "控制每章的揭示数量在2-3个以内。过多的揭示会相互稀释，降低戏剧效果。"
            )

        # 3. Antagonist premature exit detection
        ant_exit_count = sum(
            1 for kw in self._ANTAGONIST_EXIT_KEYWORDS if kw in text
        )
        details["antagonist_exit_count"] = ant_exit_count

        if ant_exit_count > 0 and progress < 0.6:
            score -= 10
            issues.append(
                f"故事仅进行到 {progress:.0%}，但检测到反派/对手退场信号，扣 10 分"
            )
            suggestions.append(
                "主要反派不应在故事中期退场。考虑让反派逃脱、假死，或引入更强的幕后对手。"
            )

        return self._result(score, issues, suggestions, details)
