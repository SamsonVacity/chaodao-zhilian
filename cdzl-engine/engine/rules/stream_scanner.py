"""
Stream Scanner — 流式扫描器

在 LLM 输出流过程中实时检测异常模式，包括：
- 敏感词/违规内容
- 角色名不一致
- 情节矛盾（与 Bible/伏笔对比）
- 格式异常
- 内容截断信号
"""
from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Callable, Dict, List, Optional, Set
import re


class ScanSeverity(Enum):
    """扫描严重程度"""
    INFO = "info"
    WARNING = "warning"
    ERROR = "error"
    FATAL = "fatal"


@dataclass
class ScanRule:
    """扫描规则"""
    name: str
    description: str
    severity: ScanSeverity = ScanSeverity.WARNING
    pattern: Optional[str] = None
    check_fn: Optional[Callable[[str, Dict[str, Any]], bool]] = None

    def matches(self, chunk: str, context: Dict[str, Any]) -> bool:
        """检查是否匹配"""
        if self.pattern:
            return bool(re.search(self.pattern, chunk))
        if self.check_fn:
            return self.check_fn(chunk, context)
        return False


@dataclass
class ScanResult:
    """扫描结果"""
    rule_name: str
    severity: ScanSeverity
    matched_text: str
    position: int  # 字符位置
    suggestion: str = ""
    metadata: Dict[str, Any] = field(default_factory=dict)


class StreamScanner:
    """流式输出扫描器"""

    def __init__(self):
        self._rules: List[ScanRule] = []
        self._results: List[ScanResult] = []
        self._buffer: str = ""
        self._position: int = 0
        self._sensitive_words: Set[str] = set()
        self._character_names: Set[str] = set()

    # ---- 规则管理 ----

    def add_rule(self, rule: ScanRule) -> None:
        """添加扫描规则"""
        self._rules.append(rule)

    def remove_rule(self, rule_name: str) -> None:
        """移除扫描规则"""
        self._rules = [r for r in self._rules if r.name != rule_name]

    def set_sensitive_words(self, words: Set[str]) -> None:
        """设置敏感词列表"""
        self._sensitive_words = words

    def set_character_names(self, names: Set[str]) -> None:
        """设置已知角色名"""
        self._character_names = names

    # ---- 流式扫描 ----

    def feed(self, chunk: str, context: Optional[Dict[str, Any]] = None) -> List[ScanResult]:
        """
        喂入一个文本块，返回新检测到的问题

        Args:
            chunk: 新增文本块
            context: 可选上下文（Bible 数据、角色列表等）
        """
        self._buffer += chunk
        context = context or {}
        new_results: List[ScanResult] = []

        for rule in self._rules:
            if rule.matches(chunk, context):
                result = ScanResult(
                    rule_name=rule.name,
                    severity=rule.severity,
                    matched_text=chunk,
                    position=self._position,
                    suggestion=self._get_suggestion(rule.name),
                )
                new_results.append(result)

        self._position += len(chunk)
        self._results.extend(new_results)
        return new_results

    def scan_full(self, text: str, context: Optional[Dict[str, Any]] = None) -> List[ScanResult]:
        """全量扫描（非流式）"""
        self.reset()
        context = context or {}

        # 分块扫描（模拟流式）
        chunk_size = 200
        all_results: List[ScanResult] = []
        for i in range(0, len(text), chunk_size):
            chunk = text[i : i + chunk_size]
            results = self.feed(chunk, context)
            all_results.extend(results)

        return all_results

    def reset(self) -> None:
        """重置扫描器状态"""
        self._buffer = ""
        self._position = 0
        self._results.clear()

    # ---- 默认规则 ----

    @classmethod
    def with_default_rules(cls) -> "StreamScanner":
        """创建带默认规则的扫描器"""
        scanner = cls()
        scanner._add_default_rules()
        return scanner

    def _add_default_rules(self) -> None:
        """添加默认规则"""
        # 规则 1: 重复输出
        self.add_rule(ScanRule(
            name="repetition",
            description="检测到重复输出模式",
            severity=ScanSeverity.WARNING,
            pattern=r"(.{20,})\1{2,}",
        ))

        # 规则 2: 格式异常——连续无标点
        self.add_rule(ScanRule(
            name="no_punctuation",
            description="长段文字无标点分隔",
            severity=ScanSeverity.WARNING,
            pattern=r"[^\n。！？，、；：""'']{120,}",
        ))

        # 规则 3: 元数据泄漏
        self.add_rule(ScanRule(
            name="metadata_leak",
            description="AI 元数据泄漏（如"作为AI"等）",
            severity=ScanSeverity.ERROR,
            pattern=r"(作为AI|作为语言模型|As an AI|作为人工智能)",
        ))

        # 规则 4: 内容截断检测
        self.add_rule(ScanRule(
            name="truncation",
            description="内容疑似被截断",
            severity=ScanSeverity.WARNING,
            pattern=r"(未完待续|\(字数已用尽\)|\[达到上限\])",
        ))

        # 规则 5: 代码/英文混杂异常
        self.add_rule(ScanRule(
            name="mixed_language",
            description="异常的中英文混杂",
            severity=ScanSeverity.INFO,
            check_fn=lambda chunk, ctx: (
                len(re.findall(r"[a-zA-Z]{20,}", chunk)) > 0
            ),
        ))

    @staticmethod
    def _get_suggestion(rule_name: str) -> str:
        """获取规则对应的建议"""
        suggestions = {
            "repetition": "检测到连续重复输出，可能是 LLM 陷入循环，建议增大 temperature 或调整 prompt。",
            "no_punctuation": "长段文字缺少标点符号，影响可读性，建议在润色阶段补充。",
            "metadata_leak": "检测到 AI 元数据泄漏，需要替换或删除。",
            "truncation": "输出疑似被截断，可能需要增加 max_tokens 或拆分生成。",
            "mixed_language": "检测到大段英文内容，确认是否为预期的双语写作。",
        }
        return suggestions.get(rule_name, "请人工检查该异常。")

    # ---- 属性 ----

    @property
    def results(self) -> List[ScanResult]:
        return self._results

    @property
    def buffer(self) -> str:
        return self._buffer

    @property
    def has_fatal(self) -> bool:
        return any(r.severity == ScanSeverity.FATAL for r in self._results)

    @property
    def error_count(self) -> int:
        return sum(1 for r in self._results if r.severity == ScanSeverity.ERROR)

    @property
    def warning_count(self) -> int:
        return sum(1 for r in self._results if r.severity == ScanSeverity.WARNING)
