"""
故事汇合点服务 — 多线汇聚管理
"""
import logging
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)


class ConfluenceService:
    """故事汇合点：多线汇聚计划与跟踪"""

    def __init__(self):
        self._points: Dict[str, Dict] = {}

    def _now(self) -> str:
        return datetime.utcnow().isoformat()

    def _uid(self) -> str:
        return str(uuid.uuid4())

    async def list_by_novel(self, novel_id: str, user_id: str) -> List[Dict]:
        points = [p for p in self._points.values() if p["novel_id"] == novel_id]
        points.sort(key=lambda p: p.get("planned_chapter", 0))
        return points

    async def get_one(self, point_id: str, user_id: str) -> Optional[Dict]:
        return self._points.get(point_id)

    async def create(self, novel_id: str, data: Dict, user_id: str) -> Dict:
        pid = self._uid()
        point = {
            "id": pid,
            "novel_id": novel_id,
            "user_id": user_id,
            "title": data.get("title", ""),
            "description": data.get("description", ""),
            "storylines": data.get("storylines", []),  # 参与的故事线 ID 列表
            "planned_chapter": data.get("planned_chapter", 0),
            "actual_chapter": data.get("actual_chapter"),
            "status": data.get("status", "planned"),  # planned/resolved
            "resolution_note": data.get("resolution_note", ""),
            "created_at": self._now(),
            "updated_at": self._now(),
        }
        self._points[pid] = point
        return point

    async def update(self, point_id: str, data: Dict, user_id: str) -> Optional[Dict]:
        point = self._points.get(point_id)
        if not point:
            return None
        for key in ("title", "description", "storylines", "planned_chapter",
                      "actual_chapter", "status", "resolution_note"):
            if key in data:
                point[key] = data[key]
        point["updated_at"] = self._now()
        self._points[point_id] = point
        return point

    async def delete(self, point_id: str, user_id: str) -> bool:
        if point_id in self._points:
            del self._points[point_id]
            return True
        return False

    async def resolve(self, point_id: str, data: Dict, user_id: str) -> Optional[Dict]:
        """标记汇合点已解决"""
        point = self._points.get(point_id)
        if not point:
            return None
        point["status"] = "resolved"
        point["actual_chapter"] = data.get("actual_chapter")
        point["resolution_note"] = data.get("resolution_note", "")
        point["updated_at"] = self._now()
        self._points[point_id] = point
        return point


# 全局单例
_confluence_service: Optional[ConfluenceService] = None


def get_confluence_service() -> ConfluenceService:
    global _confluence_service
    if _confluence_service is None:
        _confluence_service = ConfluenceService()
    return _confluence_service
