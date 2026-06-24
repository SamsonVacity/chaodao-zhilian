"""
Beat Coherence — 节拍一致性检查

Verifies that beat contracts maintain coherence across chapters:
- Beat progression logic
- Phase transition validation
- Beat density balance
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from .beat_contracts import BeatContract, BeatType


class BeatCoherence:
    """Validates beat contract coherence across chapters"""

    # Allowed phase transitions
    _VALID_TRANSITIONS: Dict[str, List[str]] = {
        "opening": ["development"],
        "development": ["development", "climax", "resolution"],
        "climax": ["resolution"],
        "resolution": ["opening", "development"],
    }

    # Minimum/maximum beat counts per phase
    _BEAT_COUNT_RANGES: Dict[str, tuple] = {
        "opening": (3, 7),
        "development": (4, 9),
        "climax": (3, 8),
        "resolution": (2, 6),
    }

    def validate_transition(
        self,
        prev_phase: Optional[str],
        current_phase: str,
    ) -> tuple[bool, str]:
        """
        Check if phase transition is valid

        Returns:
            (is_valid, message)
        """
        if prev_phase is None:
            return True, "First chapter — no transition check needed"

        valid_next = self._VALID_TRANSITIONS.get(prev_phase, [])
        if current_phase not in valid_next:
            return False, (
                f"Invalid phase transition: {prev_phase} → {current_phase}. "
                f"Allowed: {valid_next}"
            )
        return True, "Valid transition"

    def validate_beat_count(
        self,
        contract: BeatContract,
    ) -> tuple[bool, str]:
        """Check if beat count is within valid range"""
        min_count, max_count = self._BEAT_COUNT_RANGES.get(
            contract.phase, (3, 10)
        )
        count = len(contract.beats)
        if count < min_count:
            return False, f"Too few beats: {count} (min: {min_count})"
        if count > max_count:
            return False, f"Too many beats: {count} (max: {max_count})"
        return True, f"Beat count OK: {count}"

    def validate_beat_balance(
        self,
        contract: BeatContract,
        beat_weights: Dict[str, float] = None,
    ) -> tuple[float, str]:
        """
        Calculate beat distribution balance score (0–100)

        100 = perfectly balanced, 0 = extremely imbalanced
        """
        if not contract.beats:
            return 100.0, "No beats to balance"

        weights = beat_weights or {}
        total_budget = sum(b.word_budget for b in contract.beats)
        if total_budget == 0:
            return 100.0, "Zero budget"

        # Check for extreme concentration
        max_ratio = max(b.word_budget / total_budget for b in contract.beats)
        if max_ratio > 0.5:
            return max(0, 100 - int(max_ratio * 100)), (
                f"Imbalanced: one beat takes {max_ratio:.0%} of budget"
            )

        return 85.0, "Beat budget distribution OK"

    def check_completeness(
        self,
        contract: BeatContract,
        phase: str,
    ) -> List[str]:
        """Check for missing essential beats per phase"""
        issues = []
        beat_types = {b.beat_type for b in contract.beats}

        # Opening phase must have a hook
        if phase == "opening" and BeatType.OPENING_HOOK not in beat_types:
            issues.append("Opening chapter should include OPENING_HOOK")

        # Climax should have escalation
        if phase == "climax" and BeatType.CONFLICT_ESCALATION not in beat_types:
            issues.append("Climax chapter should include CONFLICT_ESCALATION")

        # Resolution should have resolution
        if phase == "resolution" and BeatType.RESOLUTION not in beat_types:
            issues.append("Resolution chapter should include RESOLUTION")

        return issues
