"""
Character domain model — the core representation of a character
in the PlotPilot novel-writing engine.

All value types are frozen dataclasses for immutability.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from typing import List, Optional

from .character_mask import CharacterMask


# ---------------------------------------------------------------------------
# Value Objects
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class VoiceStyle:
    """Character voice fingerprint — used for dialogue consistency checking."""

    adjective_density: float = 0.0
    avg_sentence_length: float = 0.0
    signature_phrases: List[str] = field(default_factory=list)
    dialogue_style: str = "neutral"  # formal | casual | curt | flowery | stoic | etc.

    def to_text(self) -> str:
        phrases = "、".join(self.signature_phrases) if self.signature_phrases else "无"
        return (
            f"形容词密度:{self.adjective_density:.2f}, "
            f"平均句长:{self.avg_sentence_length:.1f}字, "
            f"标志短语:[{phrases}], "
            f"对话风格:{self.dialogue_style}"
        )


@dataclass(frozen=True)
class Wound:
    """An emotional / psychological wound carried by a character."""

    description: str
    intensity: float  # 0.0 - 10.0
    healing_progress: float = 0.0  # 0.0 (fresh) - 1.0 (healed)

    def __post_init__(self):
        if not (0.0 <= self.intensity <= 10.0):
            raise ValueError("intensity must be 0.0–10.0")
        if not (0.0 <= self.healing_progress <= 1.0):
            raise ValueError("healing_progress must be 0.0–1.0")

    def is_active(self) -> bool:
        """A wound is active if healing progress is below 80%."""
        return self.healing_progress < 0.8

    def trigger_text(self) -> str:
        return f"创伤({self.intensity}/10,愈合{self.healing_progress:.0%}): {self.description}"


@dataclass(frozen=True)
class CharacterPatch:
    """An evolution patch recording how a character changed in a specific chapter."""

    chapter: int
    change_type: str  # belief_shift | wound_healed | new_wound | voice_change | etc.
    description: str


# ---------------------------------------------------------------------------
# Character Aggregate
# ---------------------------------------------------------------------------

@dataclass
class Character:
    """Full character domain model — mutable aggregate root."""

    id: str = field(default_factory=lambda: str(uuid.uuid4()))
    name: str = ""
    core_belief: str = ""  # 核心信念 — what they fundamentally believe
    moral_taboos: List[str] = field(default_factory=list)  # 道德禁忌
    voice_profile: VoiceStyle = field(default_factory=VoiceStyle)
    active_wounds: List[Wound] = field(default_factory=list)
    evolution_patches: List[CharacterPatch] = field(default_factory=list)
    drives: List[str] = field(default_factory=list)  # 核心驱动力

    # ---- Public API ----

    def compute_mask(self) -> CharacterMask:
        """Produce a frozen snapshot (CharacterMask) of the character's current state."""
        return CharacterMask(
            character_id=self.id,
            public_face=self.name,
            core_belief=self.core_belief,
            taboos=list(self.moral_taboos),
            voice_style=self.voice_profile,
            active_wounds=[w for w in self.active_wounds if w.is_active()],
            drives=list(self.drives),
        )

    def apply_trauma(self, wound: Wound) -> None:
        """Register a new wound on the character."""
        self.active_wounds.append(wound)

    def heal_wound(self, index: int, progress: float) -> None:
        """Advance healing on an existing wound (immutable → replace)."""
        if 0 <= index < len(self.active_wounds):
            old = self.active_wounds[index]
            self.active_wounds[index] = Wound(
                description=old.description,
                intensity=old.intensity,
                healing_progress=max(old.healing_progress, progress),
            )

    def add_patch(self, chapter: int, change_type: str, description: str) -> None:
        """Record an evolution event."""
        self.evolution_patches.append(
            CharacterPatch(chapter=chapter, change_type=change_type, description=description)
        )

    def to_t0_fact_lock(self) -> str:
        """Produce a compact, immutable constraint block for T0 context injection.

        This text CANNOT be compressed or dropped — it enforces character
        hard constraints on the LLM generation.
        """
        lines = [f"[角色锁定] {self.name}"]
        lines.append(f"  核心信念: {self.core_belief}")

        if self.moral_taboos:
            lines.append(f"  绝对禁忌: {'; '.join(self.moral_taboos)}")

        lines.append(f"  声线: {self.voice_profile.to_text()}")

        active = [w for w in self.active_wounds if w.is_active()]
        if active:
            lines.append(f"  活跃创伤 ({len(active)}):")
            for w in active:
                lines.append(f"    - {w.trigger_text()}")

        if self.drives:
            lines.append(f"  驱动力: {'; '.join(self.drives)}")

        return "\n".join(lines)


# ---------------------------------------------------------------------------
# Module-level helpers
# ---------------------------------------------------------------------------

def compute_mask(character: Character) -> CharacterMask:
    """Convenience function — delegates to Character.compute_mask()."""
    return character.compute_mask()
