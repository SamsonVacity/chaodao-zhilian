import { Injectable, NotFoundException, ForbiddenException, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from '../projects/entities/project.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { Outline } from '../outlines/entities/outline.entity';
import { Character } from '../characters/entities/character.entity';
import { AiService } from '../ai/ai.service';
import { PromptsService } from '../ai/prompts/prompts.service';

type PipelineStage = 'stage-1' | 'stage-2' | 'stage-3' | 'stage-4' | 'stage-5' | 'stage-6' | 'stage-7';
type PipelineStatus = 'idle' | 'running' | 'paused' | 'completed' | 'failed';

const STAGES: PipelineStage[] = ['stage-1', 'stage-2', 'stage-3', 'stage-4', 'stage-5', 'stage-6', 'stage-7'];
const STAGE_NAMES: Record<PipelineStage, string> = {
  'stage-1': '构思',
  'stage-2': '人物',
  'stage-3': '大纲',
  'stage-4': '初稿',
  'stage-5': '修订',
  'stage-6': '润色',
  'stage-7': '汇编',
};

@Injectable()
export class PipelineService {
  private readonly logger = new Logger(PipelineService.name);
  private readonly runningProjects = new Set<string>();

  constructor(
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
    @InjectRepository(Chapter)
    private readonly chapterRepo: Repository<Chapter>,
    @InjectRepository(Outline)
    private readonly outlineRepo: Repository<Outline>,
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
    private readonly aiService: AiService,
    private readonly prompts: PromptsService,
  ) {}

  private async validateProject(projectId: string, userId: string): Promise<Project> {
    const project = await this.projectRepo.findOne({ where: { id: projectId } });
    if (!project) throw new NotFoundException('项目不存在');
    if (project.userId !== userId) throw new ForbiddenException('无权访问该项目');
    return project;
  }

  /** 启动流水线 */
  async start(projectId: string, userId: string, params: {
    chapters?: number;
    wordsPerChapter?: number;
    model?: string;
    startFrom?: string;
    agentModels?: Record<string, string | undefined>;
  }) {
    const project = await this.validateProject(projectId, userId);

    if (this.runningProjects.has(projectId)) {
      throw new BadRequestException('流水线正在运行中');
    }

    const startStage = params.startFrom as PipelineStage || 'stage-1';
    const startIndex = STAGES.indexOf(startStage);

    // 确定 agentModels：用户传参 > 项目存储配置 > 统一 model fallback
    const resolvedAgentModels = params.agentModels
      || (project.agentModelConfig ? { ...project.agentModelConfig } : undefined);

    // 更新项目状态
    project.pipelineStatus = 'running';
    project.pipelineStage = startStage;
    project.pipelineProgress = {};
    await this.projectRepo.save(project);

    this.runningProjects.add(projectId);

    // 异步执行流水线（不阻塞请求）
    this.executePipeline(project, {
      chapters: params.chapters || 80,
      wordsPerChapter: params.wordsPerChapter || 3000,
      model: params.model || 'deepseek-v4',
      agentModels: resolvedAgentModels as Record<string, string | undefined> | undefined,
      startIndex,
    }).catch((err) => {
      this.logger.error(`流水线失败: project=${projectId}, error=${err.message}`);
      this.projectRepo.update(projectId, {
        pipelineStatus: 'failed',
      }).catch(() => {});
    }).finally(() => {
      this.runningProjects.delete(projectId);
    });

    return {
      message: '流水线已启动',
      projectId,
      startStage,
      stages: STAGES.slice(startIndex).map((s) => ({ id: s, name: STAGE_NAMES[s] })),
    };
  }

  /** 获取流水线状态 */
  async getStatus(projectId: string, userId: string) {
    const project = await this.validateProject(projectId, userId);
    return {
      projectId,
      status: project.pipelineStatus || 'idle',
      currentStage: project.pipelineStage,
      progress: project.pipelineProgress || {},
      stages: STAGES.map((s) => ({
        id: s,
        name: STAGE_NAMES[s],
        status: this.getStageStatus(project.pipelineProgress || {}, s, project.pipelineStage, project.pipelineStatus),
      })),
    };
  }

  private getStageStatus(progress: Record<string, number>, stage: string, currentStage: string | null, status: string | null): string {
    if (status === 'idle') return 'pending';
    if (status === 'failed' && stage === currentStage) return 'failed';
    if (progress[stage] === 100) return 'completed';
    if (stage === currentStage && status === 'running') return 'running';
    if (stage === currentStage && status === 'paused') return 'paused';
    return 'pending';
  }

  /** 暂停流水线 */
  async pause(projectId: string, userId: string) {
    const project = await this.validateProject(projectId, userId);
    if (project.pipelineStatus !== 'running') {
      throw new BadRequestException('流水线未在运行中');
    }
    project.pipelineStatus = 'paused';
    await this.projectRepo.save(project);
    return { message: '流水线已暂停', projectId };
  }

  /** 恢复流水线 */
  async resume(projectId: string, userId: string) {
    const project = await this.validateProject(projectId, userId);
    if (project.pipelineStatus !== 'paused') {
      throw new BadRequestException('流水线未处于暂停状态');
    }
    project.pipelineStatus = 'running';
    await this.projectRepo.save(project);

    // 重新执行当前阶段
    const currentStage = project.pipelineStage as PipelineStage;
    const startIndex = STAGES.indexOf(currentStage);

    this.runningProjects.add(projectId);
    this.executePipeline(project, {
      chapters: 80,
      wordsPerChapter: 3000,
      model: 'deepseek-v4',
      startIndex,
    }).catch((err) => {
      this.logger.error(`流水线恢复失败: project=${projectId}, error=${err.message}`);
    }).finally(() => {
      this.runningProjects.delete(projectId);
    });

    return { message: '流水线已恢复', projectId, currentStage };
  }

  /** 根据 Agent 类型获取对应模型（fallback 到统一 model） */
  private getModel(model: string, agentModels: Record<string, string | undefined> | undefined, agentType: string): string {
    if (agentModels?.[agentType]) {
      return agentModels[agentType]!;
    }
    return model;
  }

  /** 执行流水线 */
  private async executePipeline(project: Project, params: {
    chapters: number;
    wordsPerChapter: number;
    model: string;
    agentModels?: Record<string, string | undefined>;
    startIndex: number;
  }) {
    const { chapters, wordsPerChapter, startIndex } = params;

    for (let i = startIndex; i < STAGES.length; i++) {
      const stage = STAGES[i];

      // 检查是否暂停
      const freshProject = await this.projectRepo.findOne({ where: { id: project.id } });
      if (freshProject?.pipelineStatus === 'paused') {
        this.logger.log(`流水线已暂停: stage=${stage}`);
        return;
      }

      // 更新当前阶段
      await this.projectRepo.update(project.id, { pipelineStage: stage });
      this.logger.log(`开始执行阶段: ${stage} (${STAGE_NAMES[stage]})`);

      try {
        switch (stage) {
          case 'stage-1':
            await this.executeConcept(project, this.getModel(params.model, params.agentModels, 'concept'));
            break;
          case 'stage-2':
            await this.executeCharacters(project, this.getModel(params.model, params.agentModels, 'character'));
            break;
          case 'stage-3':
            await this.executeOutline(project, chapters, this.getModel(params.model, params.agentModels, 'outline'));
            break;
          case 'stage-4':
            await this.executeDraft(project, chapters, wordsPerChapter, this.getModel(params.model, params.agentModels, 'draft'));
            break;
          case 'stage-5':
            await this.executeRevise(project, this.getModel(params.model, params.agentModels, 'revise'));
            break;
          case 'stage-6':
            await this.executePolish(project, this.getModel(params.model, params.agentModels, 'polish'));
            break;
          case 'stage-7':
            await this.executeCompile(project);
            break;
        }

        // 更新进度
        const progress = (freshProject?.pipelineProgress || {}) as Record<string, number>;
        progress[stage] = 100;
        await this.projectRepo.update(project.id, { pipelineProgress: progress });
      } catch (err: any) {
        this.logger.error(`阶段 ${stage} 执行失败: ${err.message}`);
        await this.projectRepo.update(project.id, { pipelineStatus: 'failed' });
        throw err;
      }
    }

    // 全部完成
    await this.projectRepo.update(project.id, {
      pipelineStatus: 'completed',
      status: 'completed',
    });
    this.logger.log(`流水线完成: project=${project.id}`);
  }

  /** Stage 1: 构思 */
  private async executeConcept(project: Project, model: string) {
    const prompt = this.prompts.render('concept', {
      user_input: project.description || project.title,
    });

    const result = await this.aiService.generate(model, {
      prompt,
      systemPrompt: '你是一位资深小说策划大师。请严格按照 JSON 格式输出。',
      maxTokens: 4000,
      temperature: 0.7,
    });

    // 更新项目描述
    await this.projectRepo.update(project.id, {
      description: result.content.slice(0, 2000),
      config: { ...(project.config || {}), concept: result.content } as any,
    });
  }

  /** Stage 2: 人物（由大纲生成时自动创建） */
  private async executeCharacters(project: Project, model: string) {
    // 人物通常在大纲阶段一起生成，这里标记完成
    this.logger.log('人物阶段：使用已有人物设定');
  }

  /** Stage 3: 大纲 */
  private async executeOutline(project: Project, chapters: number, model: string) {
    const characters = await this.characterRepo.find({ where: { projectId: project.id } });

    const prompt = this.prompts.render('outline', {
      world_setting: project.description || '暂无',
      characters: characters.map((c) => `${c.name}(${c.role}): ${c.description || ''}`).join('\n') || '暂无',
      main_plot: project.description || '暂无',
      target_chapters: chapters,
    });

    const result = await this.aiService.generate(model, {
      prompt,
      systemPrompt: '你是一位小说结构大师。请严格按照 JSON 格式输出。',
      maxTokens: 8000,
      temperature: 0.7,
    });

    // 解析并创建大纲
    try {
      const jsonMatch = result.content.match(/```(?:json)?\s*([\s\S]*?)```/) || [null, result.content];
      const data = JSON.parse(jsonMatch[1]!.trim());
      const volumes = data.volumes || [];

      for (let vi = 0; vi < volumes.length; vi++) {
        const vol = volumes[vi];
        const volumeNode = this.outlineRepo.create({
          projectId: project.id,
          title: vol.title || `第${vi + 1}卷`,
          summary: vol.summary || '',
          depth: 0,
          sortOrder: vi + 1,
        });
        const saved = await this.outlineRepo.save(volumeNode);

        for (let ci = 0; ci < (vol.chapters || []).length; ci++) {
          const ch = vol.chapters[ci];
          await this.outlineRepo.save(this.outlineRepo.create({
            projectId: project.id,
            parentId: saved.id,
            title: ch.title || `第${ch.chapter_number || ci + 1}章`,
            summary: ch.summary || '',
            depth: 1,
            sortOrder: ch.chapter_number || ci + 1,
          }));
        }
      }
    } catch (err) {
      this.logger.warn(`大纲 JSON 解析失败，跳过自动创建: ${err}`);
    }
  }

  /** Stage 4: 初稿（并行生成多章） */
  private async executeDraft(project: Project, chapters: number, wordsPerChapter: number, model: string) {
    // 获取所有大纲节点
    const outlines = await this.outlineRepo.find({
      where: { projectId: project.id, depth: 1 },
      order: { sortOrder: 'ASC' },
    });

    // 创建章节记录
    for (const outline of outlines) {
      const existing = await this.chapterRepo.findOne({
        where: { projectId: project.id, chapterNumber: outline.sortOrder },
      });
      if (!existing) {
        await this.chapterRepo.save(this.chapterRepo.create({
          projectId: project.id,
          chapterNumber: outline.sortOrder,
          title: outline.title,
        }));
      }
    }

    // 逐章生成（实际可改为并行）
    const chaptersToGenerate = await this.chapterRepo.find({
      where: { projectId: project.id, status: 'draft' },
      order: { chapterNumber: 'ASC' },
    });

    for (const chapter of chaptersToGenerate) {
      // 检查是否暂停
      const fresh = await this.projectRepo.findOne({ where: { id: project.id } });
      if (fresh?.pipelineStatus === 'paused') return;

      const outline = outlines.find((o) => o.sortOrder === chapter.chapterNumber);
      const prevChapter = await this.chapterRepo.findOne({
        where: { projectId: project.id, chapterNumber: chapter.chapterNumber - 1 },
      });

      const prompt = this.prompts.render('draft', {
        chapter_number: chapter.chapterNumber,
        chapter_title: chapter.title || `第${chapter.chapterNumber}章`,
        chapter_summary: outline?.summary || '暂无',
        world_summary: project.description || '暂无',
        characters_context: '暂无',
        previous_summary: prevChapter?.content?.slice(-500) || '',
        previous_ending: '',
        active_foreshadowing: '暂无',
        target_words: wordsPerChapter,
        tone: '引人入胜',
      });

      const result = await this.aiService.generate(model, {
        prompt,
        maxTokens: Math.min(wordsPerChapter * 2, 8000),
        temperature: 0.8,
      });

      const content = result.content.trim();
      chapter.content = content;
      chapter.wordCount = (content.match(/[\u4e00-\u9fff]/g) || []).length;
      chapter.status = 'ai_generated';
      await this.chapterRepo.save(chapter);
    }
  }

  /** Stage 5: 修订 */
  private async executeRevise(project: Project, model: string) {
    const chapters = await this.chapterRepo.find({
      where: { projectId: project.id, status: 'ai_generated' },
      order: { chapterNumber: 'ASC' },
    });

    for (const chapter of chapters) {
      const fresh = await this.projectRepo.findOne({ where: { id: project.id } });
      if (fresh?.pipelineStatus === 'paused') return;

      if (!chapter.content) continue;

      const prompt = this.prompts.render('revise', {
        chapter_number: chapter.chapterNumber,
        chapter_content: chapter.content.slice(0, 3000),
        previous_chapter_summary: '',
        next_chapter_summary: '',
        characters_context: '暂无',
        world_setting: project.description || '暂无',
      });

      const result = await this.aiService.generate(model, {
        prompt,
        maxTokens: 4000,
        temperature: 0.5,
      });

      // 尝试解析修订结果
      try {
        const jsonMatch = result.content.match(/```(?:json)?\s*([\s\S]*?)```/) || [null, result.content];
        const data = JSON.parse(jsonMatch[1]!.trim());
        if (data.revised_content) {
          chapter.content = data.revised_content;
          chapter.wordCount = (data.revised_content.match(/[\u4e00-\u9fff]/g) || []).length;
        }
      } catch {
        // 解析失败，保留原文
      }
      chapter.status = 'revised';
      await this.chapterRepo.save(chapter);
    }
  }

  /** Stage 6: 润色 */
  private async executePolish(project: Project, model: string) {
    const chapters = await this.chapterRepo.find({
      where: { projectId: project.id, status: 'revised' },
      order: { chapterNumber: 'ASC' },
    });

    for (const chapter of chapters) {
      const fresh = await this.projectRepo.findOne({ where: { id: project.id } });
      if (fresh?.pipelineStatus === 'paused') return;

      if (!chapter.content) continue;

      const prompt = this.prompts.render('polish', {
        chapter_number: chapter.chapterNumber,
        chapter_content: chapter.content.slice(0, 3000),
      });

      const result = await this.aiService.generate(model, {
        prompt,
        maxTokens: 4000,
        temperature: 0.6,
      });

      try {
        const jsonMatch = result.content.match(/```(?:json)?\s*([\s\S]*?)```/) || [null, result.content];
        const data = JSON.parse(jsonMatch[1]!.trim());
        if (data.polished_content) {
          chapter.content = data.polished_content;
          chapter.wordCount = (data.polished_content.match(/[\u4e00-\u9fff]/g) || []).length;
        }
      } catch {
        // 解析失败，保留原文
      }
      chapter.status = 'polished';
      await this.chapterRepo.save(chapter);
    }
  }

  /** Stage 7: 汇编 */
  private async executeCompile(project: Project) {
    const chapters = await this.chapterRepo.find({
      where: { projectId: project.id },
      order: { chapterNumber: 'ASC' },
    });

    const totalWords = chapters.reduce((sum, c) => sum + (c.wordCount || 0), 0);

    await this.projectRepo.update(project.id, {
      status: 'completed',
      config: {
        ...(project.config || {}),
        compile: {
          totalChapters: chapters.length,
          totalWords,
          completedAt: new Date().toISOString(),
        },
      } as any,
    });

    this.logger.log(`汇编完成: ${chapters.length} 章, ${totalWords} 字`);
  }
}
