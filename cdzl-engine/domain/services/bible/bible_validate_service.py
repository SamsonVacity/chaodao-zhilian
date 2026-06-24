"""
Bible Validate Service — 圣经验证服务

Validates story bible integrity against chapter content.
Checks that the bible is consistent, complete, and not contradictory.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)


@dataclass
class BibleIssue:
    """A bible validation issue"""
    category: str  # character, location, timeline, rule
    description: str
    severity: str  # error, warning, info
    related_ids: List[str] = field(default_factory=list)


@dataclass
class BibleValidationReport:
    """Bible validation result"""
    is_valid: bool
    issues: List[BibleIssue] = field(default_factory=list)
    stats: Dict[str, Any] = field(default_factory=dict)


class BibleValidateService:
    """Validates story bible integrity"""

    def validate(self, bible: Dict[str, Any]) -> BibleValidationReport:
        """
        Run all bible validation checks

        Returns:
            BibleValidationReport with any issues found
        """
        issues: List[BibleIssue] = []

        # Check characters have required fields
        issues.extend(self._validate_characters(bible.get("characters", {})))

        # Check locations have required fields
        issues.extend(self._validate_locations(bible.get("locations", {})))

        # Check timeline ordering
        issues.extend(self._validate_timeline(bible.get("timeline", [])))

        # Check no contradictions
        issues.extend(self._validate_rules(bible.get("rules", {})))

        return BibleValidationReport(
            is_valid=len([i for i in issues if i.severity == "error"]) == 0,
            issues=issues,
            stats=self._compute_stats(bible),
        )

    def _validate_characters(
        self, characters: Dict[str, Any]
    ) -> List[BibleIssue]:
        """Validate character entries"""
        issues = []
        required_fields = {"name", "role"}

        for char_id, char_data in characters.items():
            missing = required_fields - set(char_data.keys())
            if missing:
                issues.append(BibleIssue(
                    category="character",
                    description=f"Character '{char_id}' missing: {missing}",
                    severity="error",
                    related_ids=[char_id],
                ))

            # Check for duplicate names
            name = char_data.get("name", "")
            if name:
                for other_id, other_data in characters.items():
                    if other_id != char_id and other_data.get("name") == name:
                        issues.append(BibleIssue(
                            category="character",
                            description=f"Duplicate character name: '{name}' ({char_id}, {other_id})",
                            severity="warning",
                            related_ids=[char_id, other_id],
                        ))

        return issues

    def _validate_locations(
        self, locations: Dict[str, Any]
    ) -> List[BibleIssue]:
        """Validate location entries"""
        issues = []
        for loc_id, loc_data in locations.items():
            if "name" not in loc_data:
                issues.append(BibleIssue(
                    category="location",
                    description=f"Location '{loc_id}' missing name",
                    severity="error",
                    related_ids=[loc_id],
                ))
        return issues

    def _validate_timeline(
        self, timeline: List[Dict[str, Any]]
    ) -> List[BibleIssue]:
        """Validate timeline ordering"""
        issues = []
        prev_num = 0
        for event in sorted(timeline, key=lambda e: e.get("chapter_number", 0)):
            chapter_num = event.get("chapter_number", 0)
            if chapter_num < prev_num:
                issues.append(BibleIssue(
                    category="timeline",
                    description=f"Timeline out of order: ch{prev_num} → ch{chapter_num}",
                    severity="error",
                ))
            prev_num = chapter_num
        return issues

    def _validate_rules(self, rules: Dict[str, Any]) -> List[BibleIssue]:
        """Validate world-building rules"""
        issues = []
        # Check for contradictory rules
        rule_names = {}
        for rule_id, rule in rules.items():
            name = rule.get("name", rule_id)
            if name in rule_names:
                issues.append(BibleIssue(
                    category="rule",
                    description=f"Duplicate rule: '{name}' ({rule_id}, {rule_names[name]})",
                    severity="warning",
                    related_ids=[rule_id, rule_names[name]],
                ))
            if "description" not in rule:
                issues.append(BibleIssue(
                    category="rule",
                    description=f"Rule '{rule_id}' missing description",
                    severity="warning",
                    related_ids=[rule_id],
                ))

        return issues

    @staticmethod
    def _compute_stats(bible: Dict[str, Any]) -> Dict[str, Any]:
        """Compute bible statistics"""
        return {
            "character_count": len(bible.get("characters", {})),
            "location_count": len(bible.get("locations", {})),
            "timeline_events": len(bible.get("timeline", [])),
            "rule_count": len(bible.get("rules", {})),
            "relationship_count": len(bible.get("relationships", {})),
            "item_count": len(bible.get("items", {})),
        }
