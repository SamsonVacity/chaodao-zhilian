"""
WritingDaemon — 写作守护进程

Manage background writing tasks with start/pause/resume/stop control.
Each novel gets its own task tracked in-memory with status polling.
"""

from __future__ import annotations

import asyncio
import logging
import threading
import time
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)


class DaemonStatus(str, Enum):
    IDLE = "idle"
    WRITING = "writing"
    PAUSED = "paused"
    ERROR = "error"
    COMPLETED = "completed"


@dataclass
class _TaskState:
    novel_id: str
    status: DaemonStatus = DaemonStatus.IDLE
    current_chapter: int = 0
    total_chapters: int = 0
    last_chapter_content: str = ""
    last_error: str = ""
    last_update: float = 0.0
    task: Optional[asyncio.Task] = None


class WritingDaemon:
    """
    异步写作守护进程

    使用 asyncio 管理后台写作任务。每个小说的写作任务
    独立运行，支持暂停/恢复/停止控制。
    """

    def __init__(self):
        self._tasks: Dict[str, _TaskState] = {}
        self._lock = threading.Lock()
        self._running = False

    def get_status(self, novel_id: str) -> _TaskState:
        """获取小说写作状态"""
        with self._lock:
            if novel_id not in self._tasks:
                return _TaskState(novel_id=novel_id, status=DaemonStatus.IDLE)
            state = self._tasks[novel_id]
            return _TaskState(
                novel_id=state.novel_id,
                status=state.status,
                current_chapter=state.current_chapter,
                total_chapters=state.total_chapters,
                last_chapter_content=state.last_chapter_content[:500] if state.last_chapter_content else "",
                last_error=state.last_error,
                last_update=state.last_update,
            )

    async def start_novel_writing(self, novel_id: str, chapter_count: int) -> Dict[str, Any]:
        """启动整本小说的自动写作"""
        with self._lock:
            if novel_id in self._tasks:
                existing = self._tasks[novel_id]
                if existing.status == DaemonStatus.WRITING:
                    return {"status": "already_writing", "novel_id": novel_id}

            state = _TaskState(
                novel_id=novel_id,
                status=DaemonStatus.WRITING,
                total_chapters=chapter_count,
                last_update=time.time(),
            )
            self._tasks[novel_id] = state

        # 启动异步任务
        loop = asyncio.get_event_loop()
        task = loop.create_task(self._write_loop(novel_id))
        with self._lock:
            if novel_id in self._tasks:
                self._tasks[novel_id].task = task

        return {"status": "started", "novel_id": novel_id, "total_chapters": chapter_count}

    async def _write_loop(self, novel_id: str):
        """后台写作循环"""
        while True:
            with self._lock:
                state = self._tasks.get(novel_id)
                if not state:
                    break
                if state.status == DaemonStatus.PAUSED:
                    await asyncio.sleep(2)
                    continue
                if state.status in (DaemonStatus.ERROR, DaemonStatus.COMPLETED):
                    break

                chapter = state.current_chapter + 1

            if chapter > state.total_chapters:
                with self._lock:
                    if novel_id in self._tasks:
                        self._tasks[novel_id].status = DaemonStatus.COMPLETED
                        self._tasks[novel_id].last_update = time.time()
                logger.info(f"Novel [{novel_id}] writing completed at chapter {state.total_chapters}")
                break

            try:
                result = await self.write_chapter(novel_id, chapter)
                with self._lock:
                    if novel_id in self._tasks:
                        self._tasks[novel_id].current_chapter = chapter
                        self._tasks[novel_id].last_chapter_content = result.get("content", "")
                        self._tasks[novel_id].last_update = time.time()
                        self._tasks[novel_id].last_error = ""

            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error(f"Chapter {chapter} writing failed for novel [{novel_id}]: {e}")
                with self._lock:
                    if novel_id in self._tasks:
                        self._tasks[novel_id].status = DaemonStatus.ERROR
                        self._tasks[novel_id].last_error = str(e)
                        self._tasks[novel_id].last_update = time.time()
                break

    async def write_chapter(self, novel_id: str, chapter_number: int) -> Dict[str, Any]:
        """单章写作"""
        from ..pipeline.base import StoryPipeline

        pipeline = StoryPipeline()
        result = await pipeline.run(novel_id=novel_id, chapter_number=chapter_number)

        return {
            "novel_id": novel_id,
            "chapter_number": chapter_number,
            "content": result.chapter_content,
            "passed": result.passed,
            "checkpoint_id": result.checkpoint_id,
            "duration_ms": result.duration_ms,
        }

    def pause(self, novel_id: str) -> Dict[str, Any]:
        """暂停写作"""
        with self._lock:
            if novel_id not in self._tasks:
                return {"status": "not_found", "novel_id": novel_id}
            self._tasks[novel_id].status = DaemonStatus.PAUSED
            self._tasks[novel_id].last_update = time.time()
            return {"status": "paused", "novel_id": novel_id}

    def resume(self, novel_id: str) -> Dict[str, Any]:
        """恢复写作"""
        with self._lock:
            if novel_id not in self._tasks:
                return {"status": "not_found", "novel_id": novel_id}
            state = self._tasks[novel_id]
            if state.status == DaemonStatus.PAUSED:
                state.status = DaemonStatus.WRITING
                state.last_update = time.time()
                return {"status": "resumed", "novel_id": novel_id}
            return {"status": "not_paused", "novel_id": novel_id, "current_status": state.status.value}

    def stop(self, novel_id: str) -> Dict[str, Any]:
        """停止写作"""
        with self._lock:
            if novel_id not in self._tasks:
                return {"status": "not_found", "novel_id": novel_id}
            state = self._tasks[novel_id]
            if state.task:
                state.task.cancel()
            state.status = DaemonStatus.IDLE
            state.last_update = time.time()
            result = {
                "status": "stopped",
                "novel_id": novel_id,
                "chapters_written": state.current_chapter,
            }
            return result


# 全局单例
daemon = WritingDaemon()
