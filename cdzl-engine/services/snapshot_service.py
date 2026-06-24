"""
统一快照服务 — 故事状态版本控制
"""
import logging
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)


class SnapshotService:
    """统一快照：故事引擎状态快照、回滚"""

    def __init__(self):
        self._snapshots: Dict[str, List[Dict]] = {}  # novel_id -> snapshots

    def _now(self) -> str:
        return datetime.utcnow().isoformat()

    def _uid(self) -> str:
        return str(uuid.uuid4())

    async def list_snapshots(self, user_id: str, novel_id: str) -> List[Dict]:
        snaps = self._snapshots.get(novel_id, [])
        snaps.sort(key=lambda s: s["created_at"], reverse=True)
        return snaps

    async def get_snapshot(self, user_id: str, novel_id: str, snapshot_id: str) -> Optional[Dict]:
        snaps = self._snapshots.get(novel_id, [])
        for s in snaps:
            if s["id"] == snapshot_id:
                return s
        return None

    async def create_snapshot(self, user_id: str, data: Dict) -> Dict:
        novel_id = data.get("novel_id", "")
        snap = {
            "id": self._uid(),
            "novel_id": novel_id,
            "user_id": user_id,
            "branch_name": data.get("branch_name", "main"),
            "label": data.get("label", ""),
            "story_state": data.get("story_state", {}),
            "character_masks": data.get("character_masks", {}),
            "emotion_ledger": data.get("emotion_ledger", {}),
            "foreshadow_state": data.get("foreshadow_state", {}),
            "bible_state": data.get("bible_state", {}),
            "created_at": self._now(),
        }
        if novel_id not in self._snapshots:
            self._snapshots[novel_id] = []
        self._snapshots[novel_id].append(snap)
        logger.info(f"Snapshot created: {snap['id']} (novel={novel_id})")
        return snap

    async def rollback(self, user_id: str, novel_id: str, snapshot_id: str) -> Dict:
        """回滚到指定快照"""
        snap = await self.get_snapshot(user_id, novel_id, snapshot_id)
        if not snap:
            return {"error": "Snapshot not found", "success": False}

        return {
            "success": True,
            "snapshot_id": snapshot_id,
            "novel_id": novel_id,
            "branch_name": snap.get("branch_name", "main"),
            "story_state": snap.get("story_state", {}),
            "character_masks": snap.get("character_masks", {}),
            "emotion_ledger": snap.get("emotion_ledger", {}),
            "foreshadow_state": snap.get("foreshadow_state", {}),
            "bible_state": snap.get("bible_state", {}),
            "rolled_back_at": self._now(),
            "message": f"Rolled back to snapshot {snapshot_id}",
        }

    async def delete_snapshot(self, user_id: str, novel_id: str, snapshot_id: str) -> bool:
        snaps = self._snapshots.get(novel_id, [])
        self._snapshots[novel_id] = [s for s in snaps if s["id"] != snapshot_id]
        return True


# 全局单例
_snapshot_service: Optional[SnapshotService] = None


def get_snapshot_service() -> SnapshotService:
    global _snapshot_service
    if _snapshot_service is None:
        _snapshot_service = SnapshotService()
    return _snapshot_service
