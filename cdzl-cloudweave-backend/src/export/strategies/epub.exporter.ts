import * as fs from 'fs';
import * as path from 'path';
import { Project } from '../../projects/entities/project.entity';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { ExportStrategy, ExportResult } from './export-strategy.interface';
import { generateHtmlContent } from './html-helper';

export class EpubExporter implements ExportStrategy {
  readonly format = 'epub';
  readonly extension = '.html'; // 简化：生成 HTML（完整 EPUB 需 zip + mimetype）

  export(project: Project, chapters: Chapter[], exportDir: string, timestamp: number): ExportResult {
    const html = generateHtmlContent(project, chapters);
    const filePath = path.join(exportDir, `${project.title}_${timestamp}.html`);
    fs.writeFileSync(filePath, html, 'utf-8');
    return { filePath, fileSize: Buffer.byteLength(html, 'utf-8') };
  }
}
