"""AuditDelegate — 质量审计委托"""

from __future__ import annotations

from typing import Any, List


class AuditDelegate:
    """运行质量护栏并对生成内容进行审计"""

    def __init__(self):
        self._guardrail = None

    def _get_guardrail(self):
        if self._guardrail is None:
            from ..guardrails.base import create_default_quality_guardrail
            self._guardrail = create_default_quality_guardrail()
        return self._guardrail

    def audit_chapter(self, chapter_content: str, context: Any = None) -> Any:
        """对章节运行全部质量护栏"""
        guardrail = self._get_guardrail()
        return guardrail.run_all(chapter_content, context)

    def get_improvement_suggestions(self, report: Any) -> List[str]:
        """从护栏报告中提取改进建议"""
        suggestions = []

        if report is None:
            return suggestions

        # 收集各护栏的建议
        if hasattr(report, 'results'):
            for r in report.results:
                if hasattr(r, 'suggestions') and r.suggestions:
                    suggestions.extend(r.suggestions)

        # 按总体得分添加一般性建议
        if hasattr(report, 'overall_score'):
            score = report.overall_score
            if score < 40:
                suggestions.append("整体质量偏低，建议重新撰写本章")
            elif score < 60:
                suggestions.append("存在多处问题，建议针对性修改")
            elif score < 80:
                suggestions.append("基本合格，可优化细节")

        return suggestions
