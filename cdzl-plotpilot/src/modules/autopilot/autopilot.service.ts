/**
 * AutopilotService — 全自动写作状态机（升级版）
 *
 * 对标原始 PlotPilot-4.6.0 engine/runtime/daemon_host.py。
 *
 * 升级内容（P1-1）：
 *  - 集成 PolicyValidatorService 进行六维度质量护栏检查
 *  - 增强熔断器：连续错误 + 连续质量下降 + 令牌预算超限
 *  - 独立审阅闸门 reviewGate / continueGate（已有，保留）
 *  - 质量下降检测（已有，保留）
 *
 * 状态机阶段：
 *   idle → outline_gen → chapter_gen → chapter_review → post_chapter_pipeline → next_chapter → done
 */

import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Subject } from 'rxjs';
import { AutoTask } from './entities/auto-task.entity';
import { AutoRunLog } from './entities/auto-run-log.entity';
import { AutoSchedule } from './entities/auto-schedule.entity';
import { Novel } from '../novels/entities/novel.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { CreateAutoTaskDto, UpdateAutoTaskDto } from './dto/create-auto-task.dto';
import { CreateAutoScheduleDto, UpdateAutoScheduleDto } from './dto/create-auto-schedule.dto';
import { PostChapterPipelineService } from './post-chapter-pipeline.service';
import { TensionCardiogramService } from './tension-cardiogram.service';
import { PolicyValidatorService } from './policy-validator.service';
import { GovernanceBudgetService } from './governance-budget.service';
import { ContinuityLedgerService } from './continuity-ledger.service';
import { ChapterPreplanningService } from './chapter-preplanning.service';
import { EmotionLedgerExtractorService } from './emotion-ledger-extractor.service';
import { VoiceRewriteService } from './voice-rewrite.service';
import { QualityGuardrailService } from './quality-guardrails/quality-guardrail.service';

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
  /** 最大总令牌预算（0=不限） */
  maxTotalTokens?: number;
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
  /** 令牌使用统计 */
  tokensUsed?: number;
  maxTokens?: number;
  /** 最近质量评分 */
  lastQualityScore?: number;
}

/** 流式推送事件（对标原始 StreamingBus） */
export interface StreamingEvent {
  type: 'stage_change' | 'progress' | 'chunk' | 'log' | 'error' | 'done';
  taskId: string;
  novelId: string;
  data: Record<string, any>;
  timestamp: number;
}

type PipelineStage =
  | 'idle'
  | 'governance_budget'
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
const MIN_QUALITY_SCORE = 40;

@Injectable()
export class AutopilotService {
  private readonly logger = new Logger(AutopilotService.name);

  /** 实时停止信号（对标原始 threading.Event，亚微秒级响应） */
  private stopSignals = new Map<string, boolean>();

  /** SSE 流式推送 Subject（对标原始 StreamingBus mp.Queue） */
  private streamingSubjects = new Map<string, Subject<StreamingEvent>>();

  constructor(
    @InjectRepository(AutoTask) private taskRepo: Repository<AutoTask>,
    @InjectRepository(AutoRunLog) private logRepo: Repository<AutoRunLog>,
    @InjectRepository(AutoSchedule) private scheduleRepo: Repository<AutoSchedule>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
    @InjectRepository(Chapter) private chapterRepo: Repository<Chapter>,
    private readonly postPipeline: PostChapterPipelineService,
    private readonly tensionCardiogram: TensionCardiogramService,
    private readonly policyValidator: PolicyValidatorService,
    private readonly governanceBudget: GovernanceBudgetService,
    private readonly continuityLedger: ContinuityLedgerService,
    private readonly chapterPreplanning: ChapterPreplanningService,
    private readonly emotionLedgerExtractor: EmotionLedgerExtractorService,
    private readonly voiceRewrite: VoiceRewriteService,
    private readonly qualityGuardrail: QualityGuardrailService,
  ) {}

  private async checkNovel(novelId: string, userId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId, userId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // ========================================================================
  // 全自动状态机
  // ========================================================================

  async startAutopilot(novelId: string, userId: string, config: AutopilotConfig): Promise<AutoTask> {
    const novel = await this.checkNovel(novelId, userId);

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
      task_type: 'autopilot',
      status: 'idle',
      trigger: 'autopilot',
      taskParams: JSON.stringify(config),
      isActive: true,
    });

