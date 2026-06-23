import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OnboardingStage } from './entities/onboarding-stage.entity';
import { Novel } from '../novels/entities/novel.entity';
import { CreateOnboardingStageDto, UpdateStageDataDto, StageGenerateDto } from './dto/onboarding-stage.dto';

const DEFAULT_STAGES = [
  { stageKey: 'concept', stageName: '核心构思', stageOrder: 1 },
  { stageKey: 'genre', stageName: '类型设定', stageOrder: 2 },
  { stageKey: 'world_setting', stageName: '世界观设定', stageOrder: 3 },
  { stageKey: 'characters', stageName: '角色设计', stageOrder: 4 },
  { stageKey: 'plot_outline', stageName: '情节大纲', stageOrder: 5 },
  { stageKey: 'chapter_one', stageName: '第一章', stageOrder: 6 },
];

@Injectable()
export class OnboardingService {
  constructor(
    @InjectRepository(OnboardingStage) private stageRepo: Repository<OnboardingStage>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  /** Ensure default stages exist for a novel */
  async ensureStages(userId: string, novelId: string): Promise<void> {
    await this.checkNovel(novelId);
    for (const def of DEFAULT_STAGES) {
      const existing = await this.stageRepo.findOneBy({ novelId, userId, stageKey: def.stageKey });
      if (!existing) {
        const stage = this.stageRepo.create({ novelId, userId, ...def });
        await this.stageRepo.save(stage);
      }
    }
  }

  /** Get all stages for a novel */
  async getStages(userId: string, novelId: string): Promise<OnboardingStage[]> {
    await this.checkNovel(novelId);
    await this.ensureStages(userId, novelId);
    return this.stageRepo.find({ where: { novelId, userId }, order: { stageOrder: 'ASC' } });
  }

  /** Get a specific stage */
  async getStage(userId: string, novelId: string, stageKey: string): Promise<OnboardingStage> {
    await this.checkNovel(novelId);
    await this.ensureStages(userId, novelId);
    const stage = await this.stageRepo.findOneBy({ novelId, userId, stageKey });
    if (!stage) throw new NotFoundException(`Stage ${stageKey} not found`);
    return stage;
  }

  /** Submit or update stage data */
  async updateStageData(userId: string, novelId: string, stageKey: string, dto: UpdateStageDataDto): Promise<OnboardingStage> {
    const stage = await this.getStage(userId, novelId, stageKey);
    if (dto.inputData !== undefined) {
      stage.inputData = { ...stage.inputData, ...dto.inputData };
    }
    if (dto.outputData !== undefined) {
      stage.outputData = { ...stage.outputData, ...dto.outputData };
    }
    return this.stageRepo.save(stage);
  }

  /** AI-generate content for a stage */
  async generateStage(userId: string, novelId: string, stageKey: string, dto: StageGenerateDto): Promise<OnboardingStage> {
    const stage = await this.getStage(userId, novelId, stageKey);
    const novel = await this.checkNovel(novelId);

    // Build prompt context from stage input data
    const context = dto.context || {};
    const inputData = { ...stage.inputData, ...context };

    // Generate based on stage type (placeholder AI generation — real implementation
    // would call the LLM module; here we structure the output for each stage)
    let generatedContent: Record<string, any> = {};

    switch (stageKey) {
      case 'concept':
        generatedContent = {
          core_idea: `基于「${novel.title}」的核心构思：${inputData.idea || '(待AI生成)'}`,
          theme: inputData.theme || '(待AI生成)',
          tagline: inputData.tagline || '(待AI生成)',
          target_audience: inputData.targetAudience || '全年龄',
        };
        break;
      case 'genre':
        generatedContent = {
          primary_genre: inputData.genre || '奇幻',
          sub_genres: inputData.subGenres || [],
          tone: inputData.tone || '严肃',
          pace: inputData.pace || '中等',
          narrative_style: inputData.narrativeStyle || '第三人称',
        };
        break;
      case 'world_setting':
        generatedContent = {
          world_name: inputData.worldName || novel.title,
          era: inputData.era || '架空',
          magic_system: inputData.magicSystem || '(待AI生成)',
          social_structure: inputData.socialStructure || '(待AI生成)',
          key_locations: inputData.keyLocations || [],
          rules: inputData.rules || [],
        };
        break;
      case 'characters':
        generatedContent = {
          protagonist: inputData.protagonist || { name: '主角', description: '(待AI生成)' },
          antagonist: inputData.antagonist || { name: '反派', description: '(待AI生成)' },
          supporting: inputData.supporting || [],
          relationships: inputData.relationships || [],
        };
        break;
      case 'plot_outline':
        generatedContent = {
          three_act_structure: inputData.threeAct || { act1: '', act2: '', act3: '' },
          chapter_outlines: inputData.chapterOutlines || [],
          major_plot_points: inputData.majorPlotPoints || [],
          subplots: inputData.subplots || [],
        };
        break;
      case 'chapter_one':
        generatedContent = {
          opening_hook: inputData.openingHook || '(待AI生成)',
          scene_list: inputData.sceneList || [],
          chapter_outline: inputData.chapterOutline || '(待AI生成)',
          estimated_word_count: inputData.estimatedWordCount || 3000,
        };
        break;
      default:
        generatedContent = { message: 'Unknown stage type' };
    }

    stage.outputData = { ...stage.outputData, ...generatedContent, ai_generated: true, generated_at: new Date().toISOString() };
    return this.stageRepo.save(stage);
  }

  /** Skip a stage */
  async skipStage(userId: string, novelId: string, stageKey: string): Promise<OnboardingStage> {
    const stage = await this.getStage(userId, novelId, stageKey);
    stage.isSkipped = true;
    stage.isCompleted = false;
    return this.stageRepo.save(stage);
  }

  /** Mark a stage as completed */
  async completeStage(userId: string, novelId: string, stageKey: string, outputData?: Record<string, any>): Promise<OnboardingStage> {
    const stage = await this.getStage(userId, novelId, stageKey);
    stage.isCompleted = true;
    stage.isSkipped = false;
    stage.completedAt = new Date();
    if (outputData) {
      stage.outputData = { ...stage.outputData, ...outputData };
    }
    return this.stageRepo.save(stage);
  }

  /** Get overall onboarding progress */
  async getProgress(userId: string, novelId: string): Promise<{
    total: number;
    completed: number;
    skipped: number;
    remaining: number;
    percentage: number;
    stages: Array<{ stageKey: string; stageName: string; isCompleted: boolean; isSkipped: boolean }>;
  }> {
    await this.checkNovel(novelId);
    await this.ensureStages(userId, novelId);
    const stages = await this.stageRepo.find({ where: { novelId, userId }, order: { stageOrder: 'ASC' } });

    const completed = stages.filter(s => s.isCompleted).length;
    const skipped = stages.filter(s => s.isSkipped).length;
    const total = stages.length;
    const remaining = total - completed - skipped;
    const percentage = total > 0 ? Math.round(((completed + skipped) / total) * 100) : 0;

    return {
      total,
      completed,
      skipped,
      remaining,
      percentage,
      stages: stages.map(s => ({
        stageKey: s.stageKey,
        stageName: s.stageName,
        isCompleted: s.isCompleted,
        isSkipped: s.isSkipped,
      })),
    };
  }
}
