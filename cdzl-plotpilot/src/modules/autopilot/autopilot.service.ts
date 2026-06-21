import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AutoTask } from './entities/auto-task.entity';
import { AutoRunLog } from './entities/auto-run-log.entity';
import { AutoSchedule } from './entities/auto-schedule.entity';
import { Novel } from '../novels/entities/novel.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { CreateAutoTaskDto, UpdateAutoTaskDto } from './dto/create-auto-task.dto';
import { CreateAutoScheduleDto, UpdateAutoScheduleDto } from './dto/create-auto-schedule.dto';
import { PostChapterPipelineService } from './post-chapter-pipeline.service';
import { TensionCardiogramService } from './tension-cardiogram.service';

// ==================== 接口定义 ====================

export interface AutopilotConfig {
  targetChapters: number;
  styleGuide?: string;
  outlineId?: string;
  maxTokensPerChapter?: number;
  temperature?: number;
  enableReview?: boolean;
  enablePostPipeline?: boolean;
  stopOnQualityDrop?: boolean;
}

export interface AutopilotStatus {
  taskId: string;
  novelId: string;
  status: string;
  currentStage: string;
  currentChapter: number;
  targetChapters: number;
  chaptersWritten: number;
  consecutiveErrors: number;
  consecutiveQualityDrops: number;
  lastError?: string;
  startedAt?: Date;
  pausedAt?: Date;
}

// 状态机阶段定义
type PipelineStage =
  | 'idle'
  | 'outline_gen'
  | 'chapter_gen'
  | 'chapter_review'
  | 'post_chapter_pipeline'
  | 'next_chapter'
  | 'done'
  | 'paused'
  | 'error';

const LLM_ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/llm/generate';
const MAX_CONSECUTIVE_ERRORS = 3;
const MAX_QUALITY_DROPS = 3;

@Injectable()
export class AutopilotService {
  private readonly logger = new Logger(AutopilotService.name);

  constructor(
    @InjectRepository(AutoTask) private taskRepo: Repository<AutoTask>,
    @InjectRepository(AutoRunLog) private logRepo: Repository<AutoRunLog>,
    @InjectRepository(AutoSchedule) private scheduleRepo: Repository<AutoSchedule>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
    @InjectRepository(Chapter) private chapterRepo: Repository<Chapter>,
    private readonly postPipeline: PostChapterPipelineService,
    private readonly tensionCardiogram: TensionCardiogramService,
  ) {}

