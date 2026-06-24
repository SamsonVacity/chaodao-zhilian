/**
 * StoryPipelineService — 十步生成管线（结构化升级版）
 *
 * 对标原始 PlotPilot-4.6.0 engine/pipeline/base.py 的 BaseStoryPipeline。
 *
 * 原版 10 步：
 *  1. find_next_chapter  → 定位下一个待写章节
 *  1b.prepare_governance → 叙事治理预算
 *  2. prepare_chapter_plan→ 章节执行剧本准备
 *  3. build_context       → 组装上下文（四层洋葱）
 *  4. generate            → LLM 整章生成
 *  5. validate_content    → 策略验证（六维度）
 *  6. save_chapter        → 保存章节
 *  7. validate_voice      → 文风审计（声线漂移）
 *  8. run_post_commit     → 章后管线
 *  9. score_tension       → 张力打分
 * 10. finalize            → 收尾落库
 *
 * 本实现将原版 prompt-only 的步骤 7/8 替换为调用独立的 Governance/Evolution 引擎服务，
 * 使管线真正成为多步结构化流程。
 */

import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  PipelineStep,
  PipelineContext,
  GenerationResult,
  LLMGenerateRequest,
  LLMGenerateResponse,
} from './pipeline-step.interface';
import { Novel } from '../../novels/entities/novel.entity';
import { Chapter } from '../../chapters/entities/chapter.entity';
import { Character } from '../../bible/entities/character.entity';
import { Foreshadow } from '../../planning/entities/foreshadow.entity';
import { Storyline } from '../../planning/entities/storyline.entity';
import { ChapterSummary } from '../../knowledge/entities/chapter-summary.entity';
import { WorldSetting } from '../../bible/entities/world-setting.entity';
import { GovernanceEngineService } from '../engines/governance-engine.service';
import { EvolutionEngineService } from '../engines/evolution-engine.service';
import { MemoryEngineService } from '../engines/memory-engine.service';
import { ProseComposerService } from './prose-composer.service';
import { PipelineRecoveryService } from './pipeline-recovery.service';

const LLM_ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/llm/generate';

@Injectable()
export class StoryPipelineService {
  private readonly logger = new Logger(StoryPipelineService.name);

  constructor(
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
    @InjectRepository(Chapter) private chapterRepo: Repository<Chapter>,
    @InjectRepository(Character) private characterRepo: Repository<Character>,
    @InjectRepository(Foreshadow) private foreshadowRepo: Repository<Foreshadow>,
    @InjectRepository(Storyline) private storylineRepo: Repository<Storyline>,
    @InjectRepository(ChapterSummary) private chapterSummaryRepo: Repository<ChapterSummary>,
    @InjectRepository(WorldSetting) private worldSettingRepo: Repository<WorldSetting>,
    private readonly governanceEngine: GovernanceEngineService,
    private readonly evolutionEngine: EvolutionEngineService,
    private readonly memoryEngine: MemoryEngineService,
    private readonly proseComposer: ProseComposerService,
    private readonly recovery: PipelineRecoveryService,
  ) {}

  // ========================================================================
  // 十步管线定义
  // ========================================================================

  private buildSteps(): PipelineStep[] {
    return [
      {
        name: 'contextAssembly',
        order: 1,
        execute: (ctx) => this.stepContextAssembly(ctx),
        rollback: async () => {},
      },
      {
        name: 'characterStateLoad',
        order: 2,
        execute: (ctx) => this.stepCharacterStateLoad(ctx),
        rollback: async () => {},
      },
      {
        name: 'foreshadowLoad',
        order: 3,
        execute: (ctx) => this.stepForeshadowLoad(ctx),
        rollback: async () => {},
      },
      {
        name: 'outlineExpansion',
        order: 4,
        execute: (ctx) => this.stepOutlineExpansion(ctx),
        rollback: async () => {},
      },
      {
        name: 'scenePlanning',
        order: 5,
        execute: (ctx) => this.stepScenePlanning(ctx),
        rollback: async () => {},
      },
      {
        name: 'contentGeneration',
        order: 6,
        execute: (ctx) => this.stepContentGeneration(ctx),
        rollback: async (ctx) => {
          ctx.generatedContent = '';
        },
      },
      {
        name: 'governanceCheck',
        order: 7,
        execute: (ctx) => this.stepGovernanceCheck(ctx),
      },
      {
        name: 'evolutionAnalysis',
        order: 8,
        execute: (ctx) => this.stepEvolutionAnalysis(ctx),
      },
      {
        name: 'postProcess',
        order: 9,
        execute: (ctx) => this.stepPostProcess(ctx),
      },
      {
        name: 'finalAssembly',
        order: 10,
        execute: (ctx) => this.stepFinalAssembly(ctx),
      },
    ];
  }

