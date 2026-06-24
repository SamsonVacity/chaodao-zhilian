"""
知识法典服务 — 结构化知识管理：条目 CRUD + 分类 + 全文搜索
"""
import logging
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

ENTRY_TYPES = ["character", "location", "item", "event", "concept", "rule"]


class CodexService:
    """知识法典：结构化知识管理、分类、全文搜索"""

    def __init__(self):
        self._entries: Dict[str, Dict] = {}

    def _now(self) -> str:
        return datetime.utcnow().isoformat()

    def _uid(self) -> str:
        return str(uuid.uuid4())

    # ─────────────────── CRUD ───────────────────

    async def list_by_novel(self, novel_id: str) -> List[Dict]:
        entries = [e for e in self._entries.values() if e["novel_id"] == novel_id]
        entries.sort(key=lambda e: (e.get("sort_order", 0), e.get("title", "")))
        return entries

    async def get_one(self, entry_id: str) -> Optional[Dict]:
        return self._entries.get(entry_id)

    async def create(self, data: Dict) -> Dict:
        eid = self._uid()
        entry = {
            "id": eid,
            "novel_id": data["novel_id"],
            "user_id": data.get("user_id", ""),
            "entry_type": data.get("entry_type", "concept"),
            "title": data.get("title", ""),
            "content": data.get("content", ""),
            "tags": data.get("tags", []),
            "sort_order": data.get("sort_order", 0),
            "created_at": self._now(),
            "updated_at": self._now(),
        }
        self._entries[eid] = entry
        return entry

    async def update(self, entry_id: str, data: Dict) -> Optional[Dict]:
        entry = self._entries.get(entry_id)
        if not entry:
            return None
        for key in ("entry_type", "title", "content", "tags", "sort_order"):
            if key in data:
                entry[key] = data[key]
        entry["updated_at"] = self._now()
        self._entries[entry_id] = entry
        return entry

    async def delete(self, entry_id: str) -> bool:
        if entry_id in self._entries:
            del self._entries[entry_id]
            return True
        return False

    # ─────────────────── Categories ───────────────────

    async def list_categories(self, novel_id: str) -> List[Dict]:
        """列出所有分类及其条目数量"""
        entries = [e for e in self._entries.values() if e["novel_id"] == novel_id]
        cat_count: Dict[str, int] = {}
        for e in entries:
            t = e.get("entry_type", "concept")
            cat_count[t] = cat_count.get(t, 0) + 1

        return [
            {"type": t, "label": self._type_label(t), "count": cat_count.get(t, 0)}
            for t in ENTRY_TYPES
        ]

    # ─────────────────── Search ───────────────────

    async def search(self, novel_id: str, query: str) -> List[Dict]:
        """全文搜索：title + content ILIKE"""
        q = query.lower()
        results = []
        for e in self._entries.values():
            if e["novel_id"] != novel_id:
                continue
            if q in e["title"].lower() or q in e["content"].lower():
                results.append(e)
        return results

    @staticmethod
    def _type_label(t: str) -> str:
        labels = {
            "character": "角色",
            "location": "地点",
            "item": "道具",
            "event": "事件",
            "concept": "概念",
            "rule": "规则",
        }
        return labels.get(t, t)


# 全局单例
_codex_service: Optional[CodexService] = None


def get_codex_service() -> CodexService:
    global _codex_service
    if _codex_service is None:
        _codex_service = CodexService()
    return _codex_service
