"""
Export Manager — 导出管理器

Orchestrates export to multiple formats with consistent options.
"""
from __future__ import annotations

import logging
import os
from typing import Any, Dict, List, Optional

from .base_exporter import ExportFormat, ExportResult
from .docx_exporter import DOCXExporter
from .epub_exporter import EPUBExporter
from .pdf_exporter import PDFExporter

logger = logging.getLogger(__name__)


class ExportManager:
    """Orchestrates novel exports to multiple formats"""

    _EXPORTERS = {
        ExportFormat.DOCX: DOCXExporter,
        ExportFormat.EPUB: EPUBExporter,
        ExportFormat.PDF: PDFExporter,
    }

    def __init__(self, output_dir: str = "./exports"):
        self._output_dir = output_dir

    async def export(
        self,
        novel_data: Dict[str, Any],
        formats: List[ExportFormat] = None,
        output_dir: str = None,
        **options,
    ) -> List[ExportResult]:
        """
        Export novel to specified formats

        Args:
            novel_data: Novel data dictionary
            formats: List of export formats (default: all)
            output_dir: Output directory (default: self._output_dir)
            **options: Passed through to exporters

        Returns:
            List of ExportResult objects
        """
        formats = formats or list(self._EXPORTERS.keys())
        output_dir = output_dir or self._output_dir
        os.makedirs(output_dir, exist_ok=True)

        results = []
        for fmt in formats:
            if fmt not in self._EXPORTERS:
                results.append(ExportResult(
                    format=fmt,
                    file_path="",
                    success=False,
                    error_message=f"Unsupported format: {fmt}",
                ))
                continue

            exporter = self._EXPORTERS[fmt]()
            filename = self._generate_filename(novel_data, fmt)
            filepath = os.path.join(output_dir, filename)

            result = await exporter.export(novel_data, filepath, **options)
            results.append(result)

            if result.success:
                logger.info(f"Exported {fmt.value}: {result.file_path} ({result.file_size_bytes} bytes)")
            else:
                logger.error(f"Failed to export {fmt.value}: {result.error_message}")

        return results

    async def export_single(
        self,
        novel_data: Dict[str, Any],
        fmt: ExportFormat,
        output_path: str = None,
        **options,
    ) -> ExportResult:
        """Export to a single format"""
        if fmt not in self._EXPORTERS:
            return ExportResult(
                format=fmt,
                file_path="",
                success=False,
                error_message=f"Unsupported format: {fmt}",
            )

        exporter = self._EXPORTERS[fmt]()
        filepath = output_path or os.path.join(
            self._output_dir,
            self._generate_filename(novel_data, fmt),
        )
        os.makedirs(os.path.dirname(filepath), exist_ok=True)
        return await exporter.export(novel_data, filepath, **options)

    @staticmethod
    def _generate_filename(novel_data: Dict[str, Any], fmt: ExportFormat) -> str:
        """Generate output filename"""
        title = novel_data.get("title", "未命名小说")
        # Sanitize filename
        import re
        safe_title = re.sub(r'[<>:"/\\|?*]', '_', title)
        return f"{safe_title}.{fmt.value}"

    @staticmethod
    def get_supported_formats() -> List[str]:
        """Get list of supported export formats"""
        return [f.value for f in ExportManager._EXPORTERS.keys()]
