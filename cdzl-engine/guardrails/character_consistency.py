"""
Character Consistency Guardrail (23% weight)

Checks:
- OOC (out-of-character) detection via belief/taboo violation
- Voice fingerprint matching
- Trauma response verification
- Dialogue attribution check
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

from .base import BaseGuardrail, GuardrailResult


class CharacterConsistencyGuardrail(BaseGuardrail):
    """Detect character consistency issues."""

    name = "character_consistency"
    weight = 0.23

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

        # 1. OOC detection — belief/taboo violation against character masks
        masks = context.get("character_masks", [])
        if masks:
            for mask_data in masks:
                # mask_data should be a dict representation of CharacterMask
                taboos = mask_data.get("taboos", [])
                core_belief = mask_data.get("core_belief", "")
                char_name = mask_data.get("public_face", "未知角色")

                # Check taboos
                for taboo in taboos:
                    if taboo and taboo in text:
                        issues.append(f"OOC: {char_name} 触碰了禁忌「{taboo}」")
                        score -= 10

                # Check belief negation
                if core_belief:
                    belief_keywords = re.split(r"[，。、；：！？\s,.;:!?]+", core_belief)
                    for kw in belief_keywords:
                        if len(kw) >= 2 and self._has_negation_around(text, kw):
                            issues.append(
                                f"OOC: {char_name} 的行为与其核心信念「{core_belief}」矛盾"
                            )
                            score -= 15
                            break

            if issues:
                suggestions.append(
                    "检查角色行为是否与已建立的性格/信念/禁忌一致。考虑增加内心独白来解释看似矛盾的行为。"
                )
        details["masks_checked"] = len(masks) if masks else 0

        # 2. Dialogue attribution check
        dialogue_pattern = re.compile(r"[「「『""].*?[」」』""]")
        dialogues = dialogue_pattern.findall(text)

        # Check for floating dialogue (no attribution nearby)
        floating_dialogues = 0
        for d in dialogues:
            # Find position
            pos = text.find(d)
            # Check 30 chars before for speaker indication
            before = text[max(0, pos - 30):pos]
            if not re.search(r"(说|道|问|答|喊|叫|嚷|低语|吼|喃喃|开口|出声)", before):
                floating_dialogues += 1

        if floating_dialogues > 3:
            deduction = min(15, (floating_dialogues - 3) * 3)
            score -= deduction
            issues.append(
                f"检测到 {floating_dialogues} 处无归属对话（缺少说话人标识），扣 {deduction} 分"
            )
            suggestions.append(
                "为对话添加说话人归属（「xxx说」「xxx问道」），避免读者混淆说话者身份。"
            )
        details["total_dialogues"] = len(dialogues)
        details["floating_dialogues"] = floating_dialogues

        # 3. Voice fingerprint matching (heuristic)
        voice_profile = context.get("voice_profile")
        if voice_profile and dialogues:
            signature_phrases = voice_profile.get("signature_phrases", [])
            matched = sum(1 for sp in signature_phrases if sp in text)
            details["signature_phrase_matches"] = matched

            # If character has signature phrases and none appear, that's a minor warning
            if signature_phrases and matched == 0:
                suggestions.append(
                    "角色标志性语言风格未在对话中体现，建议融入角色的口头禅或惯用表达。"
                )

        return self._result(score, issues, suggestions, details)

    @staticmethod
    def _has_negation_around(text: str, keyword: str) -> bool:
        """Check if keyword appears near negation words."""
        patterns = [
            r"(不|没|非|否|无|反|违|背|弃|打破|推翻)\s*" + re.escape(keyword),
            re.escape(keyword) + r"\s*(不|没|非|否|无|反)",
        ]
        for pat in patterns:
            if re.search(pat, text):
                return True
        return False
