"""
进程管理器 — 管理子进程生命周期

支持：
- 启动/停止子进程
- 进程健康监控
- 优雅关闭 + 强制终止
- 超时控制
"""
from __future__ import annotations

import asyncio
import logging
import os
import signal
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional

logger = logging.getLogger(__name__)


@dataclass
class ProcessInfo:
    """进程信息"""
    pid: int = 0
    name: str = ""
    status: str = "unknown"
    exit_code: Optional[int] = None
    started_at: float = 0.0
    finished_at: Optional[float] = None


class ProcessManager:
    """子进程生命周期管理"""

    def __init__(self):
        self._processes: Dict[str, asyncio.subprocess.Process] = {}
        self._info: Dict[str, ProcessInfo] = {}
        self._timers: Dict[str, asyncio.Task] = {}

    async def spawn(
        self,
        name: str,
        cmd: List[str],
        cwd: Optional[str] = None,
        env: Optional[Dict[str, str]] = None,
        timeout: Optional[float] = None,
        on_output: Optional[Callable[[str], None]] = None,
    ) -> ProcessInfo:
        """启动子进程"""
        if name in self._processes:
            raise RuntimeError(f"进程 {name} 已在运行")

        import time
        info = ProcessInfo(name=name, status="starting", started_at=time.time())
        self._info[name] = info

        proc = await asyncio.create_subprocess_exec(
            *cmd,
            cwd=cwd or os.getcwd(),
            env=env,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        self._processes[name] = proc
        info.pid = proc.pid or 0
        info.status = "running"

        # 启动输出消费协程
        if on_output:
            asyncio.create_task(self._read_output(name, proc, on_output))

        if timeout:
            self._timers[name] = asyncio.create_task(
                self._timeout_kill(name, timeout)
            )

        return info

    async def _read_output(
        self, name: str, proc: asyncio.subprocess.Process, callback: Callable[[str], None]
    ):
        """读取子进程输出"""
        try:
            async for line in proc.stdout:
                callback(line.decode("utf-8", errors="replace").rstrip())
            async for line in proc.stderr:
                callback(f"[STDERR] {line.decode('utf-8', errors='replace').rstrip()}")
        except Exception as e:
            logger.warning(f"读取进程 {name} 输出失败: {e}")

    async def _timeout_kill(self, name: str, timeout: float):
        """超时后终止进程"""
        await asyncio.sleep(timeout)
        if name in self._processes:
            logger.warning(f"进程 {name} 超时 ({timeout}s)，强制终止")
            await self.kill(name)

    async def wait(self, name: str) -> Optional[int]:
        """等待进程完成"""
        proc = self._processes.get(name)
        if not proc:
            return None
        exit_code = await proc.wait()
        info = self._info.get(name)
        if info:
            info.status = "finished"
            info.exit_code = exit_code
            info.finished_at = asyncio.get_event_loop().time()
        return exit_code

    async def stop(self, name: str, graceful: bool = True) -> bool:
        """停止进程"""
        proc = self._processes.get(name)
        if not proc:
            return False

        if graceful:
            proc.terminate()
            try:
                await asyncio.wait_for(proc.wait(), timeout=10.0)
            except asyncio.TimeoutError:
                await self.kill(name)
                return False
        else:
            await self.kill(name)

        info = self._info.get(name)
        if info:
            info.status = "stopped"
        return True

    async def kill(self, name: str):
        """强制终止"""
        proc = self._processes.pop(name, None)
        if proc:
            try:
                proc.kill()
                await proc.wait()
            except ProcessLookupError:
                pass
        self._info.pop(name, None)
        timer = self._timers.pop(name, None)
        if timer:
            timer.cancel()

    def get_status(self, name: str) -> Optional[ProcessInfo]:
        """获取进程状态"""
        return self._info.get(name)

    def list_all(self) -> Dict[str, ProcessInfo]:
        """列出所有进程"""
        return dict(self._info)

    async def shutdown_all(self):
        """关闭所有进程"""
        names = list(self._processes.keys())
        for name in names:
            await self.stop(name, graceful=True)
            await asyncio.sleep(0.1)
