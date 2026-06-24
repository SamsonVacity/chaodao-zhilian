"""
检查点服务 — 版本控制：手动/自动创建检查点、快照、恢复、对比
"""
import json
import logging
import uuid
from copy import deepcopy
from datetime import datetime
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)


class CheckpointService:
    """检查点：版本快照、恢复、差异对比"""

    def __init__(self):
        self._checkpoints: Dict[str, Dict] = {}
        self._snapshots: Dict[str, List[Dict]] = {}

    def _now(self) -> str:
        return datetime.utcnow().isoformat()

    def _uid(self) -> str:
        return str(uuid.uuid4())

    # ─────────────────── Checkpoint CRUD ───────────────────

    async def list_by_novel(self, novel_id: str, user_id: str) -> List[Dict]:
        cps = [
            c for c in self._checkpoints.values()
            if c["novel_id"] == novel_id
        ]
        cps.sort(key=lambda x: x["created_at"], reverse=True)
        return cps

    async def get_one(self, checkpoint_id: str, user_id: str) -> Optional[Dict]:
        return self._checkpoints.get(checkpoint_id)

    async def create(self, novel_id: str, data: Dict, user_id: str) -> Dict:
        cid = self._uid()
        now = self._now()
        cp = {
            "id": cid,
            "novel_id": novel_id,
            "user_id": user_id,
            "name": data.get("name", f"Checkpoint {now[:16]}"),
            "description": data.get("description", ""),
            "snapshot_type": data.get("snapshot_type", "manual"),
            "snapshot_count": 0,
            "created_at": now,
            "updated_at": now,
        }
        self._checkpoints[cid] = cp
        self._snapshots[cid] = []
        logger.info(f"Checkpoint created: {cid} (novel={novel_id})")
        return cp

    async def auto_create(self, novel_id: str, name: str = "", snapshot_type: str = "auto") -> Dict:
        """自动创建检查点（定时/里程碑触发）"""
        now = self._now()
        cid = self._uid()
        cp = {
            "id": cid,
            "novel_id": novel_id,
            "user_id": "system",
            "name": name or f"Auto Checkpoint {now[:16]}",
            "description": "Auto-generated checkpoint",
            "snapshot_type": snapshot_type,
            "snapshot_count": 0,
            "created_at": now,
            "updated_at": now,
        }
        self._checkpoints[cid] = cp
        self._snapshots[cid] = []

        # 自动创建快照
        snap = await self._create_snapshot_internal(cid, novel_id, "auto")
        if snap:
            cp["snapshot_count"] = 1
            cp["updated_at"] = self._now()

        logger.info(f"Auto checkpoint created: {cid} (novel={novel_id})")
        return cp

    async def delete(self, checkpoint_id: str, user_id: str) -> bool:
        if checkpoint_id not in self._checkpoints:
            return False
        del self._checkpoints[checkpoint_id]
        self._snapshots.pop(checkpoint_id, None)
        return True

    async def restore(self, checkpoint_id: str, user_id: str) -> Dict:
        """从检查点的最新快照恢复"""
        cp = self._checkpoints.get(checkpoint_id)
        if not cp:
            return {"error": "Checkpoint not found", "success": False}

        snaps = self._snapshots.get(checkpoint_id, [])
        if not snaps:
            return {"error": "No snapshots found in checkpoint", "success": False}

        latest = snaps[-1]
        return {
            "success": True,
            "checkpoint_id": checkpoint_id,
            "snapshot_id": latest["id"],
            "snapshot_data": latest["data"],
            "restored_at": self._now(),
            "message": f"Restored from snapshot {latest['id']}",
        }

    # ─────────────────── Snapshot ───────────────────

    async def _create_snapshot_internal(self, checkpoint_id: str, novel_id: str, snap_type: str) -> Optional[Dict]:
        """内部：创建快照（序列化当前状态）"""
        snap = {
            "id": self._uid(),
            "checkpoint_id": checkpoint_id,
            "novel_id": novel_id,
            "type": snap_type,
            "data": {
                "novel_id": novel_id,
                "timestamp": self._now(),
                # 占位：实际应序列化 novels + chapters + bible + planning
                "chapters": [],
                "bible_entries": [],
                "planning": {},
            },
            "created_at": self._now(),
        }
        if checkpoint_id not in self._snapshots:
            self._snapshots[checkpoint_id] = []
        self._snapshots[checkpoint_id].append(snap)
        return snap

    async def create_snapshot(self, checkpoint_id: str, data: Dict, user_id: str) -> Optional[Dict]:
        if checkpoint_id not in self._checkpoints:
            return None
        snap = {
            "id": self._uid(),
            "checkpoint_id": checkpoint_id,
            "novel_id": self._checkpoints[checkpoint_id]["novel_id"],
            "type": data.get("type", "manual"),
            "data": data.get("data", {}),
            "created_at": self._now(),
        }
        if checkpoint_id not in self._snapshots:
            self._snapshots[checkpoint_id] = []
        self._snapshots[checkpoint_id].append(snap)

        cp = self._checkpoints[checkpoint_id]
        cp["snapshot_count"] = len(self._snapshots[checkpoint_id])
        cp["updated_at"] = self._now()

        return snap

    async def list_snapshots(self, checkpoint_id: str, user_id: str) -> List[Dict]:
        return self._snapshots.get(checkpoint_id, [])

    async def get_snapshot(self, checkpoint_id: str, snapshot_id: str, user_id: str) -> Optional[Dict]:
        snaps = self._snapshots.get(checkpoint_id, [])
        for s in snaps:
            if s["id"] == snapshot_id:
                return s
        return None

    # ─────────────────── Compare ───────────────────

    async def compare_snapshots(self, checkpoint_id: str, from_snap_id: str, to_snap_id: str, user_id: str) -> Dict:
        """对比两个快照的差异"""
        snaps = self._snapshots.get(checkpoint_id, [])
        from_snap = next((s for s in snaps if s["id"] == from_snap_id), None)
        to_snap = next((s for s in snaps if s["id"] == to_snap_id), None)

        if not from_snap or not to_snap:
            return {"error": "Snapshot not found", "diff": {}}

        diff = self._deep_diff(from_snap.get("data", {}), to_snap.get("data", {}))
        return {
            "from_snapshot_id": from_snap_id,
            "to_snapshot_id": to_snap_id,
            "from_created_at": from_snap["created_at"],
            "to_created_at": to_snap["created_at"],
            "diff": diff,
        }

    def _deep_diff(self, a: Any, b: Any, path: str = "") -> Dict:
        """递归对比两个对象的差异"""
        diffs = {}
        if type(a) != type(b):
            diffs[path or "root"] = {"from": a, "to": b}
        elif isinstance(a, dict):
            all_keys = set(a.keys()) | set(b.keys())
            for k in all_keys:
                sub = self._deep_diff(a.get(k), b.get(k), f"{path}.{k}" if path else k)
                if sub:
                    diffs.update(sub)
        elif isinstance(a, list):
            if len(a) != len(b) or a != b:
                diffs[path or "root"] = {"from": a, "to": b}
        elif a != b:
            diffs[path or "root"] = {"from": a, "to": b}
        return diffs


# 全局单例
_checkpoint_service: Optional[CheckpointService] = None


def get_checkpoint_service() -> CheckpointService:
    global _checkpoint_service
    if _checkpoint_service is None:
        _checkpoint_service = CheckpointService()
    return _checkpoint_service
