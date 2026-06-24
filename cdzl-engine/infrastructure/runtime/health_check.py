"""
健康检查器 — 服务健康探针
"""
from __future__ import annotations

import asyncio
import time
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Callable, Dict, List, Optional, Tuple


class HealthStatus(str, Enum):
    HEALTHY = "healthy"
    DEGRADED = "degraded"
    UNHEALTHY = "unhealthy"
    STARTING = "starting"


@dataclass
class HealthReport:
    """健康检查报告"""
    status: HealthStatus = HealthStatus.HEALTHY
    uptime_seconds: float = 0.0
    checks: Dict[str, bool] = field(default_factory=dict)
    details: Dict[str, str] = field(default_factory=dict)
    timestamp: float = 0.0


class HealthChecker:
    """服务健康探针"""

    def __init__(self):
        self._checks: Dict[str, Callable[[], Tuple[bool, str]]] = {}
        self._start_time = time.time()
        self._last_report: Optional[HealthReport] = None

    def register_check(
        self, name: str, check_fn: Callable[[], Tuple[bool, str]]
    ) -> None:
        """注册一个健康检查"""
        self._checks[name] = check_fn

    async def run_all(self) -> HealthReport:
        """运行所有健康检查"""
        results: Dict[str, bool] = {}
        details: Dict[str, str] = {}

        for name, check_fn in self._checks.items():
            try:
                ok, msg = check_fn()
                results[name] = ok
                details[name] = msg
            except Exception as e:
                results[name] = False
                details[name] = str(e)

        # 判定整体状态
        failed = sum(1 for v in results.values() if not v)
        if failed == 0:
            status = HealthStatus.HEALTHY
        elif failed <= len(results) // 2:
            status = HealthStatus.DEGRADED
        else:
            status = HealthStatus.UNHEALTHY

        report = HealthReport(
            status=status,
            uptime_seconds=time.time() - self._start_time,
            checks=results,
            details=details,
            timestamp=time.time(),
        )
        self._last_report = report
        return report

    def get_last_report(self) -> Optional[HealthReport]:
        """获取最近一次报告"""
        return self._last_report

    def basic_checks(self) -> HealthChecker:
        """注册基础检查: 内存、CPU"""
        from .resource_monitor import ResourceMonitor
        monitor = ResourceMonitor()

        def mem_ok() -> Tuple[bool, str]:
            snap = monitor.snapshot()
            ok = snap.memory_percent < 95.0
            return ok, f"Memory: {snap.memory_percent:.1f}%"

        def cpu_ok() -> Tuple[bool, str]:
            snap = monitor.snapshot()
            ok = snap.cpu_percent < 90.0
            return ok, f"CPU: {snap.cpu_percent:.1f}%"

        self.register_check("memory", mem_ok)
        self.register_check("cpu", cpu_ok)
        return self
