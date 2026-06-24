"""
道具事件服务 — 道具生命周期事件追踪、时间线管理

提供与 props_service.py 互补的事件层：
- 道具获取/丢失/摧毁/转变事件记录
- 事件驱动的状态自动转换
- 按章节/时间线的查询
"""
from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)


@dataclass
class PropEvent:
    """道具事件"""
    event_id: str
    prop_id: str
    novel_id: str
    chapter_number: int
    event_type: str                # acquired, lost, destroyed, hidden, used, transformed
    description: str = ""
    source_character_id: Optional[str] = None
    target_character_id: Optional[str] = None
    location: Optional[str] = None
    metadata: Dict = field(default_factory=dict)
    created_at: str = ""


class PropEventService:
    """道具事件管理"""

    def __init__(self):
        self._events: Dict[str, List[PropEvent]] = {}  # prop_id -> events
        self._timeline: Dict[str, List[PropEvent]] = {}  # novel_id -> timeline

    def _now(self) -> str:
        return datetime.utcnow().isoformat()

    def _uid(self) -> str:
        return str(uuid.uuid4())

    # ─────────── 事件 CRUD ───────────

    async def record_event(self, data: Dict) -> PropEvent:
        """记录道具事件"""
        event = PropEvent(
            event_id=self._uid(),
            prop_id=data["prop_id"],
            novel_id=data.get("novel_id", ""),
            chapter_number=data.get("chapter_number", 0),
            event_type=data.get("event_type", "used"),
            description=data.get("description", ""),
            source_character_id=data.get("source_character_id"),
            target_character_id=data.get("target_character_id"),
            location=data.get("location"),
            metadata=data.get("metadata", {}),
            created_at=self._now(),
        )

        # 进事件表
        if event.prop_id not in self._events:
            self._events[event.prop_id] = []
        self._events[event.prop_id].append(event)

        # 进时间线
        if event.novel_id not in self._timeline:
            self._timeline[event.novel_id] = []
        self._timeline[event.novel_id].append(event)

        return event

    async def get_events_for_prop(self, prop_id: str) -> List[PropEvent]:
        """获取道具的所有事件"""
        return self._events.get(prop_id, [])

    async def get_timeline(
        self, novel_id: str, chapter_number: Optional[int] = None
    ) -> List[PropEvent]:
        """获取小说道具时间线（可按章节过滤）"""
        events = self._timeline.get(novel_id, [])
        if chapter_number is not None:
            events = [e for e in events if e.chapter_number == chapter_number]
        return sorted(events, key=lambda e: e.created_at)

    async def get_events_by_type(
        self, novel_id: str, event_type: str
    ) -> List[PropEvent]:
        """按类型获取事件"""
        events = self._timeline.get(novel_id, [])
        return [e for e in events if e.event_type == event_type]

    async def get_chapter_events(
        self, novel_id: str, chapter_number: int
    ) -> List[PropEvent]:
        """获取指定章节的道具事件"""
        return await self.get_timeline(novel_id, chapter_number)

    async def delete_event(self, event_id: str) -> bool:
        """删除事件"""
        for prop_id, events in list(self._events.items()):
            for i, e in enumerate(events):
                if e.event_id == event_id:
                    self._events[prop_id].pop(i)
                    if not self._events[prop_id]:
                        del self._events[prop_id]
                    # 也删时间线
                    for nid, tline in list(self._timeline.items()):
                        self._timeline[nid] = [
                            t for t in tline if t.event_id != event_id
                        ]
                    return True
        return False
