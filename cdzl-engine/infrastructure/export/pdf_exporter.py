"""
PDF Exporter — 导出为 PDF 格式
"""
from __future__ import annotations

import logging
from typing import Any, Dict

from .base_exporter import BaseExporter, ExportFormat, ExportResult

logger = logging.getLogger(__name__)


class PDFExporter(BaseExporter):
    """PDF exporter"""

    format = ExportFormat.PDF

    async def export(
        self,
        novel_data: Dict[str, Any],
        output_path: str,
        **options,
    ) -> ExportResult:
        """Export to .pdf using weasyprint or fallback to reportlab"""
        try:
            # Try weasyprint first (better CSS support)
            pdf_bytes = self._build_with_weasyprint(novel_data, **options)
        except ImportError:
            # Fallback to reportlab
            try:
                pdf_bytes = self._build_with_reportlab(novel_data, **options)
            except ImportError:
                return ExportResult(
                    format=ExportFormat.PDF,
                    file_path=output_path,
                    success=False,
                    error_message="PDF requires weasyprint or reportlab. Install: pip install weasyprint",
                )

        try:
            with open(output_path, "wb") as f:
                f.write(pdf_bytes)

            import os
            file_size = os.path.getsize(output_path)
            return ExportResult(
                format=ExportFormat.PDF,
                file_path=output_path,
                file_size_bytes=file_size,
                success=True,
                metadata={"chapters_exported": len(novel_data.get("chapters", []))},
            )
        except Exception as e:
            return ExportResult(
                format=ExportFormat.PDF,
                file_path=output_path,
                success=False,
                error_message=str(e),
            )

    def _build_with_weasyprint(self, novel_data: Dict[str, Any], **options) -> bytes:
        """Build PDF using weasyprint"""
        from weasyprint import HTML

        html = self._build_html(novel_data)
        return HTML(string=html).write_pdf()

    def _build_with_reportlab(self, novel_data: Dict[str, Any], **options) -> bytes:
        """Build PDF using reportlab"""
        from reportlab.lib.pagesizes import A5
        from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
        from reportlab.lib.units import cm
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, PageBreak
        from reportlab.pdfbase import pdfmetrics
        from reportlab.pdfbase.cidfonts import UnicodeCIDFont
        import io

        pdfmetrics.registerFont(UnicodeCIDFont('STSong-Light'))

        buffer = io.BytesIO()
        doc = SimpleDocTemplate(
            buffer, pagesize=A5,
            leftMargin=2*cm, rightMargin=2*cm,
            topMargin=2*cm, bottomMargin=2*cm,
        )

        styles = getSampleStyleSheet()
        cn_style = ParagraphStyle(
            'CN', fontName='STSong-Light',
            fontSize=11, leading=18,
        )
        title_style = ParagraphStyle(
            'CNTitle', fontName='STSong-Light',
            fontSize=18, leading=24,
            alignment=1,  # center
        )

        story = []

        # Title
        story.append(Paragraph(novel_data.get("title", "未命名小说"), title_style))
        story.append(Spacer(1, 1*cm))

        # Author
        story.append(Paragraph(f"作者：{novel_data.get('author', '佚名')}", cn_style))
        story.append(Spacer(1, 0.5*cm))

        # Summary
        if novel_data.get("summary"):
            story.append(Paragraph(novel_data["summary"], cn_style))
            story.append(Spacer(1, 1*cm))

        # Chapters
        for i, chapter in enumerate(novel_data.get("chapters", [])):
            if i > 0:
                story.append(PageBreak())
            story.append(Paragraph(
                f"第{chapter.get('number', i+1)}章 {chapter.get('title', '')}",
                ParagraphStyle('ChTitle', parent=cn_style, fontSize=14, leading=20),
            ))
            story.append(Spacer(1, 0.5*cm))

            content = chapter.get("content", "")
            for para in content.split("\n\n"):
                para = para.strip()
                if para:
                    story.append(Paragraph(para.replace("\n", "<br/>"), cn_style))

        doc.build(story)
        return buffer.getvalue()

    @staticmethod
    def _build_html(novel_data: Dict[str, Any]) -> str:
        """Build HTML for weasyprint"""
        title = novel_data.get("title", "未命名小说")
        author = novel_data.get("author", "佚名")
        summary = novel_data.get("summary", "")
        chapters = novel_data.get("chapters", [])

        chapter_html = []
        for i, ch in enumerate(chapters):
            content = ch.get("content", "").replace("\n\n", "</p><p>")
            chapter_html.append(f"""
    <section class="chapter">
      <h2>第{ch.get('number', i+1)}章 {ch.get('title', '')}</h2>
      <p>{content}</p>
    </section>""")

        return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <title>{title}</title>
  <style>
    @page {{ size: A5; margin: 2cm; }}
    body {{ font-family: 'SimSun', serif; font-size: 11pt; line-height: 1.8; }}
    h1 {{ text-align: center; font-size: 18pt; }}
    h2 {{ font-size: 14pt; margin-top: 2em; }}
    .author {{ text-align: center; color: #666; }}
    .summary {{ font-style: italic; }}
  </style>
</head>
<body>
  <h1>{title}</h1>
  <p class="author">{author}</p>
  <p class="summary">{summary}</p>
  {chr(10).join(chapter_html)}
</body>
</html>"""
