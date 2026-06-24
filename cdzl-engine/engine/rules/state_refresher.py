"""
State Refresher — 状态刷新器

管理生成过程中的状态快照与恢复，支持：
- 当前生成阶段的状态快照
- 回退到上一个检查点
- 增量状态更新
- 状态差异对比
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum
from typing import Any, Dict, List, Optional
import copy


class RefreshPolicy(Enum):
    """刷新策略"""
    FULL = "full"           # 全量刷新
    INCREMENTAL = "incremental"  # 增量更新
    ROLLBACK = "rollback"   # 回退


@dataclass
class StateSnapshot:
    """状态快照"""
    snapshot_id: str
    timestamp: datetime = field(default_factory=datetime.now)
    phase: str = ""
    chapter_number: int = 0
    token_used: int = 0
    buffer: str = ""
    context: Dict[str, Any] = field(default_factory=dict)
    metadata: Dict[str, Any] = field(default_factory=dict)

    def diff(self, other: "StateSnapshot") -> Dict[str, Any]:
        """计算与另一个快照的差异"""
        changes: Dict[str, Any] = {}
        for key in ["phase", "chapter_number", "token_used", "buffer"]:
            if getattr(self, key) != getattr(other, key):
                changes[key] = {
                    "from": getattr(other, key),
                    "to": getattr(self, key),
                }
        return changes


class StateRefresher:
    """状态刷新器——管理生成管线中的状态快照与恢复"""

    _MAX_SNAPSHOTS = 10  # 最多保留快照数

    def __init__(self):
        self._snapshots: List[StateSnapshot] = []
        self._current: Optional[StateSnapshot] = None
        self._counter: int = 0

    # ---- 快照管理 ----

    def snapshot(
        self,
        phase: str = "",
        chapter_number: int = 0,
        token_used: int = 0,
        buffer: str = "",
        context: Optional[Dict[str, Any]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> StateSnapshot:
        """创建新快照"""
        self._counter += 1
        snapshot = StateSnapshot(
            snapshot_id=f"snap_{self._counter}_{int(datetime.now().timestamp())}",
            phase=phase,
            chapter_number=chapter_number,
            token_used=token_used,
            buffer=buffer,
            context=copy.deepcopy(context) if context else {},
            metadata=copy.deepcopy(metadata) if metadata else {},
        )
        self._snapshots.append(snapshot)
        self._current = snapshot

        # 限制快照数量
        if len(self._snapshots) > self._MAX_SNAPSHOTS:
            self._snapshots = self._snapshots[-self._MAX_SNAPSHOTS:]

        return snapshot

    def rollback(self, snapshot_id: Optional[str] = None, steps: int = 1) -> Optional[StateSnapshot]:
        """
        回退到指定快照

        Args:
            snapshot_id: 目标快照 ID（优先）
            steps: 回退步数（当 snapshot_id 未指定时使用）
        """
        if snapshot_id:
            for snap in reversed(self._snapshots):
                if snap.snapshot_id == snapshot_id:
                    self._current = snap
                    return snap
            return None

        # 按步数回退
        if 0 < steps <= len(self._snapshots):
            target = self._snapshots[-steps - 1]
            self._current = target
            # 删除之后的快照
            self._snapshots = self._snapshots[: -steps]
            return target

        return None

    def rollback_to_last(self) -> Optional[StateSnapshot]:
        """回退到上一个快照"""
        if len(self._snapshots) >= 2:
            return self.rollback(steps=1)
        return None

    def update_context(self, updates: Dict[str, Any], policy: RefreshPolicy = RefreshPolicy.INCREMENTAL) -> None:
        """
        更新当前上下文

        Args:
            updates: 要更新的键值对
            policy: 刷新策略
        """
        if self._current is None:
            self.snapshot()

        if policy == RefreshPolicy.FULL:
            self._current.context = copy.deepcopy(updates)
        elif policy == RefreshPolicy.INCREMENTAL:
            self._current.context.update(updates)
        # ROLLBACK 策略在外层 rollback() 处理

    def append_buffer(self, text: str) -> None:
        """追加文本到当前缓冲区"""
        if self._current is None:
            self.snapshot()
        self._current.buffer += text

    # ---- 查询 ----

    @property
    def current(self) -> Optional[StateSnapshot]:
        return self._current

    @property
    def snapshots(self) -> List[StateSnapshot]:
        return list(self._snapshots)

    @property
    def snapshot_count(self) -> int:
        return len(self._snapshots)

    def diff_last_two(self) -> Optional[Dict[str, Any]]:
        """比较最近两次快照的差异"""
        if len(self._snapshots) < 2:
            return None
        return self._snapshots[-1].diff(self._snapshots[-2])

    def clear(self) -> None:
        """清除所有快照"""
        self._snapshots.clear()
        self._current = None
        self._counter = 0
