"""
章节元素关联服务 — 将角色/地点/道具/事件关联到具体章节
"""
import logging
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)


class ChapterElementService:
    """章节元素关联：将各类元素绑定到章节"""

    def __init__(self):
        self._elements: Dict[str, Dict] = {}

    def _now(self) -> str:
        return datetime.utcnow().isoformat()

    def _uid(self) -> str:
        return str(uuid.uuid4())

    async def list_by_chapter(self, novel_id: str, chapter_number: int,
                               user_id: str, element_type: Optional[str] = None) -> List[Dict]:
        elements = [
            e for e in self._elements.values()
            if e["novel_id"] == novel_id and e["chapter_number"] == chapter_number
        ]
        if element_type:
            elements = [e for e in elements if e["element_type"] == element_type]
        return elements

    async def create(self, novel_id: str, chapter_number: int, data: Dict, user_id: str) -> Dict:
        eid = self._uid()
        element = {
            "id": eid,
            "novel_id": novel_id,
            "user_id": user_id,
            "chapter_number": chapter_number,
            "element_type": data.get("element_type", "character"),  # character/location/prop/event
            "element_id": data.get("element_id", ""),
            "element_name": data.get("element_name", ""),
            "role_in_chapter": data.get("role_in_chapter", ""),  # major/minor/mentioned
            "notes": data.get("notes", ""),
            "created_at": self._now(),
            "updated_at": self._now(),
        }
        self._elements[eid] = element
        return element

    async def update(self, element_id: str, data: Dict, user_id: str) -> Optional[Dict]:
        el = self._elements.get(element_id)
        if not el:
            return None
        for key in ("element_type", "element_id", "element_name", "role_in_chapter", "notes"):
            if key in data:
                el[key] = data[key]
        el["updated_at"] = self._now()
        self._elements[element_id] = el
        return el

    async def delete(self, element_id: str, user_id: str) -> bool:
        if element_id in self._elements:
            del self._elements[element_id]
            return True
        return False


# 全局单例
_chapter_element_service: Optional[ChapterElementService] = None


def get_chapter_element_service() -> ChapterElementService:
    global _chapter_element_service
    if _chapter_element_service is None:
        _chapter_element_service = ChapterElementService()
    return _chapter_element_service
