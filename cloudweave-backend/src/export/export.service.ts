import { Injectable, NotFoundException, ForbiddenException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import { Export } from './entities/export.entity';
import { Project } from '../projects/entities/project.entity';
import { Chapter } from '../chapters/entities/chapter.entity';

@Injectable()
export class ExportService {
  private readonly logger = new Logger(ExportService.name);
  private readonly storagePath: string;

  constructor(
    @InjectRepository(Export)
    private readonly exportRepo: Repository<Export>,
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
    @InjectRepository(Chapter)
    private readonly chapterRepo: Repository<Chapter>,
    private config: ConfigService,
  ) {
    this.storagePath = this.config.get('STORAGE_PATH', path.join(process.cwd(), '.cloudweave'));
  }

  private async validateProject(projectId: string, userId: string): Promise<Project> {
    const project = await this.projectRepo.findOne({ where: { id: projectId } });
    if (!project) throw new NotFoundException('项目不存在');
    if (project.userId !== userId) throw new ForbiddenException('无权访问该项目');
    return project;
  }

  /** 导出小说 */
  async export(projectId: string, userId: string, format: 'txt' | 'epub' | 'pdf') {
    const project = await this.validateProject(projectId, userId);

    // 获取所有章节
    const chapters = await this.chapterRepo.find({
      where: { projectId },
      order: { chapterNumber: 'ASC' },
    });

    if (chapters.length === 0) {
      throw new NotFoundException('没有可导出的章节');
    }

    // 确保导出目录存在
    const exportDir = path.join(this.storagePath, projectId, 'exports');
    fs.mkdirSync(exportDir, { recursive: true });

    const timestamp = Date.now();
    let filePath: string;
    let fileSize: number;

    switch (format) {
      case 'txt':
        ({ filePath, fileSize } = this.generateTxt(project, chapters, exportDir, timestamp));
        break;
      case 'epub':
        ({ filePath, fileSize } = this.generateEpub(project, chapters, exportDir, timestamp));
        break;
      case 'pdf':
        ({ filePath, fileSize } = this.generatePdf(project, chapters, exportDir, timestamp));
        break;
    }

    // 保存导出记录
    const exportRecord = this.exportRepo.create({
      projectId,
      format,
      filePath,
      fileSize,
    });
    await this.exportRepo.save(exportRecord);

    this.logger.log(`导出完成: ${format} ${fileSize} bytes → ${filePath}`);

    return {
      success: true,
      format,
      filePath,
      fileSize,
      chapters: chapters.length,
      downloadUrl: `/api/v1/projects/${projectId}/exports/${exportRecord.id}`,
    };
  }

  /** 获取导出历史 */
  async getExports(projectId: string, userId: string) {
    await this.validateProject(projectId, userId);
    return this.exportRepo.find({
      where: { projectId },
      order: { createdAt: 'DESC' },
    });
  }

  /** 获取导出文件 */
  async getExportFile(projectId: string, exportId: string, userId: string) {
    await this.validateProject(projectId, userId);
    const exportRecord = await this.exportRepo.findOne({
      where: { id: exportId, projectId },
    });
    if (!exportRecord) throw new NotFoundException('导出记录不存在');
    if (!fs.existsSync(exportRecord.filePath)) throw new NotFoundException('文件已过期');
    return {
      filePath: exportRecord.filePath,
      format: exportRecord.format,
      fileSize: exportRecord.fileSize,
    };
  }

  /** 生成 TXT */
  private generateTxt(project: Project, chapters: Chapter[], exportDir: string, timestamp: number) {
    const lines: string[] = [];

    // 封面页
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

    // 目录
    lines.push('目  录');
    lines.push('─'.repeat(30));
    for (const ch of chapters) {
      lines.push(`  第${ch.chapterNumber}章  ${ch.title || '无标题'}`);
    }
    lines.push('');
    lines.push('');

    // 正文
    for (const ch of chapters) {
      lines.push('─'.repeat(30));
      lines.push(`第${ch.chapterNumber}章 ${ch.title || ''}`);
      lines.push('─'.repeat(30));
      lines.push('');
      if (ch.content) {
        lines.push(ch.content);
      }
      lines.push('');
      lines.push('');
    }

    const content = lines.join('\n');
    const filePath = path.join(exportDir, `${project.title}_${timestamp}.txt`);
    fs.writeFileSync(filePath, content, 'utf-8');

    return { filePath, fileSize: Buffer.byteLength(content, 'utf-8') };
  }

  /** 生成 EPUB（简化版，使用 XHTML） */
  private generateEpub(project: Project, chapters: Chapter[], exportDir: string, timestamp: number) {
    // EPUB 实质是 ZIP 包含 XHTML 文件
    // 这里生成简化版：单个 HTML 文件（可直接阅读）
    const html = this.generateHtml(project, chapters);
    const filePath = path.join(exportDir, `${project.title}_${timestamp}.html`);
    fs.writeFileSync(filePath, html, 'utf-8');

    return { filePath, fileSize: Buffer.byteLength(html, 'utf-8') };
  }

  /** 生成 PDF（简化版：先生成 HTML，PDF 需要外部工具） */
  private generatePdf(project: Project, chapters: Chapter[], exportDir: string, timestamp: number) {
    // PDF 生成需要 puppeteer 或 pdfkit 等库
    // 这里先生成 HTML，后续可集成 PDF 转换
    const html = this.generateHtml(project, chapters);
    const filePath = path.join(exportDir, `${project.title}_${timestamp}.html`);
    fs.writeFileSync(filePath, html, 'utf-8');

    return { filePath, fileSize: Buffer.byteLength(html, 'utf-8') };
  }

  /** 生成 HTML */
  private generateHtml(project: Project, chapters: Chapter[]): string {
    const chapterHtml = chapters.map((ch) => `
      <div class="chapter">
        <h2>第${ch.chapterNumber}章 ${ch.title || ''}</h2>
        <div class="content">${this.escapeHtml(ch.content || '').replace(/\n/g, '<br/>')}</div>
      </div>
    `).join('');

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <title>${this.escapeHtml(project.title)}</title>
  <style>
    body { font-family: "Noto Serif SC", serif; max-width: 800px; margin: 0 auto; padding: 40px; line-height: 1.8; }
    .cover { text-align: center; padding: 100px 0; }
    .cover h1 { font-size: 2.5em; margin-bottom: 20px; }
    .cover .desc { color: #666; font-size: 1.1em; }
    .toc { margin: 40px 0; }
    .toc h2 { border-bottom: 2px solid #333; padding-bottom: 10px; }
    .toc ul { list-style: none; padding: 0; }
    .toc li { padding: 5px 0; }
    .chapter { margin: 60px 0; page-break-before: always; }
    .chapter h2 { text-align: center; margin-bottom: 30px; }
    .content { text-indent: 2em; }
  </style>
</head>
<body>
  <div class="cover">
    <h1>${this.escapeHtml(project.title)}</h1>
    ${project.description ? `<p class="desc">${this.escapeHtml(project.description)}</p>` : ''}
  </div>
  <div class="toc">
    <h2>目录</h2>
    <ul>
      ${chapters.map((ch) => `<li>第${ch.chapterNumber}章 ${this.escapeHtml(ch.title || '无标题')}</li>`).join('')}
    </ul>
  </div>
  ${chapterHtml}
</body>
</html>`;
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
