"""
PlotPilot Engine Core — 领域模型层

Character domain model, character masks, emotion ledger,
git-like checkpoints, story phase state machine, and
four-layer context assembly.

All value objects are frozen dataclasses for immutability.
"""

from .character import Character, VoiceStyle, Wound, CharacterPatch, compute_mask
from .character_mask import CharacterMask
from .emotion_ledger import (
    EmotionalWound,
    EmotionalBoon,
    PowerShift,
    OpenLoop,
    EmotionLedger,
)
from .checkpoint import CheckpointId, Checkpoint, CheckpointStore
from .story_phase import StoryPhase, PhaseTransition, phase_budget
from .context_builder import ContextBuilder

__all__ = [
    # character
    "Character",
    "VoiceStyle",
    "Wound",
    "CharacterPatch",
    "compute_mask",
    # character_mask
    "CharacterMask",
    # emotion_ledger
    "EmotionalWound",
    "EmotionalBoon",
    "PowerShift",
    "OpenLoop",
    "EmotionLedger",
    # checkpoint
    "CheckpointId",
    "Checkpoint",
    "CheckpointStore",
    # story_phase
    "StoryPhase",
    "PhaseTransition",
    "phase_budget",
    # context_builder
    "ContextBuilder",
]
