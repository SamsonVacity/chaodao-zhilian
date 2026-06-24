"""
资源监控器 — CPU /内存/磁盘使用率实时监控
"""
from __future__ import annotations

import os
import time
from dataclasses import dataclass, field
from typing import Dict, Optional

try:
    import psutil
    HAS_PSUTIL = True
except ImportError:
    HAS_PSUTIL = False


@dataclass
class ResourceSnapshot:
    """资源快照"""
    timestamp: float = 0.0
    cpu_percent: float = 0.0
    memory_rss_mb: float = 0.0
    memory_percent: float = 0.0
    disk_usage_gb: float = 0.0
    disk_total_gb: float = 0.0
    disk_percent: float = 0.0
    open_fds: int = 0
    num_threads: int = 1


class ResourceMonitor:
    """进程资源使用监控"""

    def __init__(self, track_self: bool = True):
        self.track_self = track_self
        self._pid = os.getpid() if track_self else None
        self._history: list[ResourceSnapshot] = []
        self._max_history = 1000

    def snapshot(self) -> ResourceSnapshot:
        """采集当前资源快照"""
        snap = ResourceSnapshot(timestamp=time.time())

        if HAS_PSUTIL:
            # CPU
            snap.cpu_percent = psutil.cpu_percent(interval=0.1)

            # 内存 (当前进程)
            if self._pid:
                try:
                    proc = psutil.Process(self._pid)
                    mem = proc.memory_info()
                    snap.memory_rss_mb = mem.rss / (1024 * 1024)
                    snap.memory_percent = proc.memory_percent()
                    snap.open_fds = proc.num_fds() if hasattr(proc, 'num_fds') else 0
                    snap.num_threads = proc.num_threads()
                except (psutil.NoSuchProcess, psutil.AccessDenied):
                    pass

            # 系统内存
            mem_info = psutil.virtual_memory()
            if snap.memory_percent == 0.0:
                snap.memory_percent = mem_info.percent

            # 磁盘
            disk = psutil.disk_usage(os.getcwd())
            snap.disk_usage_gb = disk.used / (1024 ** 3)
            snap.disk_total_gb = disk.total / (1024 ** 3)
            snap.disk_percent = disk.percent
        else:
            # psutil 不可用时的 fallback
            pass

        self._history.append(snap)
        if len(self._history) > self._max_history:
            self._history = self._history[-self._max_history:]

        return snap

    def get_history(self, limit: int = 100) -> list[ResourceSnapshot]:
        """获取历史快照"""
        return self._history[-limit:]

    def get_average(self, metric: str, limit: int = 10) -> float:
        """获取指定指标的平均值"""
        history = self._history[-limit:] if len(self._history) >= limit else self._history
        if not history:
            return 0.0
        values = [getattr(s, metric, 0.0) for s in history]
        return sum(values) / len(values)

    def is_healthy(self, cpu_threshold: float = 90.0, mem_threshold: float = 90.0) -> bool:
        """判断资源是否健康"""
        snap = self.snapshot()
        return snap.cpu_percent < cpu_threshold and snap.memory_percent < mem_threshold
