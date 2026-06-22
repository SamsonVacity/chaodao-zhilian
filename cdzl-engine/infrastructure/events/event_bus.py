"""EventBus — 引擎事件总线 (发布/订阅)"""

from __future__ import annotations

import asyncio
import logging
from enum import Enum
from typing import Any, Callable, Dict, List

logger = logging.getLogger(__name__)


class EventType(str, Enum):
    CHAPTER_WRITTEN = "chapter_written"
    GUARDRAIL_FAILED = "guardrail_failed"
    FORESHADOW_TRIGGERED = "foreshadow_triggered"
    CHECKPOINT_CREATED = "checkpoint_created"
    PIPELINE_ERROR = "pipeline_error"
    NOVEL_STARTED = "novel_started"
    NOVEL_COMPLETED = "novel_completed"
    NOVEL_PAUSED = "novel_paused"


EventHandler = Callable[[EventType, Dict[str, Any]], None]


class EventBus:
    """内存中的发布/订阅事件总线"""

    def __init__(self):
        self._subscribers: Dict[EventType, List[EventHandler]] = {et: [] for et in EventType}
        self._global_subscribers: List[EventHandler] = []

    def subscribe(self, event_type: EventType, handler: EventHandler):
        """订阅特定事件类型"""
        self._subscribers.setdefault(event_type, []).append(handler)

    def subscribe_all(self, handler: EventHandler):
        """订阅所有事件"""
        self._global_subscribers.append(handler)

    def publish(self, event_type: EventType, payload: Dict[str, Any]):
        """发布事件"""
        # 通知特定订阅者
        for handler in self._subscribers.get(event_type, []):
            try:
                handler(event_type, payload)
            except Exception as e:
                logger.error(f"Event handler error [{event_type}]: {e}")

        # 通知全局订阅者
        for handler in self._global_subscribers:
            try:
                handler(event_type, payload)
            except Exception as e:
                logger.error(f"Global event handler error [{event_type}]: {e}")

        logger.debug(f"Event published: {event_type.value} | payload keys: {list(payload.keys())}")


# 全局单例
bus = EventBus()
