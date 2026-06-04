import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import { Export } from './entities/export.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { ProjectAccessService } from '../common/project-access.service';
import {
  ExportStrategy,
  TxtExporter,
  EpubExporter,
  PdfExporter,
} from './strategies';

@Injectable()
export class ExportService {
  private readonly logger = new Logger(ExportService.name);
  private readonly storagePath: string;
  private readonly strategies: Map<string, ExportStrategy>;


  constructor(
    @InjectRepository(Export)
    private readonly exportRepo: Repository<Export>,
    @InjectRepository(Chapter)
    private readonly chapterRepo: Repository<Chapter>,
    private readonly projectAccess: ProjectAccessService,
    private config: ConfigService,
  ) {
    this.storagePath = this.config.get('STORAGE_PATH', path.join(process.cwd(), '.cloudweave'));

    // 注册所有导出策略 — 新增格式只需在这里加一行
    this.strategies = new Map<string, ExportStrategy>([
      [TxtExporter.prototype.format, new TxtExporter()],
      [EpubExporter.prototype.format, new EpubExporter()],
      [PdfExporter.prototype.format, new PdfExporter()],
    ]);
  }

  getSupportedFormats(): string[] {
    return Array.from(this.strategies.keys());
  }

  async export(projectId: string, userId: string, format: string) {
    const project = await this.projectAccess.requireOwnership(projectId, userId);

    const strategy = this.strategies.get(format);
    if (!strategy) {
      throw new NotFoundException(`不支持的导出格式: ${format}。支持: ${this.getSupportedFormats().join(', ')}`);
    }

    const chapters = await this.chapterRepo.find({
      where: { projectId },
      order: { chapterNumber: 'ASC' },
    });

    if (chapters.length === 0) {
      throw new NotFoundException('没有可导出的章节');
    }

    const exportDir = path.join(this.storagePath, projectId, 'exports');
    fs.mkdirSync(exportDir, { recursive: true });

    const timestamp = Date.now();
    const { filePath, fileSize } = strategy.export(project, chapters, exportDir, timestamp);

    const exportRecord = this.exportRepo.create({ projectId, format, filePath, fileSize });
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

  async getExports(projectId: string, userId: string) {
    await this.projectAccess.requireOwnership(projectId, userId);
    return this.exportRepo.find({ where: { projectId }, order: { createdAt: 'DESC' } });
  }

  async getExportFile(projectId: string, exportId: string, userId: string) {
    await this.projectAccess.requireOwnership(projectId, userId);
    const exportRecord = await this.exportRepo.findOne({ where: { id: exportId, projectId } });
    if (!exportRecord) throw new NotFoundException('导出记录不存在');
    if (!fs.existsSync(exportRecord.filePath)) throw new NotFoundException('文件已过期');
    return { filePath: exportRecord.filePath, format: exportRecord.format, fileSize: exportRecord.fileSize };
  }
}
