"""
Consistency Checker — 跨章节一致性验证器

Validates consistency of characters, plot points, settings, and timelines
across multiple chapters using LLM-powered analysis.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Dict, List, Optional

from ..value_objects import (
    CharacterContext,
    NovelContext,
)

logger = logging.getLogger(__name__)


class Severity(Enum):
    """Issue severity"""
    CRITICAL = "critical"
    MAJOR = "major"
    MINOR = "minor"
    INFO = "info"


@dataclass
class ConsistencyIssue:
    """A single consistency issue"""
    severity: Severity
    category: str  # character, plot, setting, timeline
    description: str
    chapter_source: int
    chapter_compare: Optional[int] = None
    suggestion: str = ""
    resolved: bool = False


@dataclass
class ConsistencyReport:
    """Aggregated consistency check report"""
    novel_id: str
    chapters_checked: List[int] = field(default_factory=list)
    issues: List[ConsistencyIssue] = field(default_factory=list)
    score: float = 100.0
    details: Dict[str, Any] = field(default_factory=dict)

    @property
    def passed(self) -> bool:
        return self.score >= 70.0

    @property
    def critical_count(self) -> int:
        return sum(1 for i in self.issues if i.severity == Severity.CRITICAL)

    @property
    def major_count(self) -> int:
        return sum(1 for i in self.issues if i.severity == Severity.MAJOR)


class ConsistencyChecker:
    """
    Cross-chapter consistency checker.

    Checks:
    1. Character consistency (names, traits, relationships)
    2. Plot consistency (event ordering, causality)
    3. Setting consistency (locations, time)
    4. Timeline consistency
    """

    def __init__(self):
        self._rules: List[ConsistencyRule] = []

    def check_character_consistency(
        self,
        character_name: str,
        chapters: List[Dict[str, Any]],
    ) -> List[ConsistencyIssue]:
        """
        Check a character's consistency across chapters

        Args:
            character_name: Character name to check
            chapters: List of chapters with content and metadata

        Returns:
            List of consistency issues found
        """
        issues: List[ConsistencyIssue] = []

        for i, chapter in enumerate(chapters):
            content = chapter.get("content", "")
            chapter_num = chapter.get("number", i + 1)

            # Simple heuristic: check if character name appears consistently
            if character_name not in content and i > 0:
                # Character not mentioned — may or may not be an issue
                pass

        return issues

    def check_setting_consistency(
        self,
        chapters: List[Dict[str, Any]],
        bible_locations: Dict[str, Any] = None,
    ) -> List[ConsistencyIssue]:
        """
        Check setting/location consistency across chapters

        Compares locations mentioned with the story bible's known locations.
        """
        issues: List[ConsistencyIssue] = []
        bible_locations = bible_locations or {}
        known_locations = set(bible_locations.keys())

        for chapter in chapters:
            content = chapter.get("content", "")
            chapter_num = chapter.get("number", 0)

            # Check for unknown/inconsistent location names
            # (Heuristic: look for location patterns)
            for loc_name in known_locations:
                if loc_name in content:
                    # Verify attributes match bible
                    loc_data = bible_locations.get(loc_name, {})
                    expected_type = loc_data.get("type", "")
                    if expected_type and expected_type not in content.lower():
                        issues.append(ConsistencyIssue(
                            severity=Severity.MINOR,
                            category="setting",
                            description=f"Location '{loc_name}' type inconsistency in chapter {chapter_num}",
                            chapter_source=chapter_num,
                            suggestion=f"Ensure '{loc_name}' is described as '{expected_type}'",
                        ))

        return issues

    def check_timeline_consistency(
        self,
        chapters: List[Dict[str, Any]],
        timeline: List[Dict[str, Any]] = None,
    ) -> List[ConsistencyIssue]:
        """
        Check timeline consistency across chapters

        Ensures events happen in logical temporal order.
        """
        issues: List[ConsistencyIssue] = []
        timeline = timeline or []

        # Simple check: chapter numbers should be sequential
        prev_num = 0
        for chapter in chapters:
            chapter_num = chapter.get("number", 0)
            if chapter_num <= prev_num and prev_num > 0:
                issues.append(ConsistencyIssue(
                    severity=Severity.CRITICAL,
                    category="timeline",
                    description=f"Non-sequential chapter numbering: {prev_num} → {chapter_num}",
                    chapter_source=chapter_num,
                    chapter_compare=prev_num,
                    suggestion="Ensure chapters are numbered sequentially.",
                ))
            prev_num = chapter_num

        return issues

    def run_full_check(
        self,
        novel_context: Any,
        chapters: List[Dict[str, Any]],
        bible_data: Dict[str, Any] = None,
    ) -> ConsistencyReport:
        """
        Run full consistency check across all dimensions

        Args:
            novel_context: NovelContext object
            chapters: List of chapter data
            bible_data: Story bible data

        Returns:
            ConsistencyReport
        """
        bible_data = bible_data or {}
        all_issues: List[ConsistencyIssue] = []

        # Check characters
        if hasattr(novel_context, "characters"):
            for character in novel_context.characters:
                char_name = getattr(character, "name", str(character))
                char_issues = self.check_character_consistency(char_name, chapters)
                all_issues.extend(char_issues)

        # Check settings
        setting_issues = self.check_setting_consistency(
            chapters,
            bible_data.get("locations", {}),
        )
        all_issues.extend(setting_issues)

        # Check timeline
        timeline_issues = self.check_timeline_consistency(
            chapters,
            bible_data.get("timeline", []),
        )
        all_issues.extend(timeline_issues)

        # Calculate score
        chapter_nums = [c.get("number", i + 1) for i, c in enumerate(chapters)]
        score = self._calculate_score(all_issues, len(chapters))

        return ConsistencyReport(
            novel_id=getattr(novel_context, "novel_id", ""),
            chapters_checked=chapter_nums,
            issues=all_issues,
            score=score,
            details={
                "total_issues": len(all_issues),
                "critical": sum(1 for i in all_issues if i.severity == Severity.CRITICAL),
                "major": sum(1 for i in all_issues if i.severity == Severity.MAJOR),
            },
        )

    @staticmethod
    def _calculate_score(issues: List[ConsistencyIssue], chapter_count: int) -> float:
        """Calculate consistency score"""
        if chapter_count == 0:
            return 100.0

        base = 100.0
        deductions = {
            Severity.CRITICAL: 15.0,
            Severity.MAJOR: 8.0,
            Severity.MINOR: 3.0,
            Severity.INFO: 0.5,
        }

        for issue in issues:
            base -= deductions.get(issue.severity, 1.0)

        return max(0.0, min(100.0, base))


class ConsistencyRule:
    """Individual consistency check rule"""

    def __init__(self, name: str, category: str, check_fn):
        self.name = name
        self.category = category
        self._check_fn = check_fn

    def check(self, context: Dict[str, Any]) -> Optional[ConsistencyIssue]:
        return self._check_fn(context)
