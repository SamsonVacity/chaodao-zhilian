"""
增量 JSON 解析器 — SSE 流式 JSON 逐段解析

支持从 LLM 流式输出中逐段提取 JSON 对象：
- 自动跳过 SSE "data:" 前缀
- 处理 JSON 片段拼接
- 发出 ParseEvent 通知上层
"""
from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Callable, Dict, List, Optional

from .token_buffer import TokenBuffer

logger = logging.getLogger(__name__)


class ParseState(str, Enum):
    """解析器状态"""
    IDLE = "idle"           # 等待开始
    ACCUMULATING = "accumulating"  # 收集中
    COMPLETE = "complete"   # 对象完整就绪


@dataclass
class ParseEvent:
    """解析事件"""
    type: str                       # "object_complete" | "error" | "partial"
    data: Any = None
    raw: str = ""
    error: Optional[str] = None


@dataclass
class JSONStreamParser:
    """
    增量 JSON 解析器

    用法:
        parser = JSONStreamParser()
        for chunk in sse_stream:
            for event in parser.feed(chunk):
                if event.type == "object_complete":
                    handle(event.data)
    """
    buffer: TokenBuffer = field(default_factory=TokenBuffer)
    state: ParseState = ParseState.IDLE
    strip_sse_prefix: bool = True
    events: List[ParseEvent] = field(default_factory=list)
    _on_complete: Optional[Callable[[Dict], None]] = None

    def on_object(self, callback: Callable[[Dict], None]) -> JSONStreamParser:
        """注册完成回调"""
        self._on_complete = callback
        return self

    def feed(self, chunk: str) -> List[ParseEvent]:
        """喂入一块数据，返回解析事件列表"""
        self.events.clear()

        text = chunk
        # 跳过 SSE 前缀
        if self.strip_sse_prefix:
            lines = text.split("\n")
            cleaned = []
            for line in lines:
                line = line.strip()
                if line.startswith("data: "):
                    cleaned.append(line[6:])
                elif line.startswith("data:"):
                    cleaned.append(line[5:])
                elif line == "" or line.startswith("event:") or line.startswith("id:"):
                    continue
                elif line.startswith("[DONE]"):
                    # SSE 流结束标记
                    remaining = self.buffer.flush()
                    if remaining.strip():
                        try:
                            data = json.loads(remaining.strip())
                            self.events.append(ParseEvent(
                                type="object_complete", data=data, raw=remaining.strip()
                            ))
                        except json.JSONDecodeError:
                            pass
                    self.state = ParseState.IDLE
                    self.buffer.clear()
                    return list(self.events)
                else:
                    cleaned.append(line)
            text = "\n".join(cleaned)

        if not text.strip():
            return list(self.events)

        self.buffer.feed(text)
        self.state = ParseState.ACCUMULATING

        # 尝试提取完整 JSON 对象
        while True:
            complete = self.buffer.try_extract_complete()
            if complete is None:
                break
            try:
                data = json.loads(complete.strip())
                self.state = ParseState.COMPLETE
                event = ParseEvent(
                    type="object_complete", data=data, raw=complete.strip()
                )
                self.events.append(event)
                if self._on_complete:
                    self._on_complete(data)
                self.state = ParseState.ACCUMULATING if not self.buffer.is_empty else ParseState.IDLE
            except json.JSONDecodeError as e:
                # 不是完整的 JSON，继续等待
                self.buffer.buffer = complete + self.buffer.buffer
                break

        if not self.events and self.state == ParseState.ACCUMULATING:
            # 尝试解析当前缓冲区作为部分结果
            try:
                partial = self.buffer.buffer.strip()
                if partial.startswith(('{', '[')):
                    self.events.append(ParseEvent(
                        type="partial", raw=partial
                    ))
            except Exception:
                pass

        return list(self.events)

    def reset(self) -> None:
        """重置解析器"""
        self.buffer.clear()
        self.state = ParseState.IDLE
        self.events.clear()