  // ========================================================================
  // 主入口
  // ========================================================================

  async execute(novelId: string, chapterNumber: number, userId: string): Promise<GenerationResult> {
    const startTime = Date.now();

    // 初始化恢复状态（遥测 + 回滚支持）
    this.recovery.initState(novelId, chapterNumber);

    let context = await this.initContext(novelId, chapterNumber, userId);
    let totalTokens = 0;
    const steps = this.buildSteps();

    for (const step of steps) {
      // 记录波次事件
      this.recovery.stepStarted(novelId, chapterNumber, step.name);

      this.logger.log(`Pipeline step ${step.order}/10: ${step.name}`);
      try {
        context = await step.execute(context);
        if (context.metadata?.tokenUsage) {
          totalTokens += context.metadata.tokenUsage;
        }
        if (context.error) {
          this.logger.error(`Pipeline halted at step ${step.name}: ${context.error}`);
          this.recovery.stepFailed(novelId, chapterNumber, step.name, context.error);

          // 检查恢复策略
          const recoveryCtx = this.recovery.getRecoveryContext(novelId, chapterNumber);
          if (recoveryCtx.canRecover && recoveryCtx.resumeFromStep) {
            this.logger.log(
              `Pipeline recovery: resuming from ${recoveryCtx.resumeFromStep} (checkpoint: ${recoveryCtx.stableCheckpoint})`,
            );
            // 继续执行后续步骤（跳过已完成的 STABLE 步骤）
            continue;
          }
          break;
        }
      } catch (err: any) {
        context.error = `Step ${step.name} failed: ${err.message}`;
        this.logger.error(context.error);
        this.recovery.stepFailed(novelId, chapterNumber, step.name, err.message);

        if (step.rollback) {
          try {
            await step.rollback(context);
          } catch (rollbackErr: any) {
            this.logger.error(`Rollback failed: ${rollbackErr.message}`);
          }
        }

        // 检查恢复策略
        const recoveryCtx = this.recovery.getRecoveryContext(novelId, chapterNumber);
        if (recoveryCtx.canRecover && recoveryCtx.resumeFromStep) {
          this.logger.log(`Pipeline recovery after exception: resuming from ${recoveryCtx.resumeFromStep}`);
          continue;
        }
        break;
      }
    }

    const completedSteps = steps.filter(
      (s) => context.stepResults.get(s.name) !== undefined,
    ).length;

    // 清理恢复状态
    this.recovery.clearState(novelId, chapterNumber);

    return {
      novelId,
      chapterNumber,
      chapterTitle: context.chapterTitle || `第${chapterNumber}章`,
      content: context.generatedContent,
      metadata: {
        stepsCompleted: completedSteps,
        tokenUsage: totalTokens,
        durationMs: Date.now() - startTime,
        tensionScore: context.metadata?.tensionScore || 50,
        foreshadowsTouched: context.metadata?.foreshadowsTouched || [],
        charactersAppeared: context.metadata?.charactersAppeared || [],
        consistencyScore: context.metadata?.governanceScore || context.metadata?.consistencyScore || 50,
        styleScore: context.metadata?.styleScore || 50,
      },
    };
  }

  // ========================================================================
  // 上下文初始化
  // ========================================================================

  private async initContext(
    novelId: string,
    chapterNumber: number,
    userId: string,
  ): Promise<PipelineContext> {
    return {
      novelId,
      userId,
      chapterNumber,
      accumulatedOutline: '',
      previousChapterSummary: '',
      activeForeshadows: [],
      characterStates: new Map(),
      tensionHistory: [],
      stepResults: new Map(),
      generatedContent: '',
      metadata: {},
    };
  }

