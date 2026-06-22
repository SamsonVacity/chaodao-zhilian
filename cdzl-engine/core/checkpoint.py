"""
Git-like Checkpoint system for story state snapshots.

Each checkpoint captures the full story state at a point in time:
- Story state (current phase, chapter, etc.)
- Character masks for all active characters
- Emotion ledger
- Active foreshadows

The CheckpointStore is an in-memory DAG (directed acyclic graph)
that supports branching, rollback, and history traversal.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from .emotion_ledger import EmotionLedger


# ---------------------------------------------------------------------------
# CheckpointId — value object
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class CheckpointId:
    """Strongly-typed checkpoint identifier."""

    value: str = field(default_factory=lambda: str(uuid.uuid4()))

    def __str__(self) -> str:
        return self.value

    def __eq__(self, other: object) -> bool:
        if isinstance(other, CheckpointId):
            return self.value == other.value
        if isinstance(other, str):
            return self.value == other
        return False

    def __hash__(self) -> int:
        return hash(self.value)


# ---------------------------------------------------------------------------
# Checkpoint — frozen snapshot
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class Checkpoint:
    """Immutable snapshot of the full story state at a chapter boundary."""

    id: CheckpointId = field(default_factory=CheckpointId)
    chapter_number: int = 0
    trigger_type: str = "manual"  # manual | autopilot | chapter_end | branch
    parent_id: Optional[CheckpointId] = None

    # Story state
    story_state: Dict[str, Any] = field(default_factory=dict)

    # Character snapshots: character_id -> mask dict
    character_masks: Dict[str, Dict[str, Any]] = field(default_factory=dict)

    # Emotion ledger snapshot
    emotion_ledger: Dict[str, Any] = field(default_factory=dict)

    # Active foreshadow tracking
    active_foreshadows: List[Dict[str, Any]] = field(default_factory=list)

    created_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))

    @property
    def id_str(self) -> str:
        return str(self.id)


# ---------------------------------------------------------------------------
# CheckpointStore — in-memory DAG
# ---------------------------------------------------------------------------

@dataclass
class CheckpointStore:
    """In-memory store of checkpoints organized as a DAG.

    Supports:
    - save / load by ID
    - head pointer (current position)
    - rollback (move head)
    - get_children (DAG traversal)
    - list all checkpoints
    """

    _checkpoints: Dict[str, Checkpoint] = field(default_factory=dict)
    _head: Optional[CheckpointId] = None
    _novel_id: str = ""

    # ---- Core CRUD ----

    def save(self, checkpoint: Checkpoint) -> CheckpointId:
        """Persist a checkpoint and optionally update head."""
        self._checkpoints[checkpoint.id_str] = checkpoint
        self._head = checkpoint.id
        return checkpoint.id

    def load(self, checkpoint_id: CheckpointId) -> Optional[Checkpoint]:
        """Retrieve a checkpoint by ID."""
        return self._checkpoints.get(str(checkpoint_id))

    def get_head(self) -> Optional[Checkpoint]:
        """Return the current head checkpoint."""
        if self._head is None:
            return None
        return self._checkpoints.get(str(self._head))

    def set_head(self, checkpoint_id: CheckpointId) -> bool:
        """Move the head pointer to a specific checkpoint."""
        if str(checkpoint_id) in self._checkpoints:
            self._head = checkpoint_id
            return True
        return False

    # ---- History / Navigation ----

    def rollback_to(self, target_id: CheckpointId) -> List[CheckpointId]:
        """Move head to target and return list of checkpoints that were 'undone'.

        Returns checkpoints between old head (exclusive) and target (inclusive)
        in reverse chronological order.
        """
        old_head = self._head
        if old_head is None:
            self.set_head(target_id)
            return []

        target = self.load(target_id)
        if target is None:
            raise ValueError(f"Checkpoint {target_id} not found")

        # Walk back from head to find the path
        undone: List[CheckpointId] = []
        current = self.load(old_head)
        while current is not None and current.id != target_id:
            undone.append(current.id)
            current = self.load(current.parent_id) if current.parent_id else None

        # Check if target is reachable
        if current is None or current.id != target_id:
            raise ValueError(
                f"Checkpoint {target_id} is not an ancestor of head {old_head}"
            )

        self._head = target_id
        return undone

    def get_children(self, checkpoint_id: CheckpointId) -> List[Checkpoint]:
        """Return all checkpoints that have this one as parent (branches)."""
        cid = str(checkpoint_id)
        return [
            cp
            for cp in self._checkpoints.values()
            if cp.parent_id is not None and str(cp.parent_id) == cid
        ]

    def list_checkpoints(self) -> List[Checkpoint]:
        """Return all checkpoints sorted by creation time."""
        return sorted(self._checkpoints.values(), key=lambda c: c.created_at)

    def get_chain(self, from_id: CheckpointId) -> List[Checkpoint]:
        """Walk ancestors from from_id to root. Returns [from_id, ..., root]."""
        chain: List[Checkpoint] = []
        current = self.load(from_id)
        visited: set = set()
        while current is not None and current.id_str not in visited:
            chain.append(current)
            visited.add(current.id_str)
            if current.parent_id is None:
                break
            current = self.load(current.parent_id)
        return chain

    def count(self) -> int:
        return len(self._checkpoints)

    def to_dict(self) -> Dict[str, Any]:
        """Serializable overview."""
        head = self._head
        return {
            "novel_id": self._novel_id,
            "total_checkpoints": self.count(),
            "head": str(head) if head else None,
            "checkpoints": [
                {
                    "id": cp.id_str,
                    "chapter": cp.chapter_number,
                    "trigger": cp.trigger_type,
                    "parent": str(cp.parent_id) if cp.parent_id else None,
                    "created_at": cp.created_at.isoformat(),
                }
                for cp in self.list_checkpoints()
            ],
        }
