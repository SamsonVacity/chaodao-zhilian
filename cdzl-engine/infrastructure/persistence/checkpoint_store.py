"""FileCheckpointStore — 基于 JSON 文件的检查点持久化"""

import json
import os
import uuid
from typing import Any, Dict, List, Optional


class FileCheckpointStore:
    """JSON 文件持久化的检查点存储"""

    def __init__(self, storage_dir: str = None):
        if storage_dir is None:
            storage_dir = os.path.join(os.path.dirname(__file__), "..", "..", "data", "checkpoints")
        self.storage_dir = storage_dir
        os.makedirs(self.storage_dir, exist_ok=True)
        self._heads: Dict[str, str] = {}  # novel_id → head checkpoint id

    def _file_path(self, novel_id: str) -> str:
        return os.path.join(self.storage_dir, f"{novel_id}.json")

    def save(self, novel_id: str, checkpoint: Any) -> str:
        """保存检查点"""
        cid = str(uuid.uuid4())[:8]
        data = {
            "id": cid,
            "novel_id": novel_id,
            "chapter_number": getattr(checkpoint, "chapter_number", 0),
            "trigger_type": getattr(checkpoint, "trigger_type", "manual"),
            "parent_id": getattr(checkpoint, "parent_id", None),
            "story_state": getattr(checkpoint, "story_state", {}),
            "active_foreshadows": getattr(checkpoint, "active_foreshadows", []),
            "created_at": getattr(checkpoint, "created_at", None),
            "character_masks": getattr(checkpoint, "character_masks", {}),
            "emotion_ledger": getattr(checkpoint, "emotion_ledger", None),
        }

        # 追加到文件
        filepath = self._file_path(novel_id)
        all_checkpoints = self._load_all(novel_id)
        all_checkpoints.append(data)

        with open(filepath, "w", encoding="utf-8") as f:
            json.dump(all_checkpoints, f, ensure_ascii=False, indent=2, default=str)

        self._heads[novel_id] = cid
        return cid

    def load(self, novel_id: str, checkpoint_id: str) -> Optional[Dict]:
        """加载指定检查点"""
        all_checkpoints = self._load_all(novel_id)
        for cp in all_checkpoints:
            if cp["id"] == checkpoint_id:
                return cp
        return None

    def get_head(self, novel_id: str) -> Optional[str]:
        """获取最新检查点 ID"""
        if novel_id in self._heads:
            return self._heads[novel_id]
        all_checkpoints = self._load_all(novel_id)
        if all_checkpoints:
            head = all_checkpoints[-1]["id"]
            self._heads[novel_id] = head
            return head
        return None

    def set_head(self, novel_id: str, checkpoint_id: str):
        """设置 HEAD 指针"""
        self._heads[novel_id] = checkpoint_id

    def list_checkpoints(self, novel_id: str) -> List[Dict]:
        """列出所有检查点"""
        return self._load_all(novel_id)

    def _load_all(self, novel_id: str) -> List[Dict]:
        """加载小说的全部检查点"""
        filepath = self._file_path(novel_id)
        if not os.path.exists(filepath):
            return []
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                return json.load(f)
        except (json.JSONDecodeError, FileNotFoundError):
            return []