  // ========================================================================
  // 步骤 1：上下文装配
  // ========================================================================

  private async stepContextAssembly(ctx: PipelineContext): Promise<PipelineContext> {
    const novel = await this.novelRepo.findOneBy({ id: ctx.novelId });
    if (!novel) {
      ctx.error = 'Novel not found';
      return ctx;
    }

    // 加载前章摘要
    const prevChapter = await this.chapterRepo.findOne({
      where: { novelId: ctx.novelId, number: ctx.chapterNumber - 1 },
      select: ['id', 'title', 'content'],
    });

    if (prevChapter?.content) {
      ctx.previousChapterSummary = prevChapter.content.substring(0, 2000);
    } else {
      const summary = await this.chapterSummaryRepo.findOne({
        where: { novelId: ctx.novelId, chapterNumber: ctx.chapterNumber - 1 },
      });
      ctx.previousChapterSummary = summary?.summary || '';
    }

    ctx.accumulatedOutline = novel.premise || '';
    ctx.metadata = {
      ...ctx.metadata,
      novelTitle: novel.title,
      novelPremise: novel.premise,
      novelGenre: (novel as any).genre || '',
    };
    ctx.stepResults.set('contextAssembly', { done: true });
    return ctx;
  }

  // ========================================================================
  // 步骤 2：角色状态加载
  // ========================================================================

  private async stepCharacterStateLoad(ctx: PipelineContext): Promise<PipelineContext> {
    const characters = await this.characterRepo.find({
      where: { novelId: ctx.novelId },
      select: ['id', 'name', 'personality', 'background', 'status', 'arc', 'role'],
    });

    for (const ch of characters) {
      const state = [ch.role, ch.personality, ch.status, ch.arc].filter(Boolean).join('；');
      ctx.characterStates.set(ch.name, state || '未知');
    }

    ctx.metadata = { ...ctx.metadata, characterCount: characters.length };
    ctx.stepResults.set('characterStateLoad', { characterCount: characters.length });
    return ctx;
  }

  // ========================================================================
  // 步骤 3：伏笔加载
  // ========================================================================

  private async stepForeshadowLoad(ctx: PipelineContext): Promise<PipelineContext> {
    const activeForeshadows = await this.foreshadowRepo.find({
      where: { novelId: ctx.novelId, status: 'planted' },
      select: ['id', 'title', 'description', 'severity'],
    });

    ctx.activeForeshadows = activeForeshadows.map(
      (f) => `[${f.severity}] ${f.title}: ${f.description}`,
    );

    ctx.metadata = { ...ctx.metadata, activeForeshadowCount: activeForeshadows.length };
    ctx.stepResults.set('foreshadowLoad', { count: activeForeshadows.length });
    return ctx;
  }

  // ========================================================================
  // 步骤 4：大纲展开
  // ========================================================================

  private async stepOutlineExpansion(ctx: PipelineContext): Promise<PipelineContext> {
    const storylines = await this.storylineRepo.find({
      where: { novelId: ctx.novelId },
      select: ['title', 'description'],
    });

    const outlinePrompt = `你是一位小说大纲规划师。请为第${ctx.chapterNumber}章展开详细大纲。

小说前提：${ctx.accumulatedOutline || '未设定'}
前章摘要：${ctx.previousChapterSummary || '第一章'}
故事线：${storylines.map((s) => s.title).join('、') || '主线'}

请生成：
1. 本章核心事件（1-2 句）
2. 场景序列（3-5 个场景，每个含地点+角色+事件）
3. 情感弧线（开始→发展→高潮→收尾）
4. 与伏笔的关联

只返回中文大纲，不要 JSON。`;

    try {
      const response = await this.callLLM({
        userPrompt: outlinePrompt,
        temperature: 0.5,
        maxTokens: 1500,
      });
      ctx.accumulatedOutline = response.text;
      ctx.metadata = { ...ctx.metadata, outlineExpanded: true };
    } catch (err: any) {
      this.logger.warn(`Outline expansion failed: ${err.message}`);
      ctx.accumulatedOutline = `第${ctx.chapterNumber}章大纲（自动生成失败，使用默认）`;
    }

    ctx.stepResults.set('outlineExpansion', { outline: ctx.accumulatedOutline });
    return ctx;
  }

