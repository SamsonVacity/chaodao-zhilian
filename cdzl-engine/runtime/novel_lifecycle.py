"""NovelLifecycle — 小说生命周期状态机"""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
from typing import Any, Dict


class LifecycleState(str, Enum):
    DRAFT = "draft"
    PLANNING = "planning"
    WRITING = "writing"
    REVIEWING = "reviewing"
    COMPLETED = "completed"


# 合法转换
_VALID_TRANSITIONS = {
    LifecycleState.DRAFT:     [LifecycleState.PLANNING],
    LifecycleState.PLANNING:  [LifecycleState.WRITING, LifecycleState.DRAFT],
    LifecycleState.WRITING:   [LifecycleState.REVIEWING, LifecycleState.PLANNING],
    LifecycleState.REVIEWING: [LifecycleState.WRITING, LifecycleState.COMPLETED],
    LifecycleState.COMPLETED: [LifecycleState.REVIEWING],
}


@dataclass
class LifecycleStatus:
    """生命周期状态快照"""
    novel_id: str
    state: LifecycleState
    progress_pct: float = 0.0
    can_write: bool = False
    message: str = ""


class NovelLifecycle:
    """管理小说的生命周期状态转换"""

    def __init__(self):
        self._states: Dict[str, LifecycleState] = {}

    def get_status(self, novel_id: str) -> LifecycleStatus:
        """获取生命周期状态"""
        state = self._states.get(novel_id, LifecycleState.DRAFT)
        return LifecycleStatus(
            novel_id=novel_id,
            state=state,
            can_write=self.can_start_writing(novel_id),
            message=f"当前状态: {state.value}",
        )

    def transition(self, novel_id: str, new_state: LifecycleState) -> LifecycleStatus:
        """状态转换"""
        current = self._states.get(novel_id, LifecycleState.DRAFT)

        if new_state not in _VALID_TRANSITIONS.get(current, []):
            return LifecycleStatus(
                novel_id=novel_id,
                state=current,
                message=f"无效转换: {current.value} → {new_state.value}",
            )

        self._states[novel_id] = new_state
        return self.get_status(novel_id)

    def can_start_writing(self, novel_id: str) -> bool:
        """检查是否可以开始写作"""
        state = self._states.get(novel_id, LifecycleState.DRAFT)
        return state in (LifecycleState.PLANNING, LifecycleState.REVIEWING)


# 全局单例
_novel_lifecycle = NovelLifecycle()
