"""
编年史服务 — 双螺旋时间线：事件 CRUD + Helix A/B 构建
"""
import logging
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)


class ChroniclesService:
    """编年史：双螺旋时间线（Helix A: 情节/世界, Helix B: 角色）"""

    def __init__(self):
        self._events: Dict[str, Dict] = {}
        self._snapshots: Dict[str, List[Dict]] = {}  # novel_id -> snapshots

    def _now(self) -> str:
        return datetime.utcnow().isoformat()

    def _uid(self) -> str:
        return str(uuid.uuid4())

    # ─────────────────── Events CRUD ───────────────────

    async def list_events(self, novel_id: str, user_id: str,
                           chapter_number: Optional[int] = None,
                           event_type: Optional[str] = None) -> List[Dict]:
        events = [e for e in self._events.values() if e["novel_id"] == novel_id]
        if chapter_number is not None:
            events = [e for e in events if e["chapter_number"] == chapter_number]
        if event_type:
            events = [e for e in events if e["event_type"] == event_type]
        events.sort(key=lambda e: (e.get("chapter_number", 0), e.get("sort_order", 0)))
        return events

    async def get_event(self, event_id: str, user_id: str) -> Optional[Dict]:
        return self._events.get(event_id)

    async def create_event(self, user_id: str, data: Dict) -> Dict:
        eid = self._uid()
        event = {
            "id": eid,
            "novel_id": data["novel_id"],
            "user_id": user_id,
            "chapter_number": data.get("chapter_number", 0),
            "event_type": data.get("event_type", "plot"),  # plot/world/character
            "helix": data.get("helix", "A"),  # A=情节/世界, B=角色
            "title": data.get("title", ""),
            "description": data.get("description", ""),
            "importance": data.get("importance", 3),  # 1-5
            "character_ids": data.get("character_ids", []),
            "location_ids": data.get("location_ids", []),
            "tags": data.get("tags", []),
            "sort_order": data.get("sort_order", 0),
            "created_at": self._now(),
            "updated_at": self._now(),
        }
        self._events[eid] = event
        return event

    async def update_event(self, event_id: str, user_id: str, data: Dict) -> Optional[Dict]:
        event = self._events.get(event_id)
        if not event:
            return None
        updatable = ["chapter_number", "event_type", "helix", "title", "description",
                       "importance", "character_ids", "location_ids", "tags", "sort_order"]
        for key in updatable:
            if key in data:
                event[key] = data[key]
        event["updated_at"] = self._now()
        self._events[event_id] = event
        return event

    async def delete_event(self, event_id: str, user_id: str) -> bool:
        if event_id in self._events:
            del self._events[event_id]
            return True
        return False

    # ─────────────────── Timeline ───────────────────

    async def get_timeline(self, novel_id: str, user_id: str) -> Dict:
        """构建双螺旋时间线"""
        events = [e for e in self._events.values() if e["novel_id"] == novel_id]
        helix_a = sorted(
            [e for e in events if e.get("helix") == "A"],
            key=lambda e: (e["chapter_number"], e["sort_order"])
        )
        helix_b = sorted(
            [e for e in events if e.get("helix") == "B"],
            key=lambda e: (e["chapter_number"], e["sort_order"])
        )

        return {
            "novel_id": novel_id,
            "helix_a": {
                "label": "情节与世界",
                "total": len(helix_a),
                "events": helix_a,
            },
            "helix_b": {
                "label": "角色事件",
                "total": len(helix_b),
                "events": helix_b,
            },
        }

    # ─────────────────── Snapshots ───────────────────

    async def list_snapshots(self, novel_id: str, user_id: str) -> List[Dict]:
        return self._snapshots.get(novel_id, [])

    async def create_snapshot(self, user_id: str, data: Dict) -> Dict:
        novel_id = data["novel_id"]
        snap = {
            "id": self._uid(),
            "novel_id": novel_id,
            "user_id": user_id,
            "label": data.get("label", ""),
            "description": data.get("description", ""),
            "chapter_number": data.get("chapter_number", 0),
            "event_count": len([e for e in self._events.values() if e["novel_id"] == novel_id]),
            "created_at": self._now(),
        }
        if novel_id not in self._snapshots:
            self._snapshots[novel_id] = []
        self._snapshots[novel_id].append(snap)
        return snap


# 全局单例
_chronicles_service: Optional[ChroniclesService] = None


def get_chronicles_service() -> ChroniclesService:
    global _chronicles_service
    if _chronicles_service is None:
        _chronicles_service = ChroniclesService()
    return _chronicles_service
