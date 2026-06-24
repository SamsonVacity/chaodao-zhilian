"""
写入调度器 — 异步写入去抖/合并/批量

用于高性能写入场景（如日志、遥测）：
- 去抖：相同 key 的连续写入只保留最后一次
- 合并：多个写入合并为一个批量操作
- 顺序保证：同一 key 的写入保证顺序
"""
from __future__ import annotations

import asyncio
import logging
import time
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional

logger = logging.getLogger(__name__)


@dataclass
class WriteJob:
    """写入任务"""
    key: str
    data: Any
    callback: Optional[Callable[[], None]] = None
    created_at: float = 0.0
    retry_count: int = 0
    max_retries: int = 3


class WriteDispatch:
    """
    写入调度器

    用法:
        dispatch = WriteDispatch(write_fn=my_async_write, debounce_ms=200)
        await dispatch.submit("novel_123", {"chapter": 5, "content": "..."})
    """

    def __init__(
        self,
        write_fn: Callable[[str, Any], None],
        debounce_ms: int = 100,
        batch_size: int = 50,
        flush_interval_ms: int = 1000,
    ):
        self._write_fn = write_fn
        self._debounce_ms = debounce_ms
        self._batch_size = batch_size
        self._flush_interval_ms = flush_interval_ms

        self._pending: Dict[str, WriteJob] = {}
        self._timers: Dict[str, asyncio.Task] = {}
        self._queue: asyncio.Queue[WriteJob] = asyncio.Queue()
        self._running = False
        self._worker_task: Optional[asyncio.Task] = None
        self._stats = {"submitted": 0, "written": 0, "drops": 0, "errors": 0}

    async def submit(
        self,
        key: str,
        data: Any,
        callback: Optional[Callable[[], None]] = None,
    ) -> None:
        """提交写入任务（自动去抖）"""
        self._stats["submitted"] += 1

        job = WriteJob(
            key=key,
            data=data,
            callback=callback,
            created_at=time.time(),
        )

        # 去抖：替换同 key 的待处理任务
        if key in self._pending:
            self._stats["drops"] += 1
            # 取消旧的定时器
            if key in self._timers:
                self._timers[key].cancel()
                del self._timers[key]

        self._pending[key] = job

        # 设置去抖延迟
        async def _deferred_flush(k: str):
            await asyncio.sleep(self._debounce_ms / 1000.0)
            if k in self._pending:
                await self._queue.put(self._pending.pop(k))
            self._timers.pop(k, None)

        self._timers[key] = asyncio.create_task(_deferred_flush(key))

    async def start(self):
        """启动后台 worker"""
        if self._running:
            return
        self._running = True
        self._worker_task = asyncio.create_task(self._worker())

    async def stop(self, drain: bool = True):
        """停止调度器"""
        if drain:
            await self.flush()
        self._running = False
        if self._worker_task:
            self._worker_task.cancel()
            try:
                await self._worker_task
            except asyncio.CancelledError:
                pass

    async def flush(self):
        """立即刷新所有待处理任务"""
        # 取消所有定时器，直接入队
        for key, task in list(self._timers.items()):
            task.cancel()
            if key in self._pending:
                await self._queue.put(self._pending.pop(key))
        self._timers.clear()

        # 等待队列清空
        await self._queue.join()

    async def _worker(self):
        """后台写入 worker"""
        batch: List[WriteJob] = []
        last_flush = time.time()

        while self._running:
            try:
                # 收集一批任务
                try:
                    job = await asyncio.wait_for(
                        self._queue.get(),
                        timeout=self._flush_interval_ms / 1000.0,
                    )
                    batch.append(job)
                except asyncio.TimeoutError:
                    pass

                # 满足条件时写入
                now = time.time()
                should_flush = (
                    len(batch) >= self._batch_size
                    or (batch and (now - last_flush) * 1000 >= self._flush_interval_ms)
                )

                if should_flush and batch:
                    await self._write_batch(batch)
                    for job in batch:
                        self._queue.task_done()
                    batch = []
                    last_flush = now

            except asyncio.CancelledError:
                if batch:
                    await self._write_batch(batch)
                raise

    async def _write_batch(self, jobs: List[WriteJob]):
        """批量写入"""
        for job in jobs:
            try:
                await self._write_fn(job.key, job.data)
                self._stats["written"] += 1
                if job.callback:
                    job.callback()
            except Exception as e:
                self._stats["errors"] += 1
                job.retry_count += 1
                if job.retry_count < job.max_retries:
                    await self._queue.put(job)
                else:
                    logger.error(f"写入失败 (key={job.key}, 重试耗尽): {e}")

    def stat_snapshot(self) -> Dict[str, int]:
        """获取统计快照"""
        return dict(self._stats)
