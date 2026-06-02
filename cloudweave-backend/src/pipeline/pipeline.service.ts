import { Injectable, NotFoundException, ForbiddenException, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { InjectQueue } from '@nestjs/bull';
import { Queue, Job } from 'bull';
import { EventEmitter } from 'events';
import { Project } from '../projects/entities/project.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { Outline } from '../outlines/entities/outline.entity';
import { Character } from '../characters/entities/character.entity';
import { AiService } from '../ai/ai.service';
import { PromptsService } from '../ai/prompts/prompts.service';
import { DraftJobData } from './processors/draft.processor';
import { ReviseJobData } from './processors/revise.processor';
import { PolishJobData } from './processors/polish.processor';

export interface PipelineProgressEvent {
  projectId: string;
  stage: string;
  stageName: string;
  event: 'stage-start' | 'stage-progress' | 'stage-complete' | 'completed' | 'failed';
  progress: Record<string, number>;
  totalChapters?: number;
  completedChapters?: number;
  message?: string;
  error?: string;
}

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
  private readonly events = new EventEmitter();

  constructor(
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
    @InjectRepository(Chapter)
    private readonly chapterRepo: Repository<Chapter>,
    @InjectRepository(Outline)
    private readonly outlineRepo: Repository<Outline>,
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
    @InjectQueue('draft')
    private readonly draftQueue: Queue<DraftJobData>,
    @InjectQueue('revise')
    private readonly reviseQueue: Queue<ReviseJobData>,
    @InjectQueue('polish')
    private readonly polishQueue: Queue<PolishJobData>,
    private readonly aiService: AiService,
    private readonly prompts: PromptsService,
  ) {}

  private async validateProject(projectId: string, userId: string): Promise<Project> {
    const project = await this.projectRepo.findOne({ where: { id: projectId } });
    if (!project) throw new NotFoundException('项目不存在');
    if (project.userId !== userId) throw new ForbiddenException('无权访问该项目');
    return project;
  }

  /** 订阅某项目的流水线事件（返回取消订阅函数） */
  subscribe(projectId: string, listener: (event: PipelineProgressEvent) => void): () => void {
    this.events.on(projectId, listener);
    return () => this.events.off(projectId, listener);
  }

  /** 发射流水线进度事件 */
  private emitProgress(event: PipelineProgressEvent) {
    this.events.emit(event.projectId, event);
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

      // 发射阶段开始事件
      this.emitProgress({
        projectId: project.id,
        stage,
        stageName: STAGE_NAMES[stage],
        event: 'stage-start',
        progress: freshProject?.pipelineProgress || {},
        message: `开始${STAGE_NAMES[stage]}`,
      });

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
        const updatedProgress = { ...(freshProject?.pipelineProgress || {}), [stage]: 100 };
        await this.projectRepo.update(project.id, { pipelineProgress: updatedProgress });

        // 发射阶段完成事件
        this.emitProgress({
          projectId: project.id,
          stage,
          stageName: STAGE_NAMES[stage],
          event: 'stage-complete',
          progress: updatedProgress,
          message: `${STAGE_NAMES[stage]}完成`,
        });
      } catch (err: any) {
        this.logger.error(`阶段 ${stage} 执行失败: ${err.message}`);
        await this.projectRepo.update(project.id, { pipelineStatus: 'failed' });

        // 发射失败事件
        this.emitProgress({
          projectId: project.id,
          stage,
          stageName: STAGE_NAMES[stage],
          event: 'failed',
          progress: freshProject?.pipelineProgress || {},
          error: err.message,
        });

        throw err;
      }
    }

    // 全部完成
    await this.projectRepo.update(project.id, {
      pipelineStatus: 'completed',
      status: 'completed',
    });

    this.emitProgress({
      projectId: project.id,
      stage: 'stage-7',
      stageName: STAGE_NAMES['stage-7'],
      event: 'completed',
      progress: { 'stage-1': 100, 'stage-2': 100, 'stage-3': 100, 'stage-4': 100, 'stage-5': 100, 'stage-6': 100, 'stage-7': 100 },
      message: '流水线全部完成',
    });

    this.logger.log(`流水线完成: project=${project.id}`);
  }

  /** 等待队列任务全部完成，同时更新进度 */
  private async waitForQueueCompletion(
    queue: Queue,
    projectId: string,
    stage: PipelineStage,
    totalJobs: number,
  ): Promise<void> {
    const CHECK_INTERVAL = 2000; // 2 秒检查一次
    const TIMEOUT = 30 * 60 * 1000; // 30 分钟超时
    const startTime = Date.now();

    while (true) {
      // 超时检查
      if (Date.now() - startTime > TIMEOUT) {
        throw new Error(`队列任务超时: stage=${stage}, elapsed=${Math.round((Date.now() - startTime) / 1000)}s`);
      }

      // 暂停检查
      const freshProject = await this.projectRepo.findOne({ where: { id: projectId } });
      if (freshProject?.pipelineStatus === 'paused') {
        this.logger.log(`流水线暂停，等待队列任务完成中止: stage=${stage}`);
        return;
      }

      // 统计队列状态
      const [waiting, active, completed, failed] = await Promise.all([
        queue.getWaitingCount(),
        queue.getActiveCount(),
        queue.getCompletedCount(),
        queue.getFailedCount(),
      ]);

      // 更新进度：基于已完成章节数
      const done = completed;
      const percent = totalJobs > 0 ? Math.round((done / totalJobs) * 100) : 0;
      await this.projectRepo.update(projectId, {
        pipelineProgress: { [stage]: percent },
      });

      this.logger.debug(`[Queue] ${stage}: completed=${completed}/${totalJobs}, active=${active}, waiting=${waiting}, failed=${failed}`);

      // 全部完成
      if (completed + failed >= totalJobs) {
        if (failed > 0) {
          this.logger.warn(`[Queue] ${stage}: ${failed} 个任务失败`);
        }
        return;
      }

      await new Promise(resolve => setTimeout(resolve, CHECK_INTERVAL));
    }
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

    await this.projectRepo.update(project.id, {
      description: result.content.slice(0, 2000),
      config: { ...(project.config || {}), concept: result.content } as any,
    });
  }

  /** Stage 2: 人物 */
  private async executeCharacters(project: Project, model: string) {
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

  /** Stage 4: 初稿 — BullMQ 并行 */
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

    // 获取待生成的章节
    const chaptersToGenerate = await this.chapterRepo.find({
      where: { projectId: project.id, status: 'draft' },
      order: { chapterNumber: 'ASC' },
    });

    if (chaptersToGenerate.length === 0) {
      this.logger.log('[Draft] 没有需要生成的章节');
      return;
    }

    // 批量提交 BullMQ 任务
    const jobs = chaptersToGenerate.map((chapter) => {
      const outline = outlines.find((o) => o.sortOrder === chapter.chapterNumber);
      return {
        name: 'generate',
        data: {
          projectId: project.id,
          chapterId: chapter.id,
          chapterNumber: chapter.chapterNumber,
          chapterTitle: chapter.title || `第${chapter.chapterNumber}章`,
          outlineSummary: outline?.summary || '暂无',
          worldSummary: project.description || '暂无',
          previousSummary: '',
          model,
          wordsPerChapter,
        } as DraftJobData,
      };
    });

    await this.draftQueue.addBulk(jobs);
    this.logger.log(`[Draft] 已提交 ${jobs.length} 个任务到队列`);

    // 等待全部完成
    await this.waitForQueueCompletion(this.draftQueue, project.id, 'stage-4', jobs.length);
  }

  /** Stage 5: 修订 — BullMQ 并行 */
  private async executeRevise(project: Project, model: string) {
    const chapters = await this.chapterRepo.find({
      where: { projectId: project.id, status: 'ai_generated' },
      order: { chapterNumber: 'ASC' },
    });

    if (chapters.length === 0) {
      this.logger.log('[Revise] 没有需要修订的章节');
      return;
    }

    const jobs = chapters
      .filter((ch) => ch.content)
      .map((chapter) => ({
        name: 'revise',
        data: {
          projectId: project.id,
          chapterId: chapter.id,
          chapterNumber: chapter.chapterNumber,
          chapterContent: chapter.content!,
          worldSetting: project.description || '暂无',
          model,
        } as ReviseJobData,
      }));

    await this.reviseQueue.addBulk(jobs);
    this.logger.log(`[Revise] 已提交 ${jobs.length} 个任务到队列`);

    await this.waitForQueueCompletion(this.reviseQueue, project.id, 'stage-5', jobs.length);
  }

  /** Stage 6: 润色 — BullMQ 并行 */
  private async executePolish(project: Project, model: string) {
    const chapters = await this.chapterRepo.find({
      where: { projectId: project.id, status: 'revised' },
      order: { chapterNumber: 'ASC' },
    });

    if (chapters.length === 0) {
      this.logger.log('[Polish] 没有需要润色的章节');
      return;
    }

    const jobs = chapters
      .filter((ch) => ch.content)
      .map((chapter) => ({
        name: 'polish',
        data: {
          projectId: project.id,
          chapterId: chapter.id,
          chapterNumber: chapter.chapterNumber,
          chapterContent: chapter.content!,
          model,
        } as PolishJobData,
      }));

    await this.polishQueue.addBulk(jobs);
    this.logger.log(`[Polish] 已提交 ${jobs.length} 个任务到队列`);

    await this.waitForQueueCompletion(this.polishQueue, project.id, 'stage-6', jobs.length);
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
