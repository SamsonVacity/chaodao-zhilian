"""
EmotionLedger — tracks emotional wounds, boons, power shifts, and
open narrative loops across a story.

This is the emotional balance sheet of the narrative. Each entry is
a frozen value object; the ledger is mutable for incremental updates.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import List, Optional


# ---------------------------------------------------------------------------
# Value Objects (frozen)
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class EmotionalWound:
    """A negative emotional event that leaves a mark on a character."""

    description: str
    intensity: float  # 0.0 - 10.0
    source_chapter: int
    target_character: str = ""  # who was hurt

    def is_significant(self) -> bool:
        return self.intensity >= 5.0

    def to_text(self) -> str:
        return f"情感创伤(Ch.{self.source_chapter},强度{self.intensity}): {self.description}"


@dataclass(frozen=True)
class EmotionalBoon:
    """A positive emotional event — growth, resolution, or reward."""

    description: str
    intensity: float  # 0.0 - 10.0
    source_chapter: int
    target_character: str = ""

    def is_significant(self) -> bool:
        return self.intensity >= 5.0

    def to_text(self) -> str:
        return f"情感增益(Ch.{self.source_chapter},强度{self.intensity}): {self.description}"


@dataclass(frozen=True)
class PowerShift:
    """A transfer of power, status, or advantage between entities."""

    from_entity: str
    to_entity: str
    description: str
    chapter: int

    def to_text(self) -> str:
        return f"权力转移(Ch.{self.chapter}): {self.from_entity} → {self.to_entity} — {self.description}"


@dataclass(frozen=True)
class OpenLoop:
    """An unresolved narrative thread — question, mystery, or hanging promise."""

    description: str
    urgency: float = 5.0  # 0.0 - 10.0, how pressing the resolution is
    created_chapter: int = 0

    def is_urgent(self) -> bool:
        return self.urgency >= 7.0

    def to_text(self) -> str:
        return f"未闭合循环(Ch.{self.created_chapter},紧急度{self.urgency}): {self.description}"


# ---------------------------------------------------------------------------
# Ledger Aggregate
# ---------------------------------------------------------------------------

@dataclass
class EmotionLedger:
    """Mutable emotion ledger tracking the emotional economy of a story."""

    wounds: List[EmotionalWound] = field(default_factory=list)
    boons: List[EmotionalBoon] = field(default_factory=list)
    power_shifts: List[PowerShift] = field(default_factory=list)
    open_loops: List[OpenLoop] = field(default_factory=list)

    # ---- Mutation ----

    def add_wound(self, wound: EmotionalWound) -> None:
        self.wounds.append(wound)

    def add_boon(self, boon: EmotionalBoon) -> None:
        self.boons.append(boon)

    def add_power_shift(self, shift: PowerShift) -> None:
        self.power_shifts.append(shift)

    def add_open_loop(self, loop: OpenLoop) -> None:
        self.open_loops.append(loop)

    def close_loop(self, index: int, resolved_chapter: int) -> Optional[OpenLoop]:
        """Remove an open loop (mark as resolved). Returns the closed loop."""
        if 0 <= index < len(self.open_loops):
            return self.open_loops.pop(index)
        return None

    # ---- Merging ----

    def merge(self, other: "EmotionLedger") -> None:
        """Absorb another ledger into this one (union of all entries)."""
        self.wounds.extend(other.wounds)
        self.boons.extend(other.boons)
        self.power_shifts.extend(other.power_shifts)
        self.open_loops.extend(other.open_loops)

    # ---- Statistics ----

    @property
    def wound_count(self) -> int:
        return len(self.wounds)

    @property
    def significant_wounds(self) -> int:
        return sum(1 for w in self.wounds if w.is_significant())

    @property
    def open_loop_count(self) -> int:
        return len(self.open_loops)

    @property
    def urgent_loops(self) -> int:
        return sum(1 for l in self.open_loops if l.is_urgent())

    @property
    def emotional_balance(self) -> float:
        """Net emotional score: positive = net gain, negative = net pain."""
        total_wound = sum(w.intensity for w in self.wounds)
        total_boon = sum(b.intensity for b in self.boons)
        return total_boon - total_wound

    # ---- Context formatting ----

    def to_context_text(self, max_items: int = 20) -> str:
        """Format ledger for LLM context injection (T1-T2 layer)."""
        parts: List[str] = []

        if self.wounds:
            parts.append(f"【情感创伤】({len(self.wounds)}项)")
            for w in self.wounds[-max_items:]:
                parts.append(f"  - {w.to_text()}")

        if self.boons:
            parts.append(f"【情感增益】({len(self.boons)}项)")
            for b in self.boons[-max_items:]:
                parts.append(f"  - {b.to_text()}")

        if self.power_shifts:
            parts.append(f"【权力转移】({len(self.power_shifts)}项)")
            for ps in self.power_shifts[-max_items:]:
                parts.append(f"  - {ps.to_text()}")

        if self.open_loops:
            parts.append(f"【未闭合循环】({len(self.open_loops)}项)")
            for ol in self.open_loops[-max_items:]:
                parts.append(f"  - {ol.to_text()}")

        if not parts:
            return "[情感账本] 空"

        return "\n".join(parts)

    def to_dict(self) -> dict:
        """Serializable summary."""
        return {
            "wound_count": self.wound_count,
            "significant_wounds": self.significant_wounds,
            "boon_count": len(self.boons),
            "power_shift_count": len(self.power_shifts),
            "open_loop_count": self.open_loop_count,
            "urgent_loops": self.urgent_loops,
            "emotional_balance": self.emotional_balance,
        }

    @classmethod
    def empty(cls) -> "EmotionLedger":
        """Factory for an empty ledger."""
        return cls()
