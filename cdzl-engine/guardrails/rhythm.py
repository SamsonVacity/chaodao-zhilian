"""
Narrative Rhythm Guardrail (13% weight)

Checks:
- Fight scene conciseness
- Revelation buildup
- Major event precision
- Auto-detect scene type and validate rhythm
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

from .base import BaseGuardrail, GuardrailResult


class RhythmGuardrail(BaseGuardrail):
    """Detect narrative rhythm issues."""

    name = "rhythm"
    weight = 0.13

    # Scene type indicators
    _FIGHT_KEYWORDS: List[str] = [
        "战斗", "攻击", "防御", "闪避", "挥剑", "出拳", "踢", "斩",
        "刺", "劈", "射击", "爆炸", "格挡", "反击", "冲锋", "撤退",
        "对决", "厮杀", "搏斗", "交手", "激战",
    ]

    _REVELATION_KEYWORDS: List[str] = [
        "原来", "真相", "秘密", "揭开", "发现", "竟然是", "其实是",
        "没想到", "一直以为", "终于明白", "恍然大悟", "揭露",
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

        # 1. Detect scene type
        fight_count = sum(1 for kw in self._FIGHT_KEYWORDS if kw in text)
        revelation_count = sum(1 for kw in self._REVELATION_KEYWORDS if kw in text)

        scene_type = "narrative"
        if fight_count >= 3:
            scene_type = "fight"
        elif revelation_count >= 2:
            scene_type = "revelation"

        details["scene_type"] = scene_type
        details["fight_keyword_count"] = fight_count
        details["revelation_keyword_count"] = revelation_count

        # 2. Fight scene conciseness check
        if scene_type == "fight":
            # Fight scenes should have shorter sentences
            sentences = re.split(r"[。！？!?\n]", text)
            sentences = [s.strip() for s in sentences if s.strip()]
            if sentences:
                avg_len = sum(len(s) for s in sentences) / len(sentences)

                if avg_len > 40:
                    deduction = min(15, int((avg_len - 40) * 0.5))
                    score -= deduction
                    issues.append(
                        f"战斗场景平均句长 {avg_len:.0f} 字，过长（建议<40字），扣 {deduction} 分"
                    )
                    suggestions.append(
                        "战斗场景应使用短句增强节奏感和紧迫感。拆分长句为多个短促的动作描述。"
                    )
                details["avg_sentence_length"] = round(avg_len, 1)

            # Fight scenes shouldn't be too long
            if text_len > 3000:
                deduction = min(10, int((text_len - 3000) / 500))
                score -= deduction
                issues.append(
                    f"战斗场景过长 ({text_len} 字)，建议控制在3000字以内，扣 {deduction} 分"
                )
                suggestions.append(
                    "过长的战斗场景容易让读者疲劳，保留关键动作节点，压缩中间过程。"
                )
            details["scene_length"] = text_len

        # 3. Revelation buildup check
        if scene_type == "revelation":
            # Revelation should have proper buildup
            first_revelation_pos = text_len
            for kw in self._REVELATION_KEYWORDS:
                pos = text.find(kw)
                if pos >= 0 and pos < first_revelation_pos:
                    first_revelation_pos = pos

            buildup_ratio = first_revelation_pos / max(1, text_len)
            details["buildup_ratio"] = round(buildup_ratio, 2)

            if buildup_ratio < 0.1:
                score -= 10
                issues.append(
                    f"揭示过早出现（文本前 {buildup_ratio:.0%}），缺乏铺垫，扣 10 分"
                )
                suggestions.append(
                    "重大揭示需要充分的铺垫。在前文埋设线索和暗示，让揭示更有冲击力。"
                )
            elif buildup_ratio > 0.8:
                score -= 5
                issues.append(
                    f"揭示过于靠后（文本 {buildup_ratio:.0%}），可能导致章节节奏拖沓，扣 5 分"
                )

        # 4. Major event precision check (for all scene types)
        # Check for vague temporal markers that hurt precision
        vague_markers = [
            "过了一会儿", "不久之后", "一段时间后", "不知过了多久",
            "片刻之后", "须臾", "转眼间", "弹指间",
        ]
        vague_count = sum(1 for m in vague_markers if m in text)
        if vague_count > 3:
            score -= min(10, vague_count * 2)
            issues.append(
                f"检测到 {vague_count} 处模糊时间标记，扣 {min(10, vague_count * 2)} 分"
            )
            suggestions.append(
                "减少「过了一会儿」「不久之后」等模糊时间表述，改用具体的时间锚点或场景切换。"
            )
        details["vague_marker_count"] = vague_count

        return self._result(score, issues, suggestions, details)
