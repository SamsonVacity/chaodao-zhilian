"""
Base Exporter — 导出基类

All exporters inherit from this base class.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum
from typing import Any, Dict, List, Optional


class ExportFormat(Enum):
    """导出格式枚举"""
    DOCX = "docx"
    EPUB = "epub"
    PDF = "pdf"
    TXT = "txt"
    MD = "md"


@dataclass
class ExportResult:
    """导出结果"""
    format: ExportFormat
    file_path: str
    file_size_bytes: int = 0
    success: bool = True
    error_message: Optional[str] = None
    metadata: Dict[str, Any] = field(default_factory=dict)
    exported_at: datetime = field(default_factory=datetime.now)


class BaseExporter(ABC):
    """导出器抽象基类"""

    format: ExportFormat

    @abstractmethod
    async def export(
        self,
        novel_data: Dict[str, Any],
        output_path: str,
        **options,
    ) -> ExportResult:
        """
        Export novel data to the specified format

        Args:
            novel_data: Novel data (chapters, metadata, etc.)
            output_path: Output file path
            **options: Format-specific options

        Returns:
            ExportResult
        """
        ...

    def validate_novel_data(self, novel_data: Dict[str, Any]) -> List[str]:
        """Validate novel data has required fields"""
        issues = []
        if not novel_data.get("title"):
            issues.append("Missing: title")
        if not novel_data.get("author"):
            issues.append("Missing: author")
        if "chapters" not in novel_data or not novel_data["chapters"]:
            issues.append("Missing: chapters")
        return issues

    def _sanitize_filename(self, filename: str) -> str:
        """Remove unsafe characters from filename"""
        import re
        return re.sub(r'[<>:"/\\|?*]', '_', filename)
