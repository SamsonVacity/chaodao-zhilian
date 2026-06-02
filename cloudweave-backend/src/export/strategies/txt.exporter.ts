import * as fs from 'fs';
import * as path from 'path';
import { Project } from '../../projects/entities/project.entity';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { ExportStrategy, ExportResult } from './export-strategy.interface';

export class TxtExporter implements ExportStrategy {
  readonly format = 'txt';
  readonly extension = '.txt';

  export(project: Project, chapters: Chapter[], exportDir: string, timestamp: number): ExportResult {
    const lines: string[] = [];
    
    lines.push('═'.repeat(50));
    lines.push('');
    lines.push(`  ${project.title}`);
    lines.push('');
    if (project.description) {
      lines.push(`  ${project.description}`);
      lines.push('');
    }
    lines.push('═'.repeat(50));
    lines.push('');
    lines.push('');
    lines.push('目  录');
    lines.push('─'.repeat(30));
    for (const ch of chapters) {
      lines.push(`  第${ch.chapterNumber}章  ${ch.title || '无标题'}`);
    }
    lines.push('');
    lines.push('');

    for (const ch of chapters) {
      lines.push('─'.repeat(30));
      lines.push(`第${ch.chapterNumber}章 ${ch.title || ''}`);
      lines.push('─'.repeat(30));
      lines.push('');
      if (ch.content) lines.push(ch.content);
      lines.push('');
      lines.push('');
    }

    const content = lines.join('\n');
    const filePath = path.join(exportDir, `${project.title}_${timestamp}.txt`);
    fs.writeFileSync(filePath, content, 'utf-8');
    return { filePath, fileSize: Buffer.byteLength(content, 'utf-8') };
  }
}