  private async checkNovel(novelId: string, userId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId, userId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // ========================================================================
  // 全自动状态机
  // ========================================================================

  /**
   * 启动全自动写作模式
   */
  async startAutopilot(novelId: string, userId: string, config: AutopilotConfig): Promise<AutoTask> {
    const novel = await this.checkNovel(novelId, userId);

    // 更新 Novel 状态
    novel.autopilotStatus = 'running';
    novel.currentStage = 'idle';
    novel.maxAutoChapters = config.targetChapters;
    novel.currentAutoChapters = 0;
    novel.consecutiveErrorCount = 0;
    await this.novelRepo.save(novel);

    const task = this.taskRepo.create({
      userId,
      novelId,
      name: `自动写作 - ${novel.title}`,
      taskType: 'autopilot',
      status: 'idle',
      trigger: 'autopilot',
      taskParams: JSON.stringify(config),
      isActive: true,
    });

    const saved = await this.taskRepo.save(task);
    this.logger.log(`Autopilot started for novel ${novel.title}, target: ${config.targetChapters} chapters`);

    // 异步启动 tick 循环
    this.runAutopilotLoop(saved, config).catch(err => {
      this.logger.error(`Autopilot loop crashed: ${err.message}`);
    });

    return saved;
  }

  /**
   * 暂停自动写作
   */
  async pauseAutopilot(taskId: string, userId: string): Promise<AutoTask> {
    const task = await this.findOneTask(taskId, userId);
    task.status = 'paused';
    const saved = await this.taskRepo.save(task);

    const novel = await this.novelRepo.findOneBy({ id: task.novelId });
    if (novel) {
      novel.autopilotStatus = 'paused';
      await this.novelRepo.save(novel);
    }

    this.logger.log(`Autopilot paused for task ${taskId}`);
    return saved;
  }

  /**
   * 恢复自动写作
   */
  async resumeAutopilot(taskId: string, userId: string): Promise<AutoTask> {
    const task = await this.findOneTask(taskId, userId);
    if (task.status !== 'paused') {
      throw new Error('Task is not paused');
    }

    const config: AutopilotConfig = JSON.parse(task.taskParams || '{}');
    task.status = task.lastOutput ? 'chapter_gen' : 'idle';
    const saved = await this.taskRepo.save(task);

    const novel = await this.novelRepo.findOneBy({ id: task.novelId });
    if (novel) {
      novel.autopilotStatus = 'running';
      await this.novelRepo.save(novel);
    }

    this.logger.log(`Autopilot resumed for task ${taskId}`);
    this.runAutopilotLoop(saved, config).catch(err => {
      this.logger.error(`Autopilot loop crashed on resume: ${err.message}`);
    });

    return saved;
  }

  /**
   * 停止/熔断
   */
  async stopAutopilot(taskId: string, userId: string): Promise<AutoTask> {
    const task = await this.findOneTask(taskId, userId);
    task.status = 'done';
    task.isActive = false;
    const saved = await this.taskRepo.save(task);

    const novel = await this.novelRepo.findOneBy({ id: task.novelId });
    if (novel) {
      novel.autopilotStatus = 'stopped';
      await this.novelRepo.save(novel);
    }

    this.logger.log(`Autopilot stopped for task ${taskId}`);
    return saved;
  }

  /**
   * 获取自动写作状态
   */
  async getAutopilotStatus(taskId: string, userId: string): Promise<AutopilotStatus> {
    const task = await this.findOneTask(taskId, userId);
    const novel = await this.novelRepo.findOneBy({ id: task.novelId });

    return {
      taskId: task.id,
      novelId: task.novelId,
      status: task.status,
      currentStage: novel?.currentStage || 'idle',
      currentChapter: novel?.currentAutoChapters || 0,
      targetChapters: novel?.maxAutoChapters || 0,
      chaptersWritten: novel?.currentAutoChapters || 0,
      consecutiveErrors: novel?.consecutiveErrorCount || 0,
      consecutiveQualityDrops: 0,
      lastError: task.lastOutput || undefined,
      startedAt: task.createdAt,
      pausedAt: task.status === 'paused' ? task.updatedAt : undefined,
    };
  }

  /**
   * 自动推进循环
   */
  private async runAutopilotLoop(task: AutoTask, config: AutopilotConfig): Promise<void> {
    while (true) {
      // 检查是否应该停止
      const freshTask = await this.taskRepo.findOneBy({ id: task.id });
      if (!freshTask || !freshTask.isActive || freshTask.status === 'done' || freshTask.status === 'paused') {
        this.logger.log(`Autopilot loop exiting: status=${freshTask?.status}`);
        break;
      }

      const novel = await this.novelRepo.findOneBy({ id: task.novelId });
      if (!novel) {
        this.logger.error('Novel not found, stopping autopilot');
        await this.stopAutopilot(task.id, task.userId);
        break;
      }

      // 熔断检查
      if (novel.consecutiveErrorCount >= MAX_CONSECUTIVE_ERRORS) {
        this.logger.error(`Circuit breaker: ${MAX_CONSECUTIVE_ERRORS} consecutive errors`);
        task.status = 'paused';
        task.lastOutput = `熔断：连续 ${MAX_CONSECUTIVE_ERRORS} 次错误`;
        await this.taskRepo.save(task);
        novel.autopilotStatus = 'paused';
        await this.novelRepo.save(novel);
        break;
      }

      try {
        await this.tick(novel, task, config);
      } catch (err: any) {
        this.logger.error(`Tick failed: ${err.message}`);
        novel.consecutiveErrorCount += 1;
        await this.novelRepo.save(novel);

        // 记录错误日志
        await this.logRepo.save(this.logRepo.create({
          userId: task.userId,
          taskId: task.id,
          status: 'failed',
          trigger: 'autopilot',
          errorMessage: err.message,
          durationMs: 0,
        }));

        // 短暂等待后重试
        await this.sleep(5000);
      }

      // 到达目标章节数
      if (novel.currentAutoChapters >= config.targetChapters) {
        this.logger.log(`Target chapters reached: ${novel.currentAutoChapters}/${config.targetChapters}`);
        await this.stopAutopilot(task.id, task.userId);
        break;
      }
    }
  }

  /**
   * 状态机单步推进
   */
  private async tick(novel: Novel, task: AutoTask, config: AutopilotConfig): Promise<void> {
    const stage = (novel.currentStage || 'idle') as PipelineStage;

    switch (stage) {
      case 'idle':
        await this.stageIdle(novel, task, config);
        break;
      case 'outline_gen':
        await this.stageOutlineGen(novel, task, config);
        break;
      case 'chapter_gen':
        await this.stageChapterGen(novel, task, config);
        break;
      case 'chapter_review':
        await this.stageChapterReview(novel, task, config);
        break;
      case 'post_chapter_pipeline':
        await this.stagePostPipeline(novel, task, config);
        break;
      case 'next_chapter':
        await this.stageNextChapter(novel, task, config);
        break;
      case 'done':
        this.logger.log('Pipeline complete');
        break;
      case 'paused':
      case 'error':
        break;
    }
  }

  private async stageIdle(novel: Novel, task: AutoTask, config: AutopilotConfig): Promise<void> {
    this.logger.log(`Stage: idle → outline_gen`);
    task.status = 'outline_gen';
    await this.taskRepo.save(task);
    novel.currentStage = 'outline_gen';
    await this.novelRepo.save(novel);
  }

  private async stageOutlineGen(novel: Novel, task: AutoTask, config: AutopilotConfig): Promise<void> {
    this.logger.log(`Stage: outline_gen — generating outline for chapter ${novel.currentAutoChapters + 1}`);

    const nextChapterNum = novel.currentAutoChapters + 1;
    const prevChapter = await this.chapterRepo.findOne({
      where: { novelId: novel.id, number: nextChapterNum - 1 },
      select: ['content'],
    });

    const outlinePrompt = `为小说"${novel.title}"的第${nextChapterNum}章生成详细大纲。

小说前提：${novel.premise || '未设定'}
前章回顾：${prevChapter?.content?.substring(0, 1500) || '第一章'}
风格指南：${config.styleGuide || '保持一致的叙事风格'}

请生成：
1. 本章核心事件
2. 3-5个场景序列
3. 情感弧线
4. 关键对话要点

只返回中文大纲。`;

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userPrompt: outlinePrompt, temperature: 0.5, maxTokens: 1500 }),
      });
      const data = await response.json();
      task.lastOutput = data.text || data.output || '';
    } catch (err: any) {
      throw new Error(`Outline generation failed: ${err.message}`);
    }

    await this.taskRepo.save(task);
    novel.currentStage = 'chapter_gen';
    novel.consecutiveErrorCount = 0;
    await this.novelRepo.save(novel);
  }

  private async stageChapterGen(novel: Novel, task: AutoTask, config: AutopilotConfig): Promise<void> {
    const nextChapterNum = novel.currentAutoChapters + 1;
    this.logger.log(`Stage: chapter_gen — generating chapter ${nextChapterNum}`);

    const outline = task.lastOutput || '';
    const prevChapter = await this.chapterRepo.findOne({
      where: { novelId: novel.id, number: nextChapterNum - 1 },
      select: ['content'],
    });

    const genPrompt = `你是一位专业的小说作家。根据以下大纲撰写第${nextChapterNum}章。

【大纲】
${outline}

【前章回顾】
${prevChapter?.content?.substring(0, 2000) || '第一章'}

【写作要求】
1. 中文创作，语言流畅生动
2. 严格遵循大纲结构
3. 3000-5000字
4. 包含场景分隔标记
5. 直接输出正文`;

    let content = '';
    const startTime = Date.now();
    let tokenUsage = 0;

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userPrompt: genPrompt,
          temperature: config.temperature || 0.7,
          maxTokens: config.maxTokensPerChapter || 6000,
        }),
      });
      const data = await response.json();
      content = data.text || data.output || '';
      tokenUsage = data.usage?.total_tokens || 0;
    } catch (err: any) {
      throw new Error(`Chapter generation failed: ${err.message}`);
    }

    // 保存章节
    const chapter = this.chapterRepo.create({
      novelId: novel.id,
      number: nextChapterNum,
      title: `第${nextChapterNum}章`,
      content,
      status: config.enableReview ? 'draft' : 'completed',
    });
    const savedChapter = await this.chapterRepo.save(chapter);

    // 记录运行日志
    await this.logRepo.save(this.logRepo.create({
      userId: task.userId,
      taskId: task.id,
      status: 'completed',
      trigger: 'autopilot',
      outputText: content.substring(0, 500),
      tokenUsage,
      durationMs: Date.now() - startTime,
    }));

    task.lastOutput = savedChapter.id;
    task.lastRunAt = new Date();
    task.runCount += 1;
    task.successCount += 1;
    await this.taskRepo.save(task);

    // 进入下一阶段
    novel.currentStage = config.enableReview ? 'chapter_review' : 'post_chapter_pipeline';
    novel.consecutiveErrorCount = 0;
    await this.novelRepo.save(novel);
  }

  private async stageChapterReview(novel: Novel, task: AutoTask, config: AutopilotConfig): Promise<void> {
    this.logger.log('Stage: chapter_review');

    const chapterId = task.lastOutput;
    const chapter = await this.chapterRepo.findOneBy({ id: chapterId, novelId: novel.id });
    if (!chapter) {
      novel.currentStage = 'post_chapter_pipeline';
      await this.novelRepo.save(novel);
      return;
    }

    // 调用 LLM 评审
    const reviewPrompt = `评审以下章节，给出评分和修改建议：

${chapter.content?.substring(0, 4000) || ''}

返回 JSON：{"score": 75, "passed": true, "issues": [], "suggestions": []}`;

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userPrompt: reviewPrompt, temperature: 0.3, maxTokens: 800 }),
      });
      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);

      if (jsonMatch) {
        const review = JSON.parse(jsonMatch[0]);
        if (review.passed === false && review.score < 60) {
          // 需要重写
          this.logger.warn(`Chapter review failed (score: ${review.score}), regenerating...`);
          novel.currentStage = 'chapter_gen'; // 回到生成阶段重写
          await this.novelRepo.save(novel);
          return;
        }
      }
    } catch (err: any) {
      this.logger.warn(`Chapter review failed, continuing anyway: ${err.message}`);
    }

    chapter.status = 'completed';
    await this.chapterRepo.save(chapter);
    novel.currentStage = 'post_chapter_pipeline';
    await this.novelRepo.save(novel);
  }

  private async stagePostPipeline(novel: Novel, task: AutoTask, config: AutopilotConfig): Promise<void> {
    this.logger.log('Stage: post_chapter_pipeline');

    const chapterId = task.lastOutput;
    const chapter = await this.chapterRepo.findOneBy({ id: chapterId, novelId: novel.id });

    if (chapter && config.enablePostPipeline !== false) {
      try {
        const pipelineResult = await this.postPipeline.execute(chapter, novel);
        novel.lastChapterTension = pipelineResult.tensionScore;
        this.logger.log(`Post-pipeline completed, tension: ${pipelineResult.tensionScore}`);
      } catch (err: any) {
        this.logger.warn(`Post-pipeline failed (non-fatal): ${err.message}`);
      }
    }

    // 质量下降检测
    if (config.stopOnQualityDrop && novel.lastChapterTension > 0) {
      const stats = await this.tensionCardiogram.getTensionStats(novel.id);
      if (stats.trend === 'falling') {
        this.logger.warn('Quality dropping detected, pausing autopilot');
        await this.pauseAutopilot(task.id, task.userId);
        return;
      }
    }

    novel.currentAutoChapters += 1;
    novel.currentStage = novel.currentAutoChapters >= config.targetChapters ? 'done' : 'next_chapter';
    await this.novelRepo.save(novel);
  }

  private async stageNextChapter(novel: Novel, task: AutoTask, config: AutopilotConfig): Promise<void> {
    this.logger.log(`Stage: next_chapter (${novel.currentAutoChapters}/${config.targetChapters})`);
    novel.currentStage = 'outline_gen';
    await this.novelRepo.save(novel);
  }

  // ========================================================================
  // 原有 CRUD 方法（保留）
  // ========================================================================

  async findAllTasks(novelId: string, userId: string) {
    return this.taskRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } });
  }

  async findOneTask(id: string, userId: string) {
    const e = await this.taskRepo.findOneBy({ id, userId });
    if (!e) throw new NotFoundException('Task not found');
    return e;
  }

  async createTask(userId: string, dto: CreateAutoTaskDto) {
    await this.checkNovel(dto.novelId, userId);
    return this.taskRepo.save(this.taskRepo.create({ ...dto, userId }));
  }

  async updateTask(id: string, userId: string, dto: UpdateAutoTaskDto) {
    const e = await this.findOneTask(id, userId);
    Object.assign(e, dto);
    return this.taskRepo.save(e);
  }

  async removeTask(id: string, userId: string) {
    return this.taskRepo.remove(await this.findOneTask(id, userId));
  }

  async executeTask(id: string, userId: string) {
    const task = await this.findOneTask(id, userId);
    const config: AutopilotConfig = {
      targetChapters: 1,
      enableReview: true,
      enablePostPipeline: true,
    };

    if (task.taskType === 'autopilot') {
      return this.startAutopilot(task.novelId, userId, config);
    }

    // 原有手动执行逻辑
    task.status = 'running';
    await this.taskRepo.save(task);
    const startTime = Date.now();
    let log: Partial<AutoRunLog> = {
      userId, taskId: id, trigger: 'manual',
      inputParams: task.taskParams, status: 'running',
    };

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ promptNodeKey: task.promptNodeKey, inputParams: task.taskParams }),
      });
      const data = await response.json();
      log.outputText = data.text || JSON.stringify(data);
      log.status = 'completed';
      log.tokenUsage = data.usage?.total_tokens || 0;
      log.durationMs = Date.now() - startTime;
      task.status = 'idle';
      task.lastOutput = log.outputText;
      task.lastRunAt = new Date();
      task.runCount += 1;
      task.successCount += 1;
    } catch (err: any) {
      log.status = 'failed';
      log.errorMessage = err.message;
      log.durationMs = Date.now() - startTime;
      task.status = 'idle';
      task.lastRunAt = new Date();
      task.runCount += 1;
      task.failCount += 1;
    }
    await this.taskRepo.save(task);
    return this.logRepo.save(this.logRepo.create(log));
  }

  async findLogsByTask(taskId: string, userId: string) {
    return this.logRepo.find({ where: { taskId, userId }, order: { createdAt: 'DESC' } });
  }

  async findOneLog(id: string, userId: string) {
    const e = await this.logRepo.findOneBy({ id, userId });
    if (!e) throw new NotFoundException('Log not found');
    return e;
  }

  async findAllSchedules(novelId: string, userId: string) {
    return this.scheduleRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } });
  }

  async findOneSchedule(id: string, userId: string) {
    const e = await this.scheduleRepo.findOneBy({ id, userId });
    if (!e) throw new NotFoundException('Schedule not found');
    return e;
  }

  async createSchedule(userId: string, dto: CreateAutoScheduleDto) {
    await this.checkNovel(dto.novelId, userId);
    return this.scheduleRepo.save(this.scheduleRepo.create({ ...dto, userId }));
  }

  async updateSchedule(id: string, userId: string, dto: UpdateAutoScheduleDto) {
    const e = await this.findOneSchedule(id, userId);
    Object.assign(e, dto);
    return this.scheduleRepo.save(e);
  }

  async removeSchedule(id: string, userId: string) {
    return this.scheduleRepo.remove(await this.findOneSchedule(id, userId));
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
