import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GenerationRun } from './entities/generation-run.entity';
import { GenerationPreset } from './entities/generation-preset.entity';
import { GenerationTemplate } from './entities/generation-template.entity';
import { Novel } from '../novels/entities/novel.entity';
import { CreateGenerationRunDto } from './dto/create-generation-run.dto';
import { CreateGenerationPresetDto, UpdateGenerationPresetDto } from './dto/create-generation-preset.dto';
import { CreateGenerationTemplateDto, UpdateGenerationTemplateDto } from './dto/create-generation-template.dto';
import { StoryPipelineService } from './pipeline/story-pipeline.service';

function fetchWithTimeout(url: string, options: RequestInit, timeoutMs = 30000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

@Injectable()
export class GenerationService {
  private readonly logger = new Logger(GenerationService.name);

  constructor(
    @InjectRepository(GenerationRun) private runRepo: Repository<GenerationRun>,
    @InjectRepository(GenerationPreset) private presetRepo: Repository<GenerationPreset>,
    @InjectRepository(GenerationTemplate) private templateRepo: Repository<GenerationTemplate>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
    private readonly pipeline: StoryPipelineService,
  ) {}

  private async checkNovel(novelId: string, userId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId, userId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // ========================================================================
  // Generation Runs
  // ========================================================================
  async findAllRuns(novelId: string, userId: string) {
    return this.runRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } });
  }

  async findOneRun(id: string, userId: string) {
    const e = await this.runRepo.findOneBy({ id, userId });
    if (!e) throw new NotFoundException('GenerationRun not found');
    return e;
  }

  async createRun(userId: string, dto: CreateGenerationRunDto) {
    await this.checkNovel(dto.novelId, userId);
    return this.runRepo.save(this.runRepo.create({ ...dto, userId }));
  }

  /**
   * 使用十步管线生成章节（重写）
   */
  async generate(userId: string, dto: CreateGenerationRunDto) {
    const novel = await this.checkNovel(dto.novelId, userId);

    // 计算下一个章节编号
    const runs = await this.runRepo.find({
      where: { novelId: dto.novelId },
      order: { createdAt: 'DESC' },
      take: 1,
    });

    let chapterNumber: number;
    try {
      let inputObj: Record<string, unknown> = {};
      if (dto.inputParams) {
        inputObj = typeof dto.inputParams === 'string'
          ? JSON.parse(dto.inputParams)
          : (dto.inputParams as unknown as Record<string, unknown>);
      }
      chapterNumber = (inputObj.chapterNumber as number) || (runs.length + 1);
    } catch {
      chapterNumber = runs.length + 1;
    }

    // 创建运行记录
    const run = this.runRepo.create({
      ...dto,
      userId,
      status: 'running',
      chapterTitle: `第${chapterNumber}章`,
    });
    const saved = await this.runRepo.save(run);

    const startTime = Date.now();

    try {
      // 使用十步管线
      const result = await this.pipeline.execute(dto.novelId, chapterNumber, userId);

      saved.outputText = result.content;
      saved.chapterTitle = result.chapterTitle;
      saved.status = 'completed';
      saved.tokenUsage = result.metadata.tokenUsage;
      saved.durationMs = Date.now() - startTime;

      this.logger.log(`Chapter ${chapterNumber} generated via 10-step pipeline in ${saved.durationMs}ms`);
    } catch (err: any) {
      // 降级：直接调 LLM
      this.logger.warn(`Pipeline failed, falling back to direct LLM: ${err.message}`);

      try {
        const response = await fetchWithTimeout('http://127.0.0.1:18006/api/v1/engine/llm/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            promptNodeKey: dto.promptNodeKey,
            inputParams: dto.inputParams,
          }),
        });
        const data = await response.json();
        saved.outputText = data.text || data.output || JSON.stringify(data);
        saved.status = 'completed';
        saved.tokenUsage = data.usage?.total_tokens || 0;
        saved.durationMs = Date.now() - startTime;
      } catch (fallbackErr: any) {
        saved.status = 'failed';
        saved.errorMessage = `Pipeline: ${err.message}; Fallback: ${fallbackErr.message}`;
        saved.durationMs = Date.now() - startTime;
      }
    }

    return this.runRepo.save(saved);
  }

  // ========================================================================
  // Presets (保留)
  // ========================================================================
  async findAllPresets(novelId: string, userId: string) { return this.presetRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } }); }
  async findOnePreset(id: string, userId: string) { const e = await this.presetRepo.findOneBy({ id, userId }); if (!e) throw new NotFoundException(); return e; }
  async createPreset(userId: string, dto: CreateGenerationPresetDto) { await this.checkNovel(dto.novelId, userId); return this.presetRepo.save(this.presetRepo.create({ ...dto, userId })); }
  async updatePreset(id: string, userId: string, dto: UpdateGenerationPresetDto) { const e = await this.findOnePreset(id, userId); Object.assign(e, dto); return this.presetRepo.save(e); }
  async removePreset(id: string, userId: string) { return this.presetRepo.remove(await this.findOnePreset(id, userId)); }

  // ========================================================================
  // Templates (保留)
  // ========================================================================
  async findAllTemplates(novelId: string, userId: string) { return this.templateRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } }); }
  async findOneTemplate(id: string, userId: string) { const e = await this.templateRepo.findOneBy({ id, userId }); if (!e) throw new NotFoundException(); return e; }
  async createTemplate(userId: string, dto: CreateGenerationTemplateDto) { await this.checkNovel(dto.novelId, userId); return this.templateRepo.save(this.templateRepo.create({ ...dto, userId })); }
  async updateTemplate(id: string, userId: string, dto: UpdateGenerationTemplateDto) { const e = await this.findOneTemplate(id, userId); Object.assign(e, dto); return this.templateRepo.save(e); }
  async removeTemplate(id: string, userId: string) { return this.templateRepo.remove(await this.findOneTemplate(id, userId)); }
}
