"""
EPUB Exporter — 导出为 EPUB 电子书格式
"""
from __future__ import annotations

import logging
import os
from typing import Any, Dict, List

from .base_exporter import BaseExporter, ExportFormat, ExportResult

logger = logging.getLogger(__name__)


class EPUBExporter(BaseExporter):
    """EPUB e-book exporter"""

    format = ExportFormat.EPUB

    async def export(
        self,
        novel_data: Dict[str, Any],
        output_path: str,
        **options,
    ) -> ExportResult:
        """Export to .epub"""
        try:
            epub_content = self._build_epub(novel_data, **options)

            with open(output_path, "wb") as f:
                f.write(epub_content)

            file_size = os.path.getsize(output_path)
            return ExportResult(
                format=ExportFormat.EPUB,
                file_path=output_path,
                file_size_bytes=file_size,
                success=True,
                metadata={
                    "chapters_exported": len(novel_data.get("chapters", [])),
                },
            )
        except Exception as e:
            logger.exception("EPUB export failed")
            return ExportResult(
                format=ExportFormat.EPUB,
                file_path=output_path,
                success=False,
                error_message=str(e),
            )

    def _build_epub(self, novel_data: Dict[str, Any], **options) -> bytes:
        """Build EPUB content"""
        import io
        import zipfile
        import uuid

        title = novel_data.get("title", "未命名小说")
        author = novel_data.get("author", "佚名")
        summary = novel_data.get("summary", "")
        chapters = novel_data.get("chapters", [])
        book_uuid = str(uuid.uuid4())
        lang = options.get("language", "zh-CN")

        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as zf:
            # mimetype (must be first, uncompressed)
            zf.writestr("mimetype", "application/epub+zip", compress_type=zipfile.ZIP_STORED)

            # container.xml
            zf.writestr("META-INF/container.xml", f'''<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>''')

            # content.opf
            manifest_items = []
            spine_items = []
            for i, ch in enumerate(chapters):
                ch_id = f"chapter_{i+1}"
                ch_file = f"chapter_{i+1}.xhtml"
                manifest_items.append(
                    f'    <item id="{ch_id}" href="{ch_file}" media-type="application/xhtml+xml"/>'
                )
                spine_items.append(f'    <itemref idref="{ch_id}"/>')

            nav_id = "nav"
            nav_file = "nav.xhtml"
            manifest_items.append(
                f'    <item id="{nav_id}" href="{nav_file}" media-type="application/xhtml+xml" properties="nav"/>'
            )

            opf = f'''<?xml version="1.0" encoding="UTF-8"?>
<package version="3.0" unique-identifier="book-id"
         xmlns="http://www.idpf.org/2007/opf">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>{self._xml_escape(title)}</dc:title>
    <dc:creator>{self._xml_escape(author)}</dc:creator>
    <dc:language>{lang}</dc:language>
    <dc:identifier id="book-id">urn:uuid:{book_uuid}</dc:identifier>
    <meta property="dcterms:modified">{self._now_iso()}</meta>
  </metadata>
  <manifest>
{chr(10).join(manifest_items)}
  </manifest>
  <spine>
    <itemref idref="{nav_id}"/>
{chr(10).join(spine_items)}
  </spine>
</package>'''
            zf.writestr("OEBPS/content.opf", opf)

            # Navigation
            nav_links = []
            for i, ch in enumerate(chapters):
                nav_links.append(
                    f'      <li><a href="chapter_{i+1}.xhtml">第{ch.get("number", i+1)}章 {self._xml_escape(ch.get("title", ""))}</a></li>'
                )
            nav = f'''<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>目录</title></head>
<body>
  <nav epub:type="toc">
    <h1>目录</h1>
    <ol>
{chr(10).join(nav_links)}
    </ol>
  </nav>
</body>
</html>'''
            zf.writestr("OEBPS/nav.xhtml", nav)

            # Chapter files
            for i, ch in enumerate(chapters):
                ch_content = self._xml_escape(ch.get("content", ""))
                ch_html = f'''<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
  <title>第{ch.get("number", i+1)}章 {self._xml_escape(ch.get("title", ""))}</title>
</head>
<body>
  <h1>第{ch.get("number", i+1)}章 {self._xml_escape(ch.get("title", ""))}</h1>
  {ch_content.replace(chr(10)+chr(10), '</p><p>')}
</body>
</html>'''
                zf.writestr(f"OEBPS/chapter_{i+1}.xhtml", ch_html)

        return buffer.getvalue()

    @staticmethod
    def _xml_escape(text: str) -> str:
        """Escape XML special characters"""
        return (text
                .replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace('"', "&quot;"))

    @staticmethod
    def _now_iso() -> str:
        return datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