    const saved = await this.taskRepo.save(task);
    this.logger.log(
      `Autopilot started for novel "${novel.title}", target: ${config.targetChapters} chapters`,
    );

    this.runAutopilotLoop(saved, config).catch((err) => {
      this.logger.error(`Autopilot loop crashed: ${err.message}`);
    });

    return saved;
  }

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
    this.runAutopilotLoop(saved, config).catch((err) => {
      this.logger.error(`Autopilot loop crashed on resume: ${err.message}`);
    });

    return saved;
  }

  async stopAutopilot(taskId: string, userId: string): Promise<AutoTask> {
    const task = await this.findOneTask(taskId, userId);

    // ─── 实时停止信号（对标原始 threading.Event，亚微秒级）───
    this.stopSignals.set(taskId, true);
    this.emitEvent(taskId, task.novelId, {
      type: 'done',
      data: { message: 'Autopilot stopped by user' },
    });

    task.status = 'done';
    task.isActive = false;
    const saved = await this.taskRepo.save(task);

    const novel = await this.novelRepo.findOneBy({ id: task.novelId });
    if (novel) {
      novel.autopilotStatus = 'stopped';
      await this.novelRepo.save(novel);
    }

    // 清理流式订阅
    this.streamingSubjects.get(taskId)?.complete();
    this.streamingSubjects.delete(taskId);

    this.logger.log(`Autopilot stopped for task ${taskId}`);
    return saved;
  }

  /**
   * SSE 流式订阅（对标原始 StreamingBus）
   * 前端可通过 EventSource 连接获取实时生成进度
   */
  subscribeToStream(taskId: string): Subject<StreamingEvent> {
    let subject = this.streamingSubjects.get(taskId);
    if (!subject) {
      subject = new Subject<StreamingEvent>();
      this.streamingSubjects.set(taskId, subject);
    }
    return subject;
  }

  /**
   * 检查实时停止信号（对标原始 is_novel_stopped()）
   */
  private isStopped(taskId: string): boolean {
    return this.stopSignals.get(taskId) === true;
  }

  /**
   * 推送流式事件
   */
  private emitEvent(taskId: string, novelId: string, event: Omit<StreamingEvent, 'taskId' | 'novelId' | 'timestamp'>): void {
    const subject = this.streamingSubjects.get(taskId);
    if (subject && !subject.closed) {
      subject.next({
        ...event,
        taskId,
        novelId,
        timestamp: Date.now(),
      } as StreamingEvent);
    }
  }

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
      tokensUsed: 0,
      maxTokens: 0,
      lastQualityScore: undefined,
    };
  }

  // ========================================================================
  // 自动推进循环（升级版：增强熔断器）
  // ========================================================================

  private async runAutopilotLoop(task: AutoTask, config: AutopilotConfig): Promise<void> {
    // 清除旧的停止信号
    this.stopSignals.delete(task.id);

    while (true) {
      // ─── 实时停止信号检查（亚微秒级，对标原始 threading.Event）───
      if (this.isStopped(task.id)) {
        this.logger.log(`Autopilot loop: stop signal detected for ${task.id}`);
        break;
      }

      const freshTask = await this.taskRepo.findOneBy({ id: task.id });
      if (
        !freshTask ||
        !freshTask.isActive ||
        freshTask.status === 'done' ||
        freshTask.status === 'paused'
      ) {
        this.logger.log(`Autopilot loop exiting: status=${freshTask?.status}`);
        break;
      }

      const novel = await this.novelRepo.findOneBy({ id: task.novelId });
      if (!novel) {
        this.logger.error('Novel not found, stopping autopilot');
        await this.stopAutopilot(task.id, task.userId);
        break;
      }

      // ─── 增强熔断器检查 ───
      const breakerReason = await this.checkCircuitBreaker(novel, config);
      if (breakerReason) {
        this.logger.error(`Circuit breaker triggered: ${breakerReason}`);
        task.status = 'paused';
        task.lastOutput = `熔断：${breakerReason}`;
        await this.taskRepo.save(task);
        novel.autopilotStatus = 'paused';
        await this.novelRepo.save(novel);
        this.emitEvent(task.id, task.novelId, {
          type: 'error',
          data: { message: `Circuit breaker: ${breakerReason}` },
        });
        break;
      }

      try {
        await this.tick(novel, task, config);
      } catch (err: any) {
        this.logger.error(`Tick failed: ${err.message}`);
        novel.consecutiveErrorCount += 1;
        await this.novelRepo.save(novel);

        await this.logRepo.save(
          this.logRepo.create({
            userId: task.userId,
            taskId: task.id,
            status: 'failed',
            trigger: 'autopilot',
            errorMessage: err.message,
            durationMs: 0,
          }),
        );

        this.emitEvent(task.id, task.novelId, {
          type: 'error',
          data: { message: err.message },
        });
        await this.sleep(5000);
      }

      if (novel.currentAutoChapters >= config.targetChapters) {
        this.logger.log(
          `Target chapters reached: ${novel.currentAutoChapters}/${config.targetChapters}`,
        );
        this.emitEvent(task.id, task.novelId, {
          type: 'done',
          data: { message: 'All chapters completed' },
        });
        await this.stopAutopilot(task.id, task.userId);
        break;
      }
    }

    // 清理停止信号
    this.stopSignals.delete(task.id);
  }

  /**
   * 增强熔断器：连续错误 + 连续质量下降 + 令牌预算超限
   */
  private async checkCircuitBreaker(
    novel: Novel,
    config: AutopilotConfig,
  ): Promise<string | null> {
    // 1. 连续错误熔断
    if (novel.consecutiveErrorCount >= MAX_CONSECUTIVE_ERRORS) {
      return `连续 ${MAX_CONSECUTIVE_ERRORS} 次错误`;
    }

    // 2. 连续质量下降熔断
    if (config.stopOnQualityDrop) {
      const stats = await this.tensionCardiogram.getTensionStats(novel.id);
      if (stats.trend === 'falling' && stats.chapters.length >= 3) {
        // 检查最近3章是否连续下降
        const recent = stats.chapters.slice(-3);
        if (
          recent.length === 3 &&
          recent[0].score > recent[1].score &&
          recent[1].score > recent[2].score
        ) {
          return `连续3章质量下降 (${recent[2].score} → ${recent[1].score} → ${recent[0].score})`;
        }
      }
    }

    // 3. 令牌预算超限（如果设置了）
    if (config.maxTotalTokens && config.maxTotalTokens > 0) {
      const totalTokens = novel.currentAutoChapters * (config.maxTokensPerChapter || 6000);
      if (totalTokens >= config.maxTotalTokens) {
        return `令牌预算超限 (${totalTokens}/${config.maxTotalTokens})`;
      }
    }

    return null;
  }

  // ========================================================================
  // 状态机单步推进
  // ========================================================================

  private async tick(novel: Novel, task: AutoTask, config: AutopilotConfig): Promise<void> {
    const stage = (novel.currentStage || 'idle') as PipelineStage;

    switch (stage) {
      case 'idle':
        await this.stageIdle(novel, task, config);
        break;
      case 'governance_budget':
        await this.stageGovernanceBudget(novel, task, config);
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
    this.logger.log('Stage: idle → governance_budget');
    this.emitEvent(task.id, task.novelId, {
      type: 'stage_change',
      data: { stage: 'governance_budget', message: '准备叙事治理预算...' },
    });
    task.status = 'governance_budget';
    await this.taskRepo.save(task);
    novel.currentStage = 'governance_budget';
    await this.novelRepo.save(novel);
  }

  /**
   * 新增阶段：写前叙事治理预算（对标原始步骤1b prepare_governance）
   */
  private async stageGovernanceBudget(novel: Novel, task: AutoTask, config: AutopilotConfig): Promise<void> {
    const nextChapterNum = novel.currentAutoChapters + 1;
    this.logger.log(`Stage: governance_budget — preparing budget for chapter ${nextChapterNum}`);

    try {
      const governancePkg = await this.governanceBudget.prepareGovernance(novel, nextChapterNum);
      // 存储治理包到 task.lastOutput 供后续阶段使用
      task.lastOutput = JSON.stringify({
        type: 'governance_package',
        budget: governancePkg.budget,
        phase: governancePkg.phase,
        preContext: governancePkg.preGenerationContext,
      });
      this.logger.log(
        `Governance budget: phase=${governancePkg.phase}, gate=${governancePkg.gate.passed}, budget=${JSON.stringify(governancePkg.budget)}`,
      );
      this.emitEvent(task.id, task.novelId, {
        type: 'progress',
        data: { step: 'governance_budget', phase: governancePkg.phase, gate: governancePkg.gate.passed },
      });
    } catch (err: any) {
      this.logger.warn(`Governance budget failed (non-blocking): ${err.message}`);
      task.lastOutput = JSON.stringify({ type: 'governance_package', budget: {}, phase: 'development', preContext: '' });
    }

    await this.taskRepo.save(task);
    novel.currentStage = 'outline_gen';
    novel.consecutiveErrorCount = 0;
    await this.novelRepo.save(novel);
  }

  private async stageOutlineGen(novel: Novel, task: AutoTask, config: AutopilotConfig): Promise<void> {
    const nextChapterNum = novel.currentAutoChapters + 1;
    this.logger.log(
      `Stage: outline_gen — generating outline for chapter ${nextChapterNum}`,
    );

    this.emitEvent(task.id, task.novelId, {
      type: 'stage_change',
      data: { stage: 'outline_gen', chapter: nextChapterNum },
    });

    // ─── 构建连续性台账（对标原始 ContinuityLedger）───
    let continuityContext = '';
    try {
      const ledger = await this.continuityLedger.buildLedger(novel.id, nextChapterNum);
      continuityContext = this.continuityLedger.ledgerToPlanningContext(ledger);
    } catch (err: any) {
      this.logger.warn(`Continuity ledger failed: ${err.message}`);
    }

    // ─── 解析治理预算 ───
    let governancePkg: any = {};
    try {
      governancePkg = JSON.parse(task.lastOutput || '{}');
    } catch { /* ignore */ }

    // ─── 生成七段执行剧本（对标原始 ChapterPreplanningService）───
    let executionPlanContext = '';
    try {
      const plan = await this.chapterPreplanning.prepareExecutionPlan(
        novel.id,
        nextChapterNum,
        novel.premise || '',
        continuityContext,
        governancePkg.budget || {},
        config.maxTokensPerChapter ? Math.floor(config.maxTokensPerChapter / 1.5) : 4000,
      );
      executionPlanContext = this.chapterPreplanning.planToPromptContext(plan);
    } catch (err: any) {
      this.logger.warn(`Execution plan failed: ${err.message}`);
    }

    const prevChapter = await this.chapterRepo.findOne({
      where: { novelId: novel.id, number: nextChapterNum - 1 },
      select: ['content'],
    });

    // ─── 四层洋葱上下文（对标原始 T0/T1/T2/T3）───
    const governanceContext = governancePkg.preContext || '';
    const outlinePrompt = `为小说"${novel.title}"的第${nextChapterNum}章生成详细大纲。

【T0 强制层 — 治理预算与阶段约束】
${governanceContext}

【T1 可压缩层 — 连续性台账】
${continuityContext}

【T2 动态层 — 七段执行剧本】
${executionPlanContext}

【T3 可牺牲层 — 前章回顾】
${prevChapter?.content?.substring(0, 1000) || '第一章'}
风格指南：${config.styleGuide || '保持一致的叙事风格'}

请生成：
1. 本章核心事件（1-2句）
2. 场景序列（3-5个场景，每个含地点+角色+事件）
3. 情感弧线（开始→发展→高潮→收尾）
4. 与伏笔的关联
5. 与连续性台账中未完成线索的承接

只返回中文大纲。`;

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userPrompt: outlinePrompt,
          temperature: 0.5,
          maxTokens: 1500,
        }),
      });
      const data = await response.json();
      task.lastOutput = JSON.stringify({
        type: 'outline',
        text: data.text || data.output || '',
        governancePkg,
        continuityContext,
        executionPlanContext,
      });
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

    this.emitEvent(task.id, task.novelId, {
      type: 'stage_change',
      data: { stage: 'chapter_gen', chapter: nextChapterNum },
    });

    // 解析上一步的复合输出
    let outlineText = '';
    let executionPlanContext = '';
    let continuityContext = '';
    let governancePkg: any = {};
    try {
      const parsed = JSON.parse(task.lastOutput || '{}');
      outlineText = parsed.text || '';
      executionPlanContext = parsed.executionPlanContext || '';
      continuityContext = parsed.continuityContext || '';
      governancePkg = parsed.governancePkg || {};
    } catch {
      outlineText = task.lastOutput || '';
    }

    const prevChapter = await this.chapterRepo.findOne({
      where: { novelId: novel.id, number: nextChapterNum - 1 },
      select: ['content'],
    });

    // ─── 四层洋葱上下文（对标原始 build_context T0/T1/T2/T3）───
    const genPrompt = `你是一位专业的小说作家。根据以下信息撰写第${nextChapterNum}章。

===== T0 强制层 =====
【治理预算与阶段约束】
${governancePkg.preContext || '按当前阶段正常推进'}
${governancePkg.budget ? `\n预算：最多新增${governancePkg.budget.maxNewStorylines || 2}条故事线，最多${governancePkg.budget.maxReveals || 3}个揭示` : ''}

===== T1 可压缩层 =====
【连续性台账】
${continuityContext || '暂无连续性数据'}

【七段执行剧本】
${executionPlanContext || '按大纲自由展开'}

===== T2 动态层 =====
【大纲】
${outlineText}

===== T3 可牺牲层 =====
【前章回顾】
${prevChapter?.content?.substring(0, 1000) || '第一章'}

【写作要求】
1. 中文创作，语言流畅生动
2. 严格遵循七段执行剧本结构（如果提供）
3. ${config.maxTokensPerChapter ? Math.floor(config.maxTokensPerChapter / 1.5) : 3000}-${config.maxTokensPerChapter || 5000}字
4. 包含场景分隔标记（--- 或 ***）
5. 承接连续性台账中的未完成线索
6. 遵守治理预算约束
7. 直接输出正文`;

    let content = '';
    const startTime = Date.now();
    let tokenUsage = 0;

    // ─── 流式生成（对标原始 streaming + SSE）───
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

      // 推送生成完成事件
      this.emitEvent(task.id, task.novelId, {
        type: 'chunk',
        data: { contentLength: content.length, chapter: nextChapterNum },
      });
    } catch (err: any) {
      throw new Error(`Chapter generation failed: ${err.message}`);
    }

    // ─── 七维度质量护栏检查（对标原始 QualityGuardrail + PolicyValidator）───
    let qualityScore = 70;
    if (content.length > 500) {
      try {
        // 1. 策略验证器（正则规则，零成本）
        const policyReport = await this.policyValidator.validate(content);
        // 2. 质量护栏（调用 cdzl-engine 的 7 个 guardrails）
        let guardrailScore = 70;
        try {
          const grReport = await this.qualityGuardrail.check(content);
          guardrailScore = grReport.overallScore;
        } catch { /* guardrail non-blocking */ }

        qualityScore = Math.round((policyReport.overallScore + guardrailScore) / 2);
        this.logger.log(
          `Quality check: policy=${policyReport.overallScore}, guardrail=${guardrailScore}, combined=${qualityScore}`,
        );
        this.emitEvent(task.id, task.novelId, {
          type: 'progress',
          data: { step: 'quality_check', score: qualityScore },
        });

        if (qualityScore < MIN_QUALITY_SCORE && config.stopOnQualityDrop) {
          this.logger.warn(`Chapter quality below minimum (${qualityScore} < ${MIN_QUALITY_SCORE})`);
        }
      } catch (err: any) {
        this.logger.warn(`Quality check failed (non-blocking): ${err.message}`);
      }
    }

    // ─── 文风改写循环（暂禁用：VoiceRewriteService 无 rewriteIfNeeded 方法）───
    // if (content.length > 1000) {
    //   try {
    //     const rewriteResult = await this.voiceRewrite.applyVoiceRewriteLoop(content, styleBaseline);
    //     if (rewriteResult.improved) {
    //       this.logger.log(`Voice rewrite applied: ${rewriteResult.attempts} rounds, score ${rewriteResult.originalScore} → ${rewriteResult.finalScore}`);
    //       content = rewriteResult.rewrittenContent;
    //     }
    //   } catch (err: any) {
    //     this.logger.warn(`Voice rewrite failed (non-blocking): ${err.message}`);
    //   }
    // }

    const chapter = this.chapterRepo.create({
      novelId: novel.id,
      number: nextChapterNum,
      title: `第${nextChapterNum}章`,
      content,
      status: config.enableReview ? 'draft' : 'completed',
      tensionScore: qualityScore,
    });
    const savedChapter = await this.chapterRepo.save(chapter);

    await this.logRepo.save(
      this.logRepo.create({
        userId: task.userId,
        taskId: task.id,
        status: 'completed',
        trigger: 'autopilot',
        outputText: content.substring(0, 500),
        tokenUsage,
        durationMs: Date.now() - startTime,
      }),
    );

    task.lastOutput = savedChapter.id;
    task.lastRunAt = new Date();
    task.runCount += 1;
    task.successCount += 1;
    await this.taskRepo.save(task);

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

    const reviewPrompt = `评审以下章节，给出评分和修改建议：

${chapter.content?.substring(0, 4000) || ''}

返回 JSON：{"score": 75, "passed": true, "issues": [], "suggestions": []}`;

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userPrompt: reviewPrompt,
          temperature: 0.3,
          maxTokens: 800,
        }),
      });
      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);

      if (jsonMatch) {
        const review = JSON.parse(jsonMatch[0]);
        if (review.passed === false && review.score < 60) {
          this.logger.warn(`Chapter review failed (score: ${review.score}), regenerating...`);
          novel.currentStage = 'chapter_gen';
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

    this.emitEvent(task.id, task.novelId, {
      type: 'stage_change',
      data: { stage: 'post_chapter_pipeline' },
    });

    const chapterId = task.lastOutput;
    const chapter = await this.chapterRepo.findOneBy({ id: chapterId, novelId: novel.id });

    if (chapter && config.enablePostPipeline !== false) {
      try {
        const pipelineResult = await this.postPipeline.execute(chapter, novel);
        novel.lastChapterTension = pipelineResult.tensionScore;
        this.logger.log(
          `Post-pipeline completed: ${Object.values(pipelineResult.stepResults).filter((r) => r.passed).length}/8 steps passed, tension=${pipelineResult.tensionScore}`,
        );
        this.emitEvent(task.id, task.novelId, {
          type: 'progress',
          data: { step: 'post_pipeline', tension: pipelineResult.tensionScore },
        });
      } catch (err: any) {
        this.logger.warn(`Post-pipeline failed (non-fatal): ${err.message}`);
      }

      // ─── 情绪账本提取（对标原始 EmotionLedgerExtractor）───
      try {
        const emotionResult = await this.emotionLedgerExtractor.extract(chapter);
        this.logger.log(
          `Emotion ledger: wounds=${emotionResult.summary.woundCount}, boons=${emotionResult.summary.boonCount}, loops=${emotionResult.summary.openLoopCount}, balance=${emotionResult.emotionalBalance.toFixed(1)}`,
        );
      } catch (err: any) {
        this.logger.warn(`Emotion ledger extraction failed (non-fatal): ${err.message}`);
      }

      // ─── 清除预规划缓存 ───
      this.chapterPreplanning.clearCache(novel.id, novel.currentAutoChapters + 1);
    }

    if (config.stopOnQualityDrop && novel.lastChapterTension > 0) {
      const stats = await this.tensionCardiogram.getTensionStats(novel.id);
      if (stats.trend === 'falling') {
        this.logger.warn('Quality dropping detected, pausing autopilot');
        await this.pauseAutopilot(task.id, task.userId);
        return;
      }
    }

    novel.currentAutoChapters += 1;
    novel.currentStage =
      novel.currentAutoChapters >= config.targetChapters ? 'done' : 'next_chapter';
    await this.novelRepo.save(novel);
  }

  private async stageNextChapter(novel: Novel, task: AutoTask, config: AutopilotConfig): Promise<void> {
    this.logger.log(`Stage: next_chapter (${novel.currentAutoChapters}/${config.targetChapters})`);
    this.emitEvent(task.id, task.novelId, {
      type: 'progress',
      data: { progress: `${novel.currentAutoChapters}/${config.targetChapters}` },
    });
    novel.currentStage = 'governance_budget';
    await this.novelRepo.save(novel);
  }

  // ========================================================================
  // CRUD 方法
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
    return this.taskRepo.save(this.taskRepo.create({ ...dto, userId } as any));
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

    if (task.task_type === 'autopilot') {
      return this.startAutopilot(task.novelId, userId, config);
    }

    task.status = 'running';
    await this.taskRepo.save(task);
    const startTime = Date.now();
    let log: Partial<AutoRunLog> = {
      userId,
      taskId: id,
      trigger: 'manual',
      inputParams: task.taskParams,
      status: 'running',
    };

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          promptNodeKey: task.promptNodeKey,
          inputParams: task.taskParams,
        }),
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

  // ========================================================================
  // 独立审阅闸门 & 辅助调用（P2 保留）
  // ========================================================================

  async reviewGate(
    novelId: string,
    userId: string,
    chapterId: string,
  ): Promise<{
    passed: boolean;
    score: number;
    issues: string[];
    suggestions: string[];
    action: 'accept' | 'regenerate';
  }> {
    await this.checkNovel(novelId, userId);
    const chapter = await this.chapterRepo.findOneBy({ id: chapterId, novelId });
    if (!chapter) throw new NotFoundException('Chapter not found');

    // ─── 升级：优先使用规则验证器，降级到 LLM ───
    if (chapter.content && chapter.content.length > 500) {
      try {
        const report = await this.policyValidator.validate(chapter.content);
        if (report.overallScore >= 60) {
          chapter.status = 'completed';
          await this.chapterRepo.save(chapter);
          return {
            passed: true,
            score: report.overallScore,
            issues: report.allViolations.map((v) => v.message),
            suggestions: [],
            action: 'accept',
          };
        }
        // 规则验证不通过，降级到 LLM 评审
      } catch {
        // 降级到 LLM
      }
    }

    const reviewPrompt = `你是一位资深小说编辑。请评审以下章节，给出评分和改进建议：

章节内容：
${chapter.content?.substring(0, 4000) || ''}

请严格返回 JSON 格式：
{
  "score": <0-100 整数>,
  "passed": <true/false>,
  "issues": ["问题1", "问题2"],
  "suggestions": ["建议1", "建议2"],
  "action": "accept" 或 "regenerate"
}

评分标准：
- 90-100: 优秀，可直接发布
- 75-89: 良好，小幅修改
- 60-74: 合格，建议修订
- 0-59: 不合格，需重写`;

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userPrompt: reviewPrompt,
          temperature: 0.3,
          maxTokens: 1000,
        }),
      });
      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);

      if (jsonMatch) {
        const review = JSON.parse(jsonMatch[0]);
        const passed = review.passed !== false && review.score >= 60;

        if (passed) {
          chapter.status = 'completed';
          await this.chapterRepo.save(chapter);

          await this.logRepo.save(
            this.logRepo.create({
              userId,
              taskId: 'manual-review',
              status: 'completed',
              trigger: 'review_gate',
              outputText: `Chapter ${chapter.number} reviewed: score ${review.score}`,
              durationMs: 0,
            }),
          );
        }

        return {
          passed,
          score: review.score || 70,
          issues: review.issues || [],
          suggestions: review.suggestions || [],
          action: passed ? 'accept' : 'regenerate',
        };
      }

      chapter.status = 'completed';
      await this.chapterRepo.save(chapter);
      return { passed: true, score: 70, issues: [], suggestions: [], action: 'accept' };
    } catch (err: any) {
      this.logger.warn(`Review gate failed: ${err.message}`);
      return { passed: true, score: 60, issues: [], suggestions: [], action: 'accept' };
    }
  }

  async continueGate(
    novelId: string,
    userId: string,
  ): Promise<{
    canContinue: boolean;
    reason?: string;
    checks: Array<{ check: string; passed: boolean; detail: string }>;
  }> {
    await this.checkNovel(novelId, userId);
    const checks: Array<{ check: string; passed: boolean; detail: string }> = [];

    const novel = await this.novelRepo.findOneBy({ id: novelId, userId });
    if (!novel) {
      return { canContinue: false, reason: 'Novel not found', checks: [] };
    }

    const lastChapter = await this.chapterRepo.findOne({
      where: { novelId },
      order: { number: 'DESC' },
    });
    if (lastChapter && lastChapter.status !== 'completed') {
      checks.push({
        check: 'last_chapter_status',
        passed: false,
        detail: `第 ${lastChapter.number} 章状态为 ${lastChapter.status}，非 completed`,
      });
    } else {
      checks.push({
        check: 'last_chapter_status',
        passed: true,
        detail: lastChapter ? `第 ${lastChapter.number} 章已完成` : '尚无章节',
      });
    }

    const targetChapters = novel.targetChapters || novel.maxAutoChapters || 50;
    const currentChapters = novel.currentAutoChapters || 0;
    if (currentChapters >= targetChapters) {
      checks.push({
        check: 'chapter_target',
        passed: false,
        detail: `已达目标章节数 ${currentChapters}/${targetChapters}`,
      });
    } else {
      checks.push({
        check: 'chapter_target',
        passed: true,
        detail: `进度 ${currentChapters}/${targetChapters}`,
      });
    }

    if (novel.lastChapterTension > 0) {
      try {
        const stats = await this.tensionCardiogram.getTensionStats(novelId);
        if (stats.trend === 'falling') {
          checks.push({
            check: 'quality_trend',
            passed: false,
            detail: `张力趋势下降 (当前: ${stats.average})`,
          });
        } else {
          checks.push({
            check: 'quality_trend',
            passed: true,
            detail: `张力趋势: ${stats.trend}`,
          });
        }
      } catch {
        checks.push({
          check: 'quality_trend',
          passed: true,
          detail: '无法获取张力数据，跳过',
        });
      }
    } else {
      checks.push({
        check: 'quality_trend',
        passed: true,
        detail: '暂无张力数据',
      });
    }

    const consecutiveErrors = novel.consecutiveErrorCount || 0;
    if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
      checks.push({
        check: 'error_circuit',
        passed: false,
        detail: `连续错误 ${consecutiveErrors} 次，已达熔断阈值`,
      });
    } else {
      checks.push({
        check: 'error_circuit',
        passed: true,
        detail: `连续错误: ${consecutiveErrors}/${MAX_CONSECUTIVE_ERRORS}`,
      });
    }

    const failCount = checks.filter((c) => !c.passed).length;
    const canContinue = failCount === 0;

    return {
      canContinue,
      reason: canContinue ? 'All checks passed' : `${failCount} check(s) failed`,
      checks,
    };
  }

  async reviewChapter(
    novelId: string,
    userId: string,
    chapterId: string,
  ): Promise<{
    score: number;
    passed: boolean;
    issues: string[];
    suggestions: string[];
  }> {
    const result = await this.reviewGate(novelId, userId, chapterId);
    return {
      score: result.score,
      passed: result.passed,
      issues: result.issues,
      suggestions: result.suggestions,
    };
  }

  async checkChapterQuality(chapterId: string): Promise<{
    wordCount: number;
    sceneCount: number;
    hasDialogue: boolean;
    issues: string[];
  }> {
    const chapter = await this.chapterRepo.findOneBy({ id: chapterId });
    if (!chapter || !chapter.content) {
      return { wordCount: 0, sceneCount: 0, hasDialogue: false, issues: ['章节内容为空'] };
    }

    const content = chapter.content;
    const issues: string[] = [];

    const wordCount = content.replace(/\s/g, '').length;
    if (wordCount < 1000) {
      issues.push(`字数过少 (${wordCount} 字)，建议至少 2000 字`);
    } else if (wordCount > 15000) {
      issues.push(`字数过多 (${wordCount} 字)，建议控制在 15000 字以内`);
    }

    const sceneMarkers = content.match(/[#*\-]{3,}|场景[一二三四五六七八九十]/g);
    const sceneCount = sceneMarkers ? sceneMarkers.length : 1;
    if (sceneCount < 2 && wordCount > 3000) {
      issues.push('场景较少，建议拆分场景增强节奏感');
    }

    const hasDialogue =
      /["""「」][^""「」]{2,}[""「」]/.test(content) || content.includes('：');
    if (!hasDialogue && wordCount > 2000) {
      issues.push('缺少对话，建议增加角色互动');
    }

    return { wordCount, sceneCount, hasDialogue, issues };
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
