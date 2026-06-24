"""
缓存存储 — TTL 缓存支持

轻量内存缓存，支持过期、LRU 淘汰
"""
from __future__ import annotations

import asyncio
import time
from collections import OrderedDict
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Callable, Dict, List, Optional, Tuple


class CachePolicy(str, Enum):
    LRU = "lru"
    TTL = "ttl"
    NONE = "none"


@dataclass
class CacheEntry:
    """缓存条目"""
    key: str
    value: Any
    created_at: float = 0.0
    expires_at: float = 0.0
    hit_count: int = 0


class CacheStorage:
    """TTL + LRU 内存缓存"""

    def __init__(
        self,
        max_size: int = 1000,
        default_ttl: float = 300.0,
        policy: CachePolicy = CachePolicy.LRU,
    ):
        self._data: OrderedDict[str, CacheEntry] = OrderedDict()
        self._max_size = max_size
        self._default_ttl = default_ttl
        self._policy = policy

    def get(self, key: str) -> Optional[Any]:
        """获取缓存值"""
        entry = self._data.get(key)
        if entry is None:
            return None

        # 检查 TTL 过期
        if entry.expires_at > 0 and time.time() > entry.expires_at:
            del self._data[key]
            return None

        # LRU: 移动到末尾
        if self._policy == CachePolicy.LRU:
            self._data.move_to_end(key)

        entry.hit_count += 1
        return entry.value

    def set(self, key: str, value: Any, ttl: Optional[float] = None) -> None:
        """设置缓存值"""
        now = time.time()
        expires = now + (ttl if ttl is not None else self._default_ttl)

        entry = CacheEntry(
            key=key,
            value=value,
            created_at=now,
            expires_at=expires,
        )
        self._data[key] = entry
        self._data.move_to_end(key)

        # 淘汰：超过最大容量
        while len(self._data) > self._max_size:
            self._evict_one()

    def delete(self, key: str) -> bool:
        """删除缓存"""
        if key in self._data:
            del self._data[key]
            return True
        return False

    def clear(self) -> None:
        """清空缓存"""
        self._data.clear()

    def has(self, key: str) -> bool:
        """检查键是否存在且未过期"""
        return self.get(key) is not None

    def get_or_set(
        self, key: str, factory: Callable[[], Any], ttl: Optional[float] = None
    ) -> Any:
        """获取或设置缓存"""
        value = self.get(key)
        if value is not None:
            return value
        value = factory()
        self.set(key, value, ttl)
        return value

    async def aget_or_set(
        self, key: str, factory: Callable[[], Any], ttl: Optional[float] = None
    ) -> Any:
        """异步获取或设置"""
        value = self.get(key)
        if value is not None:
            return value
        if asyncio.iscoroutinefunction(factory):
            value = await factory()
        else:
            value = factory()
        self.set(key, value, ttl)
        return value

    def _valid_count(self) -> int:
        """返回有效（未过期）条目数"""
        now = time.time()
        return sum(
            1 for e in self._data.values()
            if e.expires_at == 0 or now <= e.expires_at
        )

    def stats(self) -> Dict[str, Any]:
        """缓存统计"""
        total_hits = sum(e.hit_count for e in self._data.values())
        return {
            "size": self._valid_count(),
            "max_size": self._max_size,
            "total_hits": total_hits,
            "policy": self._policy.value,
            "default_ttl": self._default_ttl,
        }

    def cleanup_expired(self) -> int:
        """清理过期条目"""
        now = time.time()
        expired = [
            k for k, e in self._data.items()
            if e.expires_at > 0 and now > e.expires_at
        ]
        for k in expired:
            del self._data[k]
        return len(expired)

    def _evict_one(self) -> None:
        """淘汰一个条目"""
        if self._policy == CachePolicy.LRU:
            self._data.popitem(last=False)
        else:
            # 淘汰最旧
            self._data.popitem(last=False)

    def __len__(self) -> int:
        return self._valid_count()

    def __contains__(self, key: str) -> bool:
        return self.has(key)