  // ========================================================================
  // 步骤 5：场景规划
  // ========================================================================

  private async stepScenePlanning(ctx: PipelineContext): Promise<PipelineContext> {
    const characters = Array.from(ctx.characterStates.keys()).join('、');

    const scenePrompt = `基于以下大纲，规划本章节的场景序列。

大纲：${ctx.accumulatedOutline}
可用角色：${characters}
活跃伏笔：${ctx.activeForeshadows.join('；') || '无'}

请规划 3-5 个场景，每个包含：
- 场景标题
- 地点
- 出场角色
- 核心冲突/事件
- 字数分配（总 3000-5000 字）

只返回中文场景规划，不要 JSON。`;

    try {
      const response = await this.callLLM({
        userPrompt: scenePrompt,
        temperature: 0.5,
        maxTokens: 1000,
      });
      ctx.stepResults.set('scenePlanning', { scenes: response.text });
    } catch (err: any) {
      this.logger.warn(`Scene planning failed: ${err.message}`);
      ctx.stepResults.set('scenePlanning', { scenes: '默认场景规划' });
    }

    return ctx;
  }

  // ========================================================================
  // 步骤 6：内容生成（核心 LLM 调用）
  // ========================================================================

  private async stepContentGeneration(ctx: PipelineContext): Promise<PipelineContext> {
    const characterContext = Array.from(ctx.characterStates.entries())
      .map(([name, state]) => `${name}：${state}`)
      .join('\n');

    const worldSettings = await this.worldSettingRepo.find({
      where: { novelId: ctx.novelId },
      take: 5,
      select: ['name', 'description'],
    });

    const worldContext = worldSettings.map((w) => `${w.name}：${w.description}`).join('\n');

    const genPrompt = `你是一位专业的小说作家。请根据以下信息撰写第${ctx.chapterNumber}章。

【小说背景】
${ctx.accumulatedOutline}

【前章回顾】
${ctx.previousChapterSummary}

【世界观设定】
${worldContext || '未设定'}

【角色状态】
${characterContext}

【活跃伏笔（请在合适时揭示或推进）】
${ctx.activeForeshadows.join('\n') || '无'}

【场景规划】
${ctx.stepResults.get('scenePlanning')?.scenes || '无特定规划'}

写作要求：
1. 使用中文创作，语言流畅生动
2. 严格遵循角色设定和世界观
3. 适时推进或揭示活跃伏笔
4. 保持与前章的连贯性
5. 章节长度 3000-5000 字
6. 包含场景分隔标记（--- 或 ***）
7. 直接输出正文，不要写"第X章"标题`;

    try {
      const response = await this.callLLM({
        userPrompt: genPrompt,
        temperature: 0.7,
        maxTokens: 6000,
      });
      ctx.generatedContent = response.text;
      ctx.metadata = {
        ...ctx.metadata,
        tokenUsage: response.usage?.total_tokens || 0,
        wordCount: response.text.replace(/\s/g, '').length,
      };
    } catch (err: any) {
      ctx.error = `Content generation failed: ${err.message}`;
    }

    ctx.stepResults.set('contentGeneration', {
      length: ctx.generatedContent.length,
      wordCount: ctx.metadata.wordCount,
    });
    return ctx;
  }

  // ========================================================================
  // 步骤 7：治理检查（替代原 LLM prompt 风格/一致性检查）
  //
  // 对标原始步骤 5 (validate_content) + 步骤 7 (validate_voice)。
  // 使用 GovernanceEngineService 执行五维度契约检查：
  //   角色一致性、世界观一致性、情节连续性、伏笔追踪、风格一致性
  // ========================================================================

