"""散文润色器——对 LLM 原始输出进行后处理"""

from __future__ import annotations

import re
from typing import Any, Optional


class ProseComposer:
    """后生成阶段散文润色"""

    # 中文冗余修饰模式
    REDUNDANT_PATTERNS = [
        (r'(的)\s*(的)', r'\1'),           # 连续的"的"
        (r'(了)\s*(了)', r'\1'),           # 连续的"了"
        (r'非常非常', '非常'),
        (r'极其非常', '极其'),
        (r'(深深的|深深地)\1', r'\1'),      # 重复叠词
    ]

    # 对话引号规范化
    DIALOGUE_PATTERNS = [
        (r'["\u201c](.+?)["\u201d]', r'\u201c\1\u201d'),  # 统一为中文双引号
    ]

    def compose(self, raw_text: str, beat_contract: Any = None) -> str:
        """润色原始文本"""
        if not raw_text:
            return ""

        text = raw_text.strip()

        # 1. 去除冗余修饰
        for pattern, replacement in self.REDUNDANT_PATTERNS:
            text = re.sub(pattern, replacement, text)

        # 2. 规范化引号
        for pattern, replacement in self.DIALOGUE_PATTERNS:
            text = re.sub(pattern, replacement, text)

        # 3. 段落优化：确保段落之间有适当空行
        text = self._normalize_paragraphs(text)

        # 4. 去除开头结尾的多余空白
        text = text.strip()

        return text

    def _normalize_paragraphs(self, text: str) -> str:
        """规范化段落间距"""
        # 确保段落之间只有单个空行
        lines = text.split('\n')
        result = []
        prev_empty = False

        for line in lines:
            stripped = line.strip()
            if not stripped:
                if not prev_empty:
                    result.append('')
                    prev_empty = True
            else:
                result.append(stripped)
                prev_empty = False

        return '\n'.join(result)

    def rewrite_section(self, text: str, section_marker: str, instruction: str) -> str:
        """重写特定段落——返回带标记的文本（标记需要 LLM 重写的区域）"""
        marker = f"<!-- rewrite:{section_marker} -->"
        return f"{marker}\n{instruction}\n原始文本：\n{text}\n{marker}"
