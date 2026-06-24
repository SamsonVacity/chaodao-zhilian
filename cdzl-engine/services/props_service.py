"""
道具管理服务 — CRUD + 生命周期事件 + 状态自动更新 + 时间线
"""
import logging
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

# 道具事件类型 → 新状态映射
EVENT_STATUS_MAP = {
    "acquired": "possessed",
    "lost": "lost",
    "destroyed": "destroyed",
    "hidden": "hidden",
    "used": "possessed",
    "transformed": "transformed",
}


class PropsService:
    """道具管理：CRUD、事件追踪、时间线"""

    def __init__(self):
        self._props: Dict[str, Dict] = {}
        self._events: Dict[str, List[Dict]] = {}  # prop_id -> events

    def _now(self) -> str:
        return datetime.utcnow().isoformat()

    def _uid(self) -> str:
        return str(uuid.uuid4())

    # ─────────────────── Prop CRUD ───────────────────

    async def list_all(self, novel_id: str, user_id: str) -> List[Dict]:
        props = [
            p for p in self._props.values()
            if p["novel_id"] == novel_id
        ]
        return props

    async def get_one(self, prop_id: str, user_id: str) -> Optional[Dict]:
        return self._props.get(prop_id)

    async def create(self, user_id: str, data: Dict) -> Dict:
        pid = self._uid()
        now = self._now()
        prop = {
            "id": pid,
            "novel_id": data["novel_id"],
            "user_id": user_id,
            "name": data.get("name", ""),
            "description": data.get("description", ""),
            "prop_type": data.get("prop_type", "item"),
            "status": data.get("status", "available"),
            "owner_character_id": data.get("owner_character_id"),
            "location_id": data.get("location_id"),
            "chapter_introduced": data.get("chapter_introduced"),
            "properties": json.dumps(data.get("properties", {})) if isinstance(data.get("properties"), dict) else data.get("properties", "{}"),
            "created_at": now,
            "updated_at": now,
        }
        self._props[pid] = prop
        self._events[pid] = []
        logger.info(f"Prop created: {pid} ({prop['name']})")
        return prop

    async def update(self, user_id: str, prop_id: str, data: Dict) -> Optional[Dict]:
        prop = self._props.get(prop_id)
        if not prop:
            return None
        updatable = ["name", "description", "prop_type", "status",
                       "owner_character_id", "location_id", "chapter_introduced"]
        for key in updatable:
            if key in data:
                prop[key] = data[key]
        if "properties" in data:
            prop["properties"] = json.dumps(data["properties"]) if isinstance(data["properties"], dict) else data["properties"]
        prop["updated_at"] = self._now()
        self._props[prop_id] = prop
        return prop

    async def delete(self, user_id: str, prop_id: str) -> bool:
        if prop_id in self._props:
            del self._props[prop_id]
            self._events.pop(prop_id, None)
            return True
        return False

    # ─────────────────── Events ───────────────────

    async def add_event(self, user_id: str, prop_id: str, data: Dict) -> Optional[Dict]:
        """添加道具事件，自动更新道具状态"""
        prop = self._props.get(prop_id)
        if not prop:
            return None

        event_type = data.get("event_type", "acquired")
        event = {
            "id": self._uid(),
            "prop_id": prop_id,
            "event_type": event_type,
            "chapter_number": data.get("chapter_number", 0),
            "description": data.get("description", ""),
            "from_character_id": data.get("from_character_id"),
            "to_character_id": data.get("to_character_id"),
            "from_location_id": data.get("from_location_id"),
            "to_location_id": data.get("to_location_id"),
            "created_at": self._now(),
        }

        if prop_id not in self._events:
            self._events[prop_id] = []
        self._events[prop_id].append(event)

        # 自动更新道具状态
        new_status = EVENT_STATUS_MAP.get(event_type)
        if new_status:
            prop["status"] = new_status
            prop["updated_at"] = self._now()
            self._props[prop_id] = prop

        # 自动更新所有权/位置
        if data.get("to_character_id"):
            prop["owner_character_id"] = data["to_character_id"]
        if data.get("to_location_id"):
            prop["location_id"] = data["to_location_id"]

        return event

    async def list_events(self, user_id: str, prop_id: str) -> List[Dict]:
        events = self._events.get(prop_id, [])
        events.sort(key=lambda e: e.get("chapter_number", 0))
        return events

    # ─────────────────── Timeline ───────────────────

    async def get_timeline(self, user_id: str, prop_id: str) -> Dict:
        """获取道具完整时间线"""
        prop = self._props.get(prop_id)
        if not prop:
            return {"error": "Prop not found"}

        events = self._events.get(prop_id, [])
        events.sort(key=lambda e: e.get("chapter_number", 0))

        timeline = []
        current_status = "available"
        for e in events:
            current_status = EVENT_STATUS_MAP.get(e["event_type"], current_status)
            timeline.append({
                "chapter": e["chapter_number"],
                "event": e["event_type"],
                "status_after": current_status,
                "description": e["description"],
            })

        return {
            "prop_id": prop_id,
            "prop_name": prop.get("name", ""),
            "current_status": prop.get("status", ""),
            "total_events": len(events),
            "timeline": timeline,
        }


# 全局单例
_props_service: Optional[PropsService] = None


def get_props_service() -> PropsService:
    global _props_service
    if _props_service is None:
        _props_service = PropsService()
    return _props_service
