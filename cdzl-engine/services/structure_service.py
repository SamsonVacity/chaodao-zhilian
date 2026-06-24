"""
Structure Service — 故事结构树
Port from: cdzl-plotpilot/src/modules/structure/structure.service.ts
"""
import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Optional, List, Dict, Any

from application.interfaces import IDatabaseClient

logger = logging.getLogger(__name__)


class StructureService:
    """故事结构树服务 — 层级节点管理"""

    def __init__(self, db: IDatabaseClient = None):
        self.db = db

    async def _check_novel(self, novel_id: str, user_id: str) -> Optional[Dict]:
        novel = await self._db_find_one("novels", {"id": novel_id, "user_id": user_id})
        if not novel:
            raise ValueError("Novel not found")
        return novel

    # ========================================================================
    # Tree
    # ========================================================================

    async def get_tree(self, user_id: str, novel_id: str) -> Dict:
        """获取结构树"""
        await self._check_novel(novel_id, user_id)

        flat = await self._db_find(
            "story_structure_nodes",
            {"novel_id": novel_id, "user_id": user_id},
            order_by="sort_order ASC",
        )

        return {"nodes": self._build_tree(flat, None)}

    def _build_tree(self, flat: List[Dict], parent_id: Optional[str]) -> List[Dict]:
        """递归构建树结构"""
        return [
            {
                "id": node.get("id", ""),
                "parent_id": node.get("parent_id"),
                "node_type": node.get("node_type", ""),
                "title": node.get("title", ""),
                "description": node.get("description", ""),
                "sort_order": node.get("sort_order", 0),
                "chapter_number": node.get("chapter_number"),
                "status": node.get("status", ""),
                "children": self._build_tree(flat, node.get("id")),
            }
            for node in flat
            if node.get("parent_id") == parent_id
        ]

    # ========================================================================
    # Node CRUD
    # ========================================================================

    async def create_node(self, user_id: str, data: Dict) -> Dict:
        """创建结构节点"""
        novel_id = data.get("novel_id", "")
        await self._check_novel(novel_id, user_id)

        parent_id = data.get("parent_id")
        if parent_id:
            parent = await self._db_find_one(
                "story_structure_nodes",
                {"id": parent_id, "novel_id": novel_id, "user_id": user_id},
            )
            if not parent:
                raise ValueError("Parent node not found")

        # 自动分配 sort_order
        sort_order = data.get("sort_order")
        if sort_order is None:
            max_order = await self._get_max_sort_order(novel_id, user_id, parent_id)
            sort_order = max_order + 1

        now = self._now()
        node = {
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "novel_id": novel_id,
            "parent_id": parent_id,
            "node_type": data.get("node_type", "scene"),
            "title": data.get("title", ""),
            "description": data.get("description", ""),
            "sort_order": sort_order,
            "chapter_number": data.get("chapter_number"),
            "status": data.get("status", "draft"),
            "created_at": now,
            "updated_at": now,
        }
        await self._db_insert("story_structure_nodes", node)
        return node

    async def _get_max_sort_order(self, novel_id: str, user_id: str, parent_id: Optional[str]) -> int:
        """获取同级最大排序号"""
        siblings = await self._db_find(
            "story_structure_nodes",
            {"novel_id": novel_id, "user_id": user_id, "parent_id": parent_id},
        )
        if not siblings:
            return -1
        return max(s.get("sort_order", 0) for s in siblings)

    async def update_node(self, user_id: str, node_id: str, data: Dict) -> Optional[Dict]:
        """更新结构节点"""
        node = await self._db_find_one("story_structure_nodes", {"id": node_id, "user_id": user_id})
        if not node:
            return None

        for key in ["node_type", "title", "description", "sort_order", "chapter_number", "status", "parent_id"]:
            if key in data:
                node[key] = data[key]

        node["updated_at"] = self._now()
        await self._db_update("story_structure_nodes", {"id": node_id}, node)
        return node

    async def delete_node(self, user_id: str, node_id: str) -> Dict:
        """删除节点及其子节点"""
        node = await self._db_find_one("story_structure_nodes", {"id": node_id, "user_id": user_id})
        if not node:
            raise ValueError("Node not found")

        # 递归删除所有子节点
        deleted_count = await self._delete_recursive(node_id)

        return {"deleted": True, "deleted_count": deleted_count}

    async def _delete_recursive(self, parent_id: str) -> int:
        """递归删除节点"""
        children = await self._db_find("story_structure_nodes", {"parent_id": parent_id})
        count = 0
        for child in children:
            count += await self._delete_recursive(child["id"])

        await self._db_delete("story_structure_nodes", {"id": parent_id})
        return count + 1

    async def reorder_nodes(self, user_id: str, data: Dict) -> Dict:
        """重排序节点"""
        node_orders = data.get("node_orders", [])  # [{id, sort_order}, ...]
        if not node_orders:
            raise ValueError("No node orders provided")

        updated = 0
        for item in node_orders:
            node = await self._db_find_one("story_structure_nodes", {"id": item["id"], "user_id": user_id})
            if node:
                node["sort_order"] = item.get("sort_order", 0)
                node["updated_at"] = self._now()
                await self._db_update("story_structure_nodes", {"id": item["id"]}, node)
                updated += 1

        return {"updated": updated}

    # ========================================================================
    # DB helpers
    # ========================================================================

    async def _db_find(self, table: str, where: Dict, order_by: str = None) -> List[Dict]:
        if self.db:
            return await self.db.find(table, where, order_by)
        return []

    async def _db_find_one(self, table: str, where: Dict) -> Optional[Dict]:
        if self.db:
            return await self.db.find_one(table, where)
        return None

    async def _db_insert(self, table: str, entity: Dict) -> None:
        if self.db:
            await self.db.insert(table, entity)

    async def _db_update(self, table: str, where: Dict, entity: Dict) -> None:
        if self.db:
            await self.db.update(table, where, entity)

    async def _db_delete(self, table: str, where: Dict) -> None:
        if self.db:
            await self.db.delete(table, where)

    @staticmethod
    def _now() -> str:
        return datetime.now(timezone.utc).isoformat()
