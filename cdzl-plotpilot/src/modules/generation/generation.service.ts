import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GenerationRun } from './entities/generation-run.entity';
import { GenerationPreset } from './entities/generation-preset.entity';
import { GenerationTemplate } from './entities/generation-template.entity';
import { Novel } from '../novels/entities/novel.entity';
import { CreateGenerationRunDto } from './dto/create-generation-run.dto';
import { CreateGenerationPresetDto, UpdateGenerationPresetDto } from './dto/create-generation-preset.dto';
import { CreateGenerationTemplateDto, UpdateGenerationTemplateDto } from './dto/create-generation-template.dto';

@Injectable()
export class GenerationService {
  constructor(
    @InjectRepository(GenerationRun) private runRepo: Repository<GenerationRun>,
    @InjectRepository(GenerationPreset) private presetRepo: Repository<GenerationPreset>,
    @InjectRepository(GenerationTemplate) private templateRepo: Repository<GenerationTemplate>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string, userId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId, userId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  async findAllRuns(novelId: string, userId: string) { return this.runRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } }); }
  async findOneRun(id: string, userId: string) { const e = await this.runRepo.findOneBy({ id, userId }); if (!e) throw new NotFoundException(); return e; }
  async createRun(userId: string, dto: CreateGenerationRunDto) { await this.checkNovel(dto.novelId, userId); return this.runRepo.save(this.runRepo.create({ ...dto, userId })); }

  async generate(userId: string, dto: CreateGenerationRunDto) {
    await this.checkNovel(dto.novelId, userId);
    const run = this.runRepo.create({ ...dto, userId, status: 'running' });
    const saved = await this.runRepo.save(run);
    const startTime = Date.now();
    try {
      const response = await fetch('http://127.0.0.1:18006/api/v1/engine/llm/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ promptNodeKey: dto.promptNodeKey, inputParams: dto.inputParams }),
      });
      const data = await response.json();
      saved.outputText = data.text || JSON.stringify(data);
      saved.status = 'completed';
      saved.tokenUsage = data.usage?.total_tokens || 0;
      saved.durationMs = Date.now() - startTime;
    } catch (err: any) {
      saved.status = 'failed';
      saved.errorMessage = err.message;
      saved.durationMs = Date.now() - startTime;
    }
    return this.runRepo.save(saved);
  }

  async findAllPresets(novelId: string, userId: string) { return this.presetRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } }); }
  async findOnePreset(id: string, userId: string) { const e = await this.presetRepo.findOneBy({ id, userId }); if (!e) throw new NotFoundException(); return e; }
  async createPreset(userId: string, dto: CreateGenerationPresetDto) { await this.checkNovel(dto.novelId, userId); return this.presetRepo.save(this.presetRepo.create({ ...dto, userId })); }
  async updatePreset(id: string, userId: string, dto: UpdateGenerationPresetDto) { const e = await this.findOnePreset(id, userId); Object.assign(e, dto); return this.presetRepo.save(e); }
  async removePreset(id: string, userId: string) { return this.presetRepo.remove(await this.findOnePreset(id, userId)); }

  async findAllTemplates(novelId: string, userId: string) { return this.templateRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } }); }
  async findOneTemplate(id: string, userId: string) { const e = await this.templateRepo.findOneBy({ id, userId }); if (!e) throw new NotFoundException(); return e; }
  async createTemplate(userId: string, dto: CreateGenerationTemplateDto) { await this.checkNovel(dto.novelId, userId); return this.templateRepo.save(this.templateRepo.create({ ...dto, userId })); }
  async updateTemplate(id: string, userId: string, dto: UpdateGenerationTemplateDto) { const e = await this.findOneTemplate(id, userId); Object.assign(e, dto); return this.templateRepo.save(e); }
  async removeTemplate(id: string, userId: string) { return this.templateRepo.remove(await this.findOneTemplate(id, userId)); }
}
