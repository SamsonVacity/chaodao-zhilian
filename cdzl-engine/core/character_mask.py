"""
CharacterMask — a frozen snapshot of a character at a point in time.

Used for:
- T0 constraint injection into LLM prompts
- OOC (out-of-character) behavior validation
- Checkpoint storage
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import List, TYPE_CHECKING

if TYPE_CHECKING:
    from .character import VoiceStyle


# ---------------------------------------------------------------------------
# CharacterMask
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class CharacterMask:
    """Immutable snapshot of a character's constraints at a checkpoint."""

    character_id: str
    public_face: str  # display name
    core_belief: str
    taboos: List[str] = field(default_factory=list)
    voice_style: "VoiceStyle" = field(default_factory=lambda: _default_voice())
    active_wounds: List = field(default_factory=list)  # List[Wound] — lazy import to avoid circular
    drives: List[str] = field(default_factory=list)

    # ---- Public API ----

    def validate_behavior(self, behavior_text: str) -> "MaskValidationResult":
        """Check whether a piece of behavior/dialogue violates the character mask.

        Returns a MaskValidationResult with violation flags and explanations.
        """
        violations: List[str] = []
        warnings: List[str] = []

        # 1. Taboo check — scan for taboo keywords / patterns
        for taboo in self.taboos:
            if taboo and taboo in behavior_text:
                violations.append(f"触碰禁忌「{taboo}」")

        # 2. Core belief conflict — lightweight heuristic
        if self.core_belief:
            # Check for negation patterns that contradict the belief
            belief_keywords = _extract_keywords(self.core_belief)
            negation_hits = []
            for kw in belief_keywords:
                if _has_negation_around(behavior_text, kw):
                    negation_hits.append(kw)
            if negation_hits:
                violations.append(
                    f"行为与核心信念「{self.core_belief}」冲突 (否定关键词: {negation_hits})"
                )

        # 3. Trauma / wound trigger check
        for wound in self.active_wounds:
            wound_desc = getattr(wound, "description", "")
            wound_kw = _extract_keywords(wound_desc)
            if wound_kw:
                matched = [kw for kw in wound_kw if kw in behavior_text]
                if matched:
                    intensity = getattr(wound, "intensity", 5.0)
                    if intensity >= 7.0:
                        violations.append(
                            f"触及重度创伤「{wound_desc[:40]}」(匹配: {matched})"
                        )
                    else:
                        warnings.append(
                            f"可能触发创伤「{wound_desc[:40]}」(匹配: {matched})"
                        )

        # 4. Drive alignment — optional warning
        if self.drives:
            drive_hits = [d for d in self.drives if d in behavior_text]
            if not drive_hits:
                warnings.append("行为中未体现角色核心驱动力")

        passed = len(violations) == 0
        return MaskValidationResult(
            passed=passed,
            violations=violations,
            warnings=warnings,
            character_id=self.character_id,
        )

    def to_context_block(self) -> str:
        """Format mask as a compact context string for LLM injection."""
        lines = [f"[角色约束:{self.public_face}]"]
        lines.append(f"  信念: {self.core_belief}")
        if self.taboos:
            lines.append(f"  禁忌: {', '.join(self.taboos)}")
        if self.drives:
            lines.append(f"  驱动: {', '.join(self.drives)}")
        if self.active_wounds:
            wound_strs = []
            for w in self.active_wounds:
                desc = getattr(w, "description", "")
                intensity = getattr(w, "intensity", 5.0)
                wound_strs.append(f"{desc}(强度{intensity})")
            lines.append(f"  创伤: {'; '.join(wound_strs)}")
        return "\n".join(lines)


# ---------------------------------------------------------------------------
# Validation Result
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class MaskValidationResult:
    """Result of CharacterMask.validate_behavior()."""

    passed: bool
    violations: List[str] = field(default_factory=list)
    warnings: List[str] = field(default_factory=list)
    character_id: str = ""

    @property
    def score(self) -> float:
        """Convert to a 0-100 score for quality guardrails."""
        if not self.violations and not self.warnings:
            return 100.0
        if self.violations:
            return max(0.0, 100.0 - len(self.violations) * 25.0)
        return max(0.0, 100.0 - len(self.warnings) * 10.0)


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _default_voice() -> "VoiceStyle":
    """Lazy import to avoid circular dependency at module level."""
    from .character import VoiceStyle

    return VoiceStyle()


def _extract_keywords(text: str) -> List[str]:
    """Extract meaningful Chinese/English keywords from text."""
    # Simple split on punctuation + whitespace, filter short tokens
    tokens = re.split(r"[，。、；：！？\s,.;:!?]+", text)
    return [t.strip() for t in tokens if len(t.strip()) >= 2]


def _has_negation_around(text: str, keyword: str) -> bool:
    """Check if keyword appears near negation words."""
    negation_patterns = [
        r"(不|没|非|否|无|反|违|背|弃|打破|推翻)\s*" + re.escape(keyword),
        re.escape(keyword) + r"\s*(不|没|非|否|无|反)",
    ]
    for pat in negation_patterns:
        if re.search(pat, text):
            return True
    return False
