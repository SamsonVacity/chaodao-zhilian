"""
DOCX Exporter — 导出为 Microsoft Word 格式

Uses python-docx for document creation.
"""
from __future__ import annotations

import logging
from datetime import datetime
from typing import Any, Dict, List

from .base_exporter import BaseExporter, ExportFormat, ExportResult

logger = logging.getLogger(__name__)


class DOCXExporter(BaseExporter):
    """Microsoft Word (.docx) exporter"""

    format = ExportFormat.DOCX

    async def export(
        self,
        novel_data: Dict[str, Any],
        output_path: str,
        **options,
    ) -> ExportResult:
        """Export to .docx"""
        try:
            doc = self._build_document(novel_data, **options)
            doc.save(output_path)

            import os
            file_size = os.path.getsize(output_path)

            return ExportResult(
                format=ExportFormat.DOCX,
                file_path=output_path,
                file_size_bytes=file_size,
                success=True,
                metadata={
                    "chapters_exported": len(novel_data.get("chapters", [])),
                    "total_words": self._count_words(novel_data),
                },
            )
        except ImportError:
            return ExportResult(
                format=ExportFormat.DOCX,
                file_path=output_path,
                success=False,
                error_message="python-docx not installed. Install with: pip install python-docx",
            )
        except Exception as e:
            logger.exception("DOCX export failed")
            return ExportResult(
                format=ExportFormat.DOCX,
                file_path=output_path,
                success=False,
                error_message=str(e),
            )

    def _build_document(self, novel_data: Dict[str, Any], **options):
        """Build python-docx Document object"""
        from docx import Document
        from docx.shared import Pt, Inches, RGBColor
        from docx.enum.text import WD_ALIGN_PARAGRAPH

        doc = Document()

        # Page setup
        section = doc.sections[0]
        section.page_width = Inches(6)
        section.page_height = Inches(9)
        section.left_margin = Inches(1)
        section.right_margin = Inches(1)

        # Title
        title = doc.add_heading(novel_data.get("title", "未命名小说"), level=0)
        title.alignment = WD_ALIGN_PARAGRAPH.CENTER

        # Author
        author_para = doc.add_paragraph()
        author_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
        author_run = author_para.add_run(f"作者：{novel_data.get('author', '佚名')}")
        author_run.font.size = Pt(11)

        # Summary
        if novel_data.get("summary"):
            doc.add_heading("摘要", level=1)
            doc.add_paragraph(novel_data["summary"])

        # Table of TOC placeholder
        doc.add_heading("目录", level=1)
        doc.add_paragraph("（目录在 Word 中右键更新域即可生成）")

        doc.add_page_break()

        # Chapters
        chapters = novel_data.get("chapters", [])
        for i, chapter in enumerate(chapters):
            doc.add_heading(
                f"第{chapter.get('number', i+1)}章 {chapter.get('title', '')}",
                level=1,
            )
            content = chapter.get("content", "")
            for paragraph_text in content.split("\n\n"):
                paragraph_text = paragraph_text.strip()
                if paragraph_text:
                    p = doc.add_paragraph(paragraph_text)
                    p.style.font.size = Pt(11)

            if i < len(chapters) - 1:
                doc.add_page_break()

        return doc

    @staticmethod
    def _count_words(novel_data: Dict[str, Any]) -> int:
        """Count total words"""
        total = 0
        for chapter in novel_data.get("chapters", []):
            total += len(chapter.get("content", ""))
        return total