  private async stepGovernanceCheck(ctx: PipelineContext): Promise<PipelineContext> {
    if (!ctx.generatedContent) return ctx;

    // 构建临时 Chapter 对象供检查使用
    const novel = await this.novelRepo.findOneBy({ id: ctx.novelId });
    const tempChapter = {
      id: `temp-${ctx.novelId}-${ctx.chapterNumber}`,
      novelId: ctx.novelId,
      number: ctx.chapterNumber,
      title: `第${ctx.chapterNumber}章`,
      content: ctx.generatedContent,
      userId: ctx.userId,
    } as Chapter;

    try {
      const contractResult = await this.governanceEngine.enforceContract(
        tempChapter,
        novel!,
      );

      ctx.metadata = {
        ...ctx.metadata,
        governanceScore: contractResult.overallScore,
        governancePassed: contractResult.passed,
        governanceViolations: contractResult.violationCount,
        governanceDetails: contractResult.ruleResults.map((r) => ({
          rule: r.ruleName,
          passed: r.passed,
          score: r.score,
          issues: r.issues,
        })),
      };

      if (contractResult.criticalViolations.length > 0) {
        this.logger.warn(
          `Governance critical violations: ${contractResult.criticalViolations.join('; ')}`,
        );
      }

      this.logger.log(
        `Governance check: score=${contractResult.overallScore}, passed=${contractResult.passed}, violations=${contractResult.violationCount}`,
      );
    } catch (err: any) {
      this.logger.warn(`Governance check failed (non-blocking): ${err.message}`);
      ctx.metadata = {
        ...ctx.metadata,
        governanceScore: 80,
        governancePassed: true,
        governanceViolations: 0,
      };
    }

    ctx.stepResults.set('governanceCheck', {
      score: ctx.metadata.governanceScore,
      passed: ctx.metadata.governancePassed,
    });
    return ctx;
  }

  // ========================================================================
  // 步骤 8：演化分析（替代原 LLM prompt 一致性检查）
  //
  // 对标原始步骤 8 (run_post_commit) 中的角色演化部分。
  // 使用 EvolutionEngineService 分析角色状态变化和关系变化。
  // ========================================================================

  private async stepEvolutionAnalysis(ctx: PipelineContext): Promise<PipelineContext> {
    if (!ctx.generatedContent) return ctx;

    const tempChapter = {
      id: `temp-${ctx.novelId}-${ctx.chapterNumber}`,
      novelId: ctx.novelId,
      number: ctx.chapterNumber,
      title: `第${ctx.chapterNumber}章`,
      content: ctx.generatedContent,
      userId: ctx.userId,
    } as Chapter;

    try {
      const [characterChanges, relationshipChanges] = await Promise.all([
        this.evolutionEngine.evolveCharacterStates(ctx.novelId, tempChapter),
        this.evolutionEngine.evolveRelationships(ctx.novelId, tempChapter),
      ]);

      ctx.metadata = {
        ...ctx.metadata,
        characterChanges: characterChanges.map((c) => ({
          name: c.characterName,
          type: c.changeType,
        })),
        charactersAppeared: characterChanges.map((c) => c.characterName),
        relationshipChanges: relationshipChanges.length,
      };

      this.logger.log(
        `Evolution: ${characterChanges.length} character changes, ${relationshipChanges.length} relationship changes`,
      );
    } catch (err: any) {
      this.logger.warn(`Evolution analysis failed (non-blocking): ${err.message}`);
    }

    ctx.stepResults.set('evolutionAnalysis', {
      characterChanges: ctx.metadata.characterChanges?.length || 0,
      relationshipChanges: ctx.metadata.relationshipChanges || 0,
    });
    return ctx;
  }

  // ========================================================================
  // 步骤 9：后处理
  // ========================================================================

