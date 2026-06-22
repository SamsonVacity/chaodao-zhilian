"""
Viewpoint Control Guardrail (10% weight)

Checks:
- POV selector (信息差/弱势方/核心当事人)
- POV leak detection (head-hopping)
- Foreshadow binding level verification
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

from .base import BaseGuardrail, GuardrailResult


class ViewpointGuardrail(BaseGuardrail):
    """Detect viewpoint and POV issues."""

    name = "viewpoint"
    weight = 0.10

    # POV leak indicators — internal state words for non-POV characters
    _INTERNAL_STATE_INDICATORS: List[str] = [
        "心想", "暗想", "心中", "心底", "内心", "暗自",
        "觉得", "感到", "感觉", "意识到", "明白", "知道",
        "记得", "回忆起", "回想起",
    ]

    # Third-person internal state markers that signal head-hopping
    _HEAD_HOP_PATTERNS: List[str] = [
        r"(\S{2,4})心想",
        r"(\S{2,4})暗[自地想]",
        r"(\S{2,4})心中[一想暗]",
        r"(\S{2,4})觉得",
        r"(\S{2,4})意识到",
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
        pov_character = context.get("pov_character", "")

        # 1. POV leak detection
        if pov_character:
            # Find all characters with internal state access
            pov_accessors: Dict[str, int] = {}
            for pattern in self._HEAD_HOP_PATTERNS:
                for match in re.finditer(pattern, text):
                    char_name = match.group(1)
                    if char_name != pov_character:
                        pov_accessors[char_name] = pov_accessors.get(char_name, 0) + 1

            if pov_accessors:
                total_leaks = sum(pov_accessors.values())
                deduction = min(20, total_leaks * 5)
                score -= deduction
                leaked = ", ".join(
                    f"{name}({count}次)" for name, count in pov_accessors.items()
                )
                issues.append(
                    f"POV泄露: 当前POV角色为「{pov_character}」，但以下角色被读取了内心活动: {leaked}，扣 {deduction} 分"
                )
                suggestions.append(
                    "严格保持单一POV视角。如需展示其他角色的内心，应通过POV角色的观察和推测来呈现。"
                )
            details["pov_leaks"] = dict(pov_accessors)
        else:
            # No POV specified — check for excessive head-hopping
            internal_markers = re.findall(
                r"(\S{2,4})(?:心想|暗想|心中|心底|内心|暗自|觉得|感到|感觉|意识到|明白|知道)",
                text,
            )
            unique_chars = set(internal_markers)
            if len(unique_chars) > 3:
                score -= 10
                issues.append(
                    f"检测到 {len(unique_chars)} 个角色的内心描写，可能存在频繁POV跳转"
                )
                suggestions.append(
                    "建议选定1-2个POV角色并保持一致。频繁切换视角会降低读者的代入感。"
                )
            details["internal_access_chars"] = len(unique_chars)

        # 2. POV selector heuristic
        # 信息差原则: prefer the character with least information
        # 弱势方原则: prefer the weaker party in a conflict
        # 核心当事人原则: prefer the character most affected
        details["pov_principle"] = "信息差 > 弱势方 > 核心当事人"

        # 3. Foreshadow binding level check
        foreshadow_keywords = [
            "似乎", "仿佛", "隐约", "不知为何", "莫名", "总觉得",
            "好像在", "有种预感", "说不清", "难以言喻",
        ]
        foreshadow_count = sum(1 for kw in foreshadow_keywords if kw in text)
        details["foreshadow_markers"] = foreshadow_count

        if foreshadow_count > 10:
            score -= 5
            issues.append(
                f"伏笔暗示过于频繁 ({foreshadow_count} 处)，可能导致读者疲劳"
            )
            suggestions.append(
                "减少模糊暗示的数量，让少数关键伏笔更精准、更有力。"
            )

        return self._result(score, issues, suggestions, details)
