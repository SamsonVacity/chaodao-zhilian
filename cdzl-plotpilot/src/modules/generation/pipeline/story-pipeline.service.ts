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
  ) {}

  private steps: PipelineStep[] = [
    {
      name: 'contextAssembly',
      order: 1,
      execute: (ctx) => this.stepContextAssembly(ctx),
    },
    {
      name: 'characterStateLoad',
      order: 2,
      execute: (ctx) => this.stepCharacterStateLoad(ctx),
    },
    {
      name: 'foreshadowLoad',
      order: 3,
      execute: (ctx) => this.stepForeshadowLoad(ctx),
    },
    {
      name: 'outlineExpansion',
      order: 4,
      execute: (ctx) => this.stepOutlineExpansion(ctx),
    },
    {
      name: 'scenePlanning',
      order: 5,
      execute: (ctx) => this.stepScenePlanning(ctx),
    },
    {
      name: 'contentGeneration',
      order: 6,
      execute: (ctx) => this.stepContentGeneration(ctx),
    },
    {
      name: 'styleCheck',
      order: 7,
      execute: (ctx) => this.stepStyleCheck(ctx),
    },
    {
      name: 'consistencyCheck',
      order: 8,
      execute: (ctx) => this.stepConsistencyCheck(ctx),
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

  async execute(novelId: string, chapterNumber: number, userId: string): Promise<GenerationResult> {
    const startTime = Date.now();
    let context = await this.initContext(novelId, chapterNumber, userId);
    let totalTokens = 0;

    for (const step of this.steps) {
      this.logger.log(`Pipeline step ${step.order}/10: ${step.name}`);
      try {
        context = await step.execute(context);
        if (context.metadata?.tokenUsage) {
          totalTokens += context.metadata.tokenUsage;
        }
        if (context.error) {
          this.logger.error(`Pipeline halted at step ${step.name}: ${context.error}`);
          break;
        }
      } catch (err: any) {
        context.error = `Step ${step.name} failed: ${err.message}`;
        this.logger.error(context.error);
        if (step.rollback) {
          await step.rollback(context);
        }
        break;
      }
    }

    const completedSteps = this.steps.findIndex(s => context.stepResults.get(s.name) === undefined);
    const stepsCompleted = completedSteps === -1 ? 10 : completedSteps;

    return {
      novelId,
      chapterNumber,
      chapterTitle: context.chapterTitle || `第${chapterNumber}章`,
      content: context.generatedContent,
      metadata: {
        stepsCompleted,
        tokenUsage: totalTokens,
        durationMs: Date.now() - startTime,
        tensionScore: context.metadata?.tensionScore || 50,
        foreshadowsTouched: context.metadata?.foreshadowsTouched || [],
        charactersAppeared: context.metadata?.charactersAppeared || [],
        consistencyScore: context.metadata?.consistencyScore || 50,
        styleScore: context.metadata?.styleScore || 50,
      },
    };
  }

  private async initContext(novelId: string, chapterNumber: number, userId: string): Promise<PipelineContext> {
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

  // ==================== 步骤 1：上下文装配 ====================
  private async stepContextAssembly(ctx: PipelineContext): Promise<PipelineContext> {
    const novel = await this.novelRepo.findOneBy({ id: ctx.novelId });
    if (!novel) { ctx.error = 'Novel not found'; return ctx; }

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
    ctx.metadata = { ...ctx.metadata, novelTitle: novel.title, novelPremise: novel.premise };
    ctx.stepResults.set('contextAssembly', { done: true });
    return ctx;
  }

  // ==================== 步骤 2：角色状态加载 ====================
  private async stepContextCharacterStateLoad(ctx: PipelineContext): Promise<PipelineContext> {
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

  // 步骤 2 别名（保持与 step 数组一致）
  private async stepCharacterStateLoad(ctx: PipelineContext): Promise<PipelineContext> {
    return this.stepContextCharacterStateLoad(ctx);
  }

  // ==================== 步骤 3：伏笔加载 ====================
  private async stepForeshadowLoad(ctx: PipelineContext): Promise<PipelineContext> {
    const activeForeshadows = await this.foreshadowRepo.find({
      where: { novelId: ctx.novelId, status: 'planted' },
      select: ['id', 'title', 'description', 'severity'],
    });

    ctx.activeForeshadows = activeForeshadows.map(f =>
      `[${f.severity}] ${f.title}: ${f.description}`,
    );

    ctx.metadata = { ...ctx.metadata, activeForeshadowCount: activeForeshadows.length };
    ctx.stepResults.set('foreshadowLoad', { count: activeForeshadows.length });
    return ctx;
  }

  // ==================== 步骤 4：大纲展开 ====================
  private async stepOutlineExpansion(ctx: PipelineContext): Promise<PipelineContext> {
    const storylines = await this.storylineRepo.find({
      where: { novelId: ctx.novelId },
      select: ['title', 'description'],
    });

    const outlinePrompt = `你是一位小说大纲规划师。请为第${ctx.chapterNumber}章展开详细大纲。

小说前提：${ctx.accumulatedOutline || '未设定'}
前章摘要：${ctx.previousChapterSummary || '第一章'}
故事线：${storylines.map(s => s.title).join('、') || '主线'}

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

  // ==================== 步骤 5：场景规划 ====================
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

  // ==================== 步骤 6：内容生成（核心 LLM 调用）====================
  private async stepContentGeneration(ctx: PipelineContext): Promise<PipelineContext> {
    const characterContext = Array.from(ctx.characterStates.entries())
      .map(([name, state]) => `${name}：${state}`)
      .join('\n');

    const worldSettings = await this.worldSettingRepo.find({
      where: { novelId: ctx.novelId },
      take: 5,
      select: ['name', 'description'],
    });

    const worldContext = worldSettings.map(w => `${w.name}：${w.description}`).join('\n');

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
      };
    } catch (err: any) {
      ctx.error = `Content generation failed: ${err.message}`;
    }

    ctx.stepResults.set('contentGeneration', { length: ctx.generatedContent.length });
    return ctx;
  }

  // ==================== 步骤 7：风格检查 ====================
  private async stepStyleCheck(ctx: PipelineContext): Promise<PipelineContext> {
    if (!ctx.generatedContent) return ctx;

    const stylePrompt = `检查以下小说章节的风格质量：

${ctx.generatedContent.substring(0, 3000)}

评估：
1. 语言流畅度（0-100）
2. 描写生动性（0-100）
3. 对话自然度（0-100）
4. 节奏把控（0-100）

只返回 JSON：{"fluency": 80, "vividness": 75, "dialogue": 70, "pacing": 65, "score": 72}`;

    try {
      const response = await this.callLLM({
        userPrompt: stylePrompt,
        temperature: 0.2,
        maxTokens: 300,
      });
      const text = response.text;
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        ctx.metadata = { ...ctx.metadata, styleScore: parsed.score || 70 };
      }
    } catch {
      ctx.metadata = { ...ctx.metadata, styleScore: 70 };
    }

    ctx.stepResults.set('styleCheck', { score: ctx.metadata.styleScore });
    return ctx;
  }

  // ==================== 步骤 8：一致性检查 ====================
  private async stepConsistencyCheck(ctx: PipelineContext): Promise<PipelineContext> {
    if (!ctx.generatedContent) return ctx;

    const characters = Array.from(ctx.characterStates.entries())
      .map(([name, state]) => `${name}: ${state}`)
      .join('\n');

    const consistencyPrompt = `检查以下章节是否与前文设定一致：

【角色设定】
${characters}

【章节内容】
${ctx.generatedContent.substring(0, 4000)}

检查：角色行为是否一致、世界观是否矛盾、时间线是否合理。

只返回 JSON：{"consistent": true, "issues": [], "score": 85}`;

    try {
      const response = await this.callLLM({
        userPrompt: consistencyPrompt,
        temperature: 0.2,
        maxTokens: 500,
      });
      const text = response.text;
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        ctx.metadata = { ...ctx.metadata, consistencyScore: parsed.score || 80 };
        if (!parsed.consistent && parsed.issues?.length > 0) {
          this.logger.warn(`Consistency issues: ${JSON.stringify(parsed.issues)}`);
        }
      }
    } catch {
      ctx.metadata = { ...ctx.metadata, consistencyScore: 80 };
    }

    ctx.stepResults.set('consistencyCheck', { score: ctx.metadata.consistencyScore });
    return ctx;
  }

  // ==================== 步骤 9：后处理 ====================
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

  // ==================== 步骤 10：最终装配 ====================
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

    ctx.stepResults.set('finalAssembly', { title: ctx.chapterTitle });
    return ctx;
  }

  // ==================== LLM 调用工具方法 ====================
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