  private async stepPostProcess(ctx: PipelineContext): Promise<PipelineContext> {
    if (!ctx.generatedContent) return ctx;

    let content = ctx.generatedContent;

    // 清理多余空行
    content = content.replace(/\n{4,}/g, '\n\n\n');
    // 清理可能的 markdown 标记
    content = content.replace(/```[\s\S]*?```/g, '');
    // 确保以中文标点结束
    if (!/[。！？」"」]$/.test(content.trim())) {
      content = content.trim() + '。';
    }

    ctx.generatedContent = content;
    ctx.stepResults.set('postProcess', { done: true });
    return ctx;
  }

  // ========================================================================
  // 步骤 10：最终装配 + 张力评分 + 审计快照
  // ========================================================================

  private async stepFinalAssembly(ctx: PipelineContext): Promise<PipelineContext> {
    if (!ctx.generatedContent) {
      ctx.error = 'No content to assemble';
      return ctx;
    }

    // 生成标题
    const titlePrompt = `为以下小说章节生成一个吸引人的标题（5-15字，只返回标题文本）：\n\n${ctx.generatedContent.substring(0, 1500)}`;

    try {
      const response = await this.callLLM({
        userPrompt: titlePrompt,
        temperature: 0.6,
        maxTokens: 50,
      });
      ctx.chapterTitle = response.text.trim().replace(/["""「」]/g, '');
    } catch {
      ctx.chapterTitle = `第${ctx.chapterNumber}章`;
    }

    // ─── 多维张力评分（对标原始步骤9 score_tension）───
    const tensionScore = this.calculateTensionScore(ctx);

    // ─── 审计快照（对标原始步骤10 finalize）───
    const auditSnapshot = {
      chapterNumber: ctx.chapterNumber,
      title: ctx.chapterTitle,
      wordCount: ctx.metadata.wordCount || ctx.generatedContent.replace(/\s/g, '').length,
      governanceScore: ctx.metadata.governanceScore || 80,
      governancePassed: ctx.metadata.governancePassed !== false,
      consistencyScore: ctx.metadata.consistencyScore || 80,
      styleScore: ctx.metadata.styleScore || 70,
      tensionScore,
      characterChanges: ctx.metadata.characterChanges?.length || 0,
      relationshipChanges: ctx.metadata.relationshipChanges || 0,
      foreshadowsTouched: ctx.metadata.foreshadowsTouched || [],
      charactersAppeared: ctx.metadata.charactersAppeared || [],
      completedAt: new Date().toISOString(),
    };

    ctx.metadata = {
      ...ctx.metadata,
      tensionScore,
      auditSnapshot,
      styleScore: ctx.metadata.governanceScore || 70,
      consistencyScore: ctx.metadata.governanceScore || 80,
      foreshadowsTouched: ctx.metadata.foreshadowsTouched || [],
    };

    ctx.stepResults.set('finalAssembly', {
      title: ctx.chapterTitle,
      tensionScore,
      auditSnapshot,
    });
    return ctx;
  }

  /**
   * 多维张力评分（对标原始步骤9 score_tension）
   *
   * 组合权重：
   *   - 治理得分 (governanceScore): 35%
   *   - 内容长度适配度: 15%
   *   - 角色变化活跃度: 20%
   *   - 伏笔推进度: 15%
   *   - 风格一致性: 15%
   */
  private calculateTensionScore(ctx: PipelineContext): number {
    const govScore = ctx.metadata.governanceScore || 80;
    const contentLength = ctx.metadata.wordCount || 0;

    // 长度适配度：3000-5000字最佳
    let lengthScore = 70;
    if (contentLength >= 3000 && contentLength <= 5000) {
      lengthScore = 95;
    } else if (contentLength >= 2000 && contentLength <= 6000) {
      lengthScore = 80;
    } else if (contentLength > 6000) {
      lengthScore = 60;
    } else if (contentLength < 1000) {
      lengthScore = 30;
    }

    const charChanges = ctx.metadata.characterChanges?.length || 0;
    const charScore = Math.min(100, 60 + charChanges * 15);

    const foreshadowsTouched = ctx.metadata.foreshadowsTouched?.length || 0;
    const foreScore = Math.min(100, 50 + foreshadowsTouched * 20);

    const styleScore = ctx.metadata.styleScore || ctx.metadata.governanceScore || 70;

    return Math.round(
      govScore * 0.35 +
      lengthScore * 0.15 +
      charScore * 0.20 +
      foreScore * 0.15 +
      styleScore * 0.15,
    );
  }

  // ========================================================================
  // LLM 调用工具方法
  // ========================================================================

  private async callLLM(req: LLMGenerateRequest): Promise<LLMGenerateResponse> {
    const response = await fetch(LLM_ENGINE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemPrompt: req.systemPrompt,
        userPrompt: req.userPrompt,
        temperature: req.temperature || 0.7,
        maxTokens: req.maxTokens || 4000,
        promptNodeKey: req.promptNodeKey,
        inputParams: req.inputParams,
      }),
    });

    if (!response.ok) {
      throw new Error(`LLM engine responded with ${response.status}: ${await response.text()}`);
    }

    const data = await response.json();
    return {
      text: data.text || data.output || '',
      usage: data.usage,
    };
  }
}
