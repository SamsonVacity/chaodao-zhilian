"""
Naming Convention Guardrail (5% weight)

Checks:
- Cliché surname detection
- Era-appropriateness check
- Compound surname recommendations
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

from .base import BaseGuardrail, GuardrailResult


class NamingGuardrail(BaseGuardrail):
    """Detect naming convention issues."""

    name = "naming"
    weight = 0.05

    # Overused/cliché surnames in Chinese web novels
    _CLICHE_SURNAMES: List[str] = [
        "龙", "凤", "冷", "夜", "墨", "冥", "血", "暗",
        "邪", "煞", "魔", "鬼", "妖", "灵", "玄", "幽",
        "冰", "雪", "霜", "寒",
    ]

    # Classic compound surnames
    _COMPOUND_SURNAMES: List[str] = [
        "欧阳", "司马", "上官", "诸葛", "慕容", "独孤", "皇甫",
        "令狐", "端木", "南宫", "东方", "西门", "北冥", "公孙",
        "尉迟", "申屠", "夏侯",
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

        # 1. Cliché surname detection
        # Match 2-3 character names that start with cliché surnames
        cliche_name_pattern = re.compile(
            r"([" + "".join(self._CLICHE_SURNAMES) + r"])[\u4e00-\u9fff]{1,2}"
        )
        cliche_names = cliche_name_pattern.findall(text)
        cliche_count = len(cliche_names)

        if cliche_count > 5:
            deduction = min(10, (cliche_count - 5) * 2)
            score -= deduction
            unique_cliche = set(cliche_names)
            issues.append(
                f"检测到 {len(unique_cliche)} 个网文化姓氏角色名 (共{cliche_count}次出现)，扣 {deduction} 分"
            )
            suggestions.append(
                "「龙」「凤」「冷」「夜」「墨」等姓氏在网文中过度使用。"
                "建议使用更贴近设定的姓氏，或从真实姓氏库中选取。"
            )
        details["cliche_surname_count"] = len(set(cliche_names))
        details["cliche_occurrences"] = cliche_count

        # 2. Compound surname recommendations
        compound_found = []
        for surname in self._COMPOUND_SURNAMES:
            if surname in text:
                compound_found.append(surname)

        if compound_found:
            details["compound_surnames_found"] = compound_found

        # 3. Era-appropriateness (heuristic)
        # Check for names that sound too modern in a historical/fantasy context
        modern_name_indicators = [
            "电脑", "手机", "网络", "系统", "程序", "数据",
        ]
        # These are content-level, not naming-level, but indicate anachronism
        anachronism_count = sum(1 for ind in modern_name_indicators if ind in text)
        details["anachronism_indicators"] = anachronism_count

        # 4. Name consistency — same character called by different names
        # This is a lightweight check; full NLP would be needed for production
        name_variants = context.get("character_names", []) if context else []
        if name_variants:
            missing = [n for n in name_variants if n not in text]
            if len(missing) > len(name_variants) * 0.5:
                score -= 3
                issues.append(
                    f"大部分已知角色名未在文本中出现 ({len(missing)}/{len(name_variants)})"
                )

        return self._result(score, issues, suggestions, details)
