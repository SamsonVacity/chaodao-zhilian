"""散文润色器——对 LLM 原始输出进行后处理

增强版：对标 PlotPilot ProseComposerService
- 冗余修饰清理
- 引号/标点规范化
- 段落优化
- 质量统计（字数/段落数/对话占比）
- 内容安全过滤
"""

from __future__ import annotations

import re
from typing import Any, Dict, Optional


class ProseComposer:
    """后生成阶段散文润色"""

    # ── 中文冗余修饰模式 ──
    REDUNDANT_PATTERNS = [
        (r'(的)\s*(的)', r'\1'),           # 连续的"的"
        (r'(了)\s*(了)', r'\1'),           # 连续的"了"
        (r'非常非常', '非常'),
        (r'极其非常', '极其'),
        (r'(深深的|深深地)\1', r'\1'),      # 重复叠词
        (r'十分非常', '十分'),
        (r'极为非常', '极为'),
    ]

    # ── 对话引号规范化 ──
    DIALOGUE_PATTERNS = [
        (r'["\u201c](.+?)["\u201d]', r'\u201c\1\u201d'),   # 统一为中文双引号
        (r"'(.+?)'", r'\u2018\1\u2019'),                     # 英文单引号 → 中文单引号
    ]

    # ── 标点规范化 ──
    PUNCTUATION_PATTERNS = [
        (r'[。！？]{2,}', lambda m: m.group()[0]),  # 连续标点 → 单个
        (r'[。，！？；：、](?=[。，！？；：、])', ''),  # 相邻不同标点 → 移除前者
        (r'\s+([。，！？；：、])', r'\1'),            # 标点前多余空格
    ]

    # ── Markdown/格式残留清理 ──
    FORMAT_CLEANUP = [
        (r'```[\s\S]*?```', ''),         # 代码块
        (r'#{1,6}\s', ''),               # Markdown 标题
        (r'\*\*(.+?)\*\*', r'\1'),       # 粗体
        (r'\*(.+?)\*', r'\1'),           # 斜体
        (r'~~(.+?)~~', r'\1'),           # 删除线
    ]

    def compose(self, raw_text: str, beat_contract: Any = None) -> str:
        """润色原始文本"""
        if not raw_text:
            return ""

        text = raw_text.strip()

        # 1. 清理 Markdown/格式残留
        for pattern, replacement in self.FORMAT_CLEANUP:
            text = re.sub(pattern, replacement, text)

        # 2. 去除冗余修饰
        for pattern, replacement in self.REDUNDANT_PATTERNS:
            text = re.sub(pattern, replacement, text)

        # 3. 规范化引号
        for pattern, replacement in self.DIALOGUE_PATTERNS:
            text = re.sub(pattern, replacement, text)

        # 4. 标点规范化
        for pattern, replacement in self.PUNCTUATION_PATTERNS:
            text = re.sub(pattern, replacement, text)

        # 5. 段落优化：确保段落之间有适当空行
        text = self._normalize_paragraphs(text)

        # 6. 去除开头结尾的多余空白
        text = text.strip()

        return text

    def get_quality_stats(self, text: str) -> Dict[str, Any]:
        """获取文本质量统计"""
        if not text:
            return {"word_count": 0, "paragraph_count": 0, "dialogue_ratio": 0}

        clean = text.replace("\n", "").replace(" ", "")
        paragraphs = [p for p in text.split("\n") if p.strip()]
        para_count = len(paragraphs)

        # 对话占比（检测引号内的内容）
        dialogue_chars = sum(
            len(m.group(1)) for m in re.finditer(r'[\u201c"](.+?)[\u201d"]', text)
        )
        dialogue_ratio = round(dialogue_chars / max(1, len(clean)) * 100, 1)

        # 平均段落长度
        avg_para_len = len(clean) / max(1, para_count)

        return {
            "word_count": len(clean),
            "paragraph_count": para_count,
            "avg_paragraph_length": round(avg_para_len, 1),
            "dialogue_ratio": dialogue_ratio,
        }

    def safety_filter(self, text: str) -> Dict[str, Any]:
        """内容安全检查（基础规则）"""
        issues = []

        # 敏感词基础检测（可扩展）
        sensitive_patterns = [
            (r'(赌博|博彩|赌场|彩票预测)', "疑似赌博内容"),
            (r'(微信号|QQ群|加群|扫码加)', "疑似引流内容"),
        ]

        for pattern, issue_type in sensitive_patterns:
            matches = re.findall(pattern, text)
            if matches:
                issues.append({
                    "type": issue_type,
                    "count": len(matches),
                    "samples": matches[:3],
                })

        return {
            "passed": len(issues) == 0,
            "issues": issues,
        }

    def _normalize_paragraphs(self, text: str) -> str:
        """规范化段落间距"""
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

    def score_prose(self, text: str) -> Dict[str, Any]:
        """散文质量评分（规则基础）"""
        stats = self.get_quality_stats(text)

        score = 80.0
        notes = []

        # 字数检查
        wc = stats["word_count"]
        if 3000 <= wc <= 5000:
            score += 5
        elif wc < 1000:
            score -= 20
            notes.append("字数偏少")
        elif wc > 8000:
            score -= 10
            notes.append("字数偏多")

        # 段落检查
        pc = stats["paragraph_count"]
        if 8 <= pc <= 30:
            score += 5
        elif pc < 3:
            score -= 15
            notes.append("段落数过少")

        # 对话占比
        dr = stats["dialogue_ratio"]
        if 15 <= dr <= 50:
            score += 5
        elif dr > 70:
            score -= 5
            notes.append("对话占比过高")
        elif dr < 5 and wc > 1000:
            score -= 5
            notes.append("缺乏对话")

        return {
            "score": max(0, min(100, round(score, 1))),
            "stats": stats,
            "notes": notes,
        }
