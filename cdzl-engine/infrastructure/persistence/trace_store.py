"""FileTraceStore — 写作轨迹/遥测数据持久化"""

import json
import os
from typing import Any, Dict, List, Optional


class FileTraceStore:
    """JSON 文件持久化的写作轨迹存储"""

    def __init__(self, storage_dir: str = None):
        if storage_dir is None:
            storage_dir = os.path.join(os.path.dirname(__file__), "..", "..", "data", "traces")
        self.storage_dir = storage_dir
        os.makedirs(self.storage_dir, exist_ok=True)

    def _file_path(self, novel_id: str) -> str:
        return os.path.join(self.storage_dir, f"{novel_id}_traces.json")

    def save_trace(self, novel_id: str, chapter_number: int, telemetry: Dict):
        """保存一章的遥测数据"""
        filepath = self._file_path(novel_id)
        all_traces = self._load_all(novel_id)

        # 按章节去重
        existing = [t for t in all_traces if t.get("chapter_number") != chapter_number]
        existing.append({
            "chapter_number": chapter_number,
            "telemetry": telemetry,
        })

        with open(filepath, "w", encoding="utf-8") as f:
            json.dump(existing, f, ensure_ascii=False, indent=2, default=str)

    def get_trace(self, novel_id: str, chapter_number: int) -> Optional[Dict]:
        """获取一章的遥测数据"""
        all_traces = self._load_all(novel_id)
        for trace in all_traces:
            if trace.get("chapter_number") == chapter_number:
                return trace
        return None

    def get_all_traces(self, novel_id: str) -> List[Dict]:
        """获取全部遥测数据"""
        return self._load_all(novel_id)

    def _load_all(self, novel_id: str) -> List[Dict]:
        filepath = self._file_path(novel_id)
        if not os.path.exists(filepath):
            return []
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                return json.load(f)
        except (json.JSONDecodeError, FileNotFoundError):
            return []
