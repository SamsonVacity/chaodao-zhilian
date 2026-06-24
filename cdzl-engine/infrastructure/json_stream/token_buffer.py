"""
Token 缓冲 — 从 SSE 流中累积、拼接 JSON Token
"""
from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import List, Optional


class TokenType(str, Enum):
    """Token 类型"""
    KEY = "key"            # JSON key
    STRING = "string"      # 字符串值
    NUMBER = "number"      # 数值
    BOOLEAN = "boolean"    # 布尔值
    NULL = "null"          # null
    STRUCT = "struct"      # 结构符 { } [ ] : ,
    WHITESPACE = "whitespace"


@dataclass
class TokenBuffer:
    """累积流式 Token，追踪 JSON 嵌套结构"""
    buffer: str = ""
    depth: int = 0
    in_string: bool = False
    in_escape: bool = False
    brace_stack: List[str] = field(default_factory=list)
    max_buffer_size: int = 1024 * 1024  # 1MB 安全上限

    def feed(self, chunk: str) -> None:
        """喂入原始 chunk"""
        if len(self.buffer) + len(chunk) > self.max_buffer_size:
            raise BufferError("TokenBuffer 超出最大容量")
        self.buffer += chunk

    def try_extract_complete(self) -> Optional[str]:
        """
        尝试从缓冲区提取一个完整的 JSON 对象/数组
        返回完整 JSON 字符串，或 None（尚未完整）
        """
        if not self.buffer:
            return None
        result = self._scan_complete()
        if result is not None:
            # 截断已提取的部分，保留剩余
            self.buffer = self.buffer[len(result):]
        return result

    def _scan_complete(self) -> Optional[str]:
        """扫描缓冲区寻找完整闭合的顶级 JSON"""
        stack: List[str] = []
        in_string = False
        in_escape = False
        for i, ch in enumerate(self.buffer):
            if in_escape:
                in_escape = False
                continue
            if ch == '\\' and in_string:
                in_escape = True
                continue
            if ch == '"':
                in_string = not in_string
                continue
            if in_string:
                continue
            if ch in '{[':
                stack.append(ch)
            elif ch in '}]':
                if not stack:
                    return None
                expected = '{' if ch == '}' else '['
                if stack[-1] != expected:
                    return None
                stack.pop()
                if not stack:
                    return self.buffer[:i + 1]
        return None

    def flush(self) -> str:
        """清空缓冲区并返回剩余内容"""
        remaining = self.buffer
        self.buffer = ""
        self.depth = 0
        self.brace_stack.clear()
        return remaining

    def clear(self) -> None:
        """重置缓冲区"""
        self.buffer = ""
        self.depth = 0
        self.in_string = False
        self.in_escape = False
        self.brace_stack.clear()

    @property
    def is_empty(self) -> bool:
        return len(self.buffer.strip()) == 0
