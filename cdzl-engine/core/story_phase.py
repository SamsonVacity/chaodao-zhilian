"""
StoryPhase — state machine governing the story's macro-structural phase.

Controls:
- Phase transitions (OPENING → DEVELOPMENT → CONVERGENCE → FINALE)
- Per-phase budgets (new storylines, reveals, debt closures allowed)
- Forward-only transitions with validation
"""

from __future__ import annotations

import enum
from dataclasses import dataclass
from typing import Dict, Optional


# ---------------------------------------------------------------------------
# Phase Enum
# ---------------------------------------------------------------------------

class StoryPhase(str, enum.Enum):
    """Macro-structural phases of a novel."""

    OPENING = "opening"  # 开局 — establishing world, characters, hooks
    DEVELOPMENT = "development"  # 发展 — rising action, subplots, complications
    CONVERGENCE = "convergence"  # 收束 — threads coming together, revelations
    FINALE = "finale"  # 终局 — climax, resolution, epilogue

    def label(self) -> str:
        labels = {
            StoryPhase.OPENING: "开局",
            StoryPhase.DEVELOPMENT: "发展",
            StoryPhase.CONVERGENCE: "收束",
            StoryPhase.FINALE: "终局",
        }
        return labels.get(self, self.value)


# ---------------------------------------------------------------------------
# Phase Transition Rules
# ---------------------------------------------------------------------------

# Allowed transitions: current → [valid next phases]
_TRANSITIONS: Dict[StoryPhase, set] = {
    StoryPhase.OPENING: {StoryPhase.DEVELOPMENT},
    StoryPhase.DEVELOPMENT: {StoryPhase.DEVELOPMENT, StoryPhase.CONVERGENCE},
    StoryPhase.CONVERGENCE: {StoryPhase.CONVERGENCE, StoryPhase.FINALE},
    StoryPhase.FINALE: {StoryPhase.FINALE},  # Finale can only stay in finale
}

# Budget per phase: {new_storylines, reveals, debt_closures}
_PHASE_BUDGET: Dict[StoryPhase, Dict[str, int]] = {
    StoryPhase.OPENING: {
        "new_storylines": 3,
        "reveals": 1,
        "debt_closures": 0,
    },
    StoryPhase.DEVELOPMENT: {
        "new_storylines": 2,
        "reveals": 3,
        "debt_closures": 2,
    },
    StoryPhase.CONVERGENCE: {
        "new_storylines": 1,
        "reveals": 5,
        "debt_closures": 4,
    },
    StoryPhase.FINALE: {
        "new_storylines": 0,
        "reveals": 2,
        "debt_closures": 6,
    },
}


@dataclass(frozen=True)
class PhaseTransition:
    """Result of a phase transition attempt."""

    from_phase: StoryPhase
    to_phase: StoryPhase
    is_valid: bool
    reason: str = ""


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def can_transition(current: StoryPhase, target: StoryPhase) -> bool:
    """Check if transition from current to target is allowed."""
    allowed = _TRANSITIONS.get(current, set())
    return target in allowed


def validate_transition(current: StoryPhase, target: StoryPhase) -> PhaseTransition:
    """Validate and return a PhaseTransition result."""
    if can_transition(current, target):
        return PhaseTransition(
            from_phase=current,
            to_phase=target,
            is_valid=True,
            reason=f"允许: {current.label()} → {target.label()}",
        )
    return PhaseTransition(
        from_phase=current,
        to_phase=target,
        is_valid=False,
        reason=f"禁止: 不能从 {current.label()} 直接跳转到 {target.label()}",
    )


def phase_budget(phase: StoryPhase) -> Dict[str, int]:
    """Return the per-chapter budget for a given phase."""
    return dict(_PHASE_BUDGET.get(phase, {}))


def detect_phase(
    chapter_number: int,
    total_chapters: int,
    current_phase: Optional[StoryPhase] = None,
) -> StoryPhase:
    """Auto-detect story phase based on chapter position.

    - First 20%: OPENING
    - 20%–60%: DEVELOPMENT
    - 60%–85%: CONVERGENCE
    - 85%–100%: FINALE
    """
    if total_chapters <= 0:
        return StoryPhase.OPENING

    ratio = chapter_number / total_chapters

    if ratio < 0.20:
        return StoryPhase.OPENING
    elif ratio < 0.60:
        return StoryPhase.DEVELOPMENT
    elif ratio < 0.85:
        return StoryPhase.CONVERGENCE
    else:
        return StoryPhase.FINALE


def phase_description(phase: StoryPhase) -> str:
    """Human-readable description of what each phase entails."""
    descriptions = {
        StoryPhase.OPENING: (
            "开局阶段：建立世界观、引入核心角色、铺设初始钩子。"
            "应集中精力塑造主角形象和核心冲突，避免过多支线。"
        ),
        StoryPhase.DEVELOPMENT: (
            "发展阶段：展开支线、深化角色弧光、积累伏笔。"
            "可以引入新角色和次要冲突，但要保持主线推进。"
        ),
        StoryPhase.CONVERGENCE: (
            "收束阶段：多条线索开始汇聚，伏笔逐步回收。"
            "减少新支线的引入，加速已有冲突的解决。"
        ),
        StoryPhase.FINALE: (
            "终局阶段：高潮对决、核心冲突解决、余韵收尾。"
            "禁止引入新支线，集中回收所有未闭合的伏笔和循环。"
        ),
    }
    return descriptions.get(phase, "未知阶段")
