"""PolicyValidator — 写作前置规则验证"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List


@dataclass
class PolicyResult:
    """规则验证结果"""
    passed: bool
    issues: List[str] = field(default_factory=list)

    @property
    def message(self) -> str:
        if self.passed:
            return "所有规则通过"
        return "; ".join(self.issues[:3])


class PolicyValidator:
    """验证写作前的前置规则"""

    def validate_before_write(
        self,
        novel_id: str,
        chapter_number: int,
        budget: Dict[str, Any] = None,
        foreshadows: List[Dict] = None,
    ) -> PolicyResult:
        """验证是否可以开始写作本章"""
        issues = []

        # 1. 检查阶段预算
        if budget:
            max_storylines = budget.get("max_new_storylines", 5)
            if max_storylines <= 0 and chapter_number > 1:
                issues.append(f"第{chapter_number}章：新故事线配额已用完")

            word_budget = budget.get("word_budget", 3000)
            if word_budget < 500:
                issues.append(f"第{chapter_number}章：字数预算过低 ({word_budget}字)")

        # 2. 检查伏笔截止
        if foreshadows:
            overdue = [f for f in foreshadows if f.get("deadline_chapter", 999) < chapter_number and f.get("status") == "active"]
            if overdue:
                issues.append(f"有 {len(overdue)} 个伏笔已过期未闭合")

        # 3. 检查章节号合法性
        if chapter_number <= 0:
            issues.append("章节号必须大于 0")

        return PolicyResult(passed=len(issues) == 0, issues=issues)
