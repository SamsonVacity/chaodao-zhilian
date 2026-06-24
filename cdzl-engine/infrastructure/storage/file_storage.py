"""
文件存储 — 抽象文件 I/O

支持本地文件系统、未来可扩展 S3/MinIO
"""
from __future__ import annotations

import os
import shutil
from abc import ABC, abstractmethod
from dataclasses import dataclass
from enum import Enum
from pathlib import Path
from typing import BinaryIO, List, Optional


class StorageBackend(str, Enum):
    LOCAL = "local"
    MEMORY = "memory"


@dataclass
class StorageFile:
    """文件描述"""
    path: str
    size_bytes: int = 0
    mime_type: str = "application/octet-stream"
    created_at: float = 0.0


class BaseStorage(ABC):
    """存储抽象基类"""

    @abstractmethod
    async def write(self, path: str, content: bytes) -> str:
        """写入文件，返回存储路径"""
        ...

    @abstractmethod
    async def read(self, path: str) -> Optional[bytes]:
        """读取文件"""
        ...

    @abstractmethod
    async def delete(self, path: str) -> bool:
        """删除文件"""
        ...

    @abstractmethod
    async def exists(self, path: str) -> bool:
        """检查是否存在"""
        ...

    @abstractmethod
    async def list_dir(self, prefix: str = "") -> List[StorageFile]:
        """列出目录"""
        ...


class FileStorage(BaseStorage):
    """本地文件系统存储"""

    def __init__(self, base_dir: str = "./data/files"):
        self.base_dir = Path(base_dir)
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def _resolve(self, path: str) -> Path:
        """解析路径，防止路径穿越"""
        resolved = (self.base_dir / path).resolve()
        if not str(resolved).startswith(str(self.base_dir.resolve())):
            raise ValueError(f"非法路径: {path}")
        return resolved

    async def write(self, path: str, content: bytes) -> str:
        filepath = self._resolve(path)
        filepath.parent.mkdir(parents=True, exist_ok=True)
        filepath.write_bytes(content)
        return str(filepath.relative_to(self.base_dir))

    async def read(self, path: str) -> Optional[bytes]:
        filepath = self._resolve(path)
        if not filepath.exists():
            return None
        return filepath.read_bytes()

    async def delete(self, path: str) -> bool:
        filepath = self._resolve(path)
        if not filepath.exists():
            return False
        filepath.unlink()
        return True

    async def exists(self, path: str) -> bool:
        return self._resolve(path).exists()

    async def list_dir(self, prefix: str = "") -> List[StorageFile]:
        import time
        base = self._resolve(prefix) if prefix else self.base_dir
        if not base.exists():
            return []
        files = []
        for entry in base.rglob("*"):
            if entry.is_file():
                stat = entry.stat()
                files.append(StorageFile(
                    path=str(entry.relative_to(self.base_dir)),
                    size_bytes=stat.st_size,
                    created_at=stat.st_ctime,
                ))
        return files

    async def copy(self, src: str, dst: str) -> str:
        """复制文件"""
        src_path = self._resolve(src)
        dst_path = self._resolve(dst)
        dst_path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src_path, dst_path)
        return str(dst_path.relative_to(self.base_dir))
