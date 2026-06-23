/**
 * PostChapterPipelineService — 章后统一管线（多步结构化版）
 *
 * 对标原始 PlotPilot-4.6.0 的 ChapterAftermathPipeline + engine/pipeline/base.py 第8步。
 *
 * 原版流程：
 *   bridge extraction → narrative sync（一次LLM调用产出摘要/事件/三元组/伏笔/因果边/角色突变/债务）
 *   → character kernel reconciliation → voice drift scoring
 *   → 然后调度辅助阶段：KG推断、护栏快照、治理提交、演化快照、世界线检查点、道具生命周期同步、合流点检查
 *
 * 本实现将一次 LLM 调用拆分为独立步骤，每步可独立失败和重试。
 */

import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Chapter } from '../chapters/entities/chapter.entity';
import { Novel } from '../novels/entities/novel.entity';
import { ChapterSummary } from '../knowledge/entities/chapter-summary.entity';
import { Triple } from '../knowledge/entities/triple.entity';
import { Foreshadow } from '../planning/entities/foreshadow.entity';
import { Storyline } from '../planning/entities/storyline.entity';
import { Character } from '../bible/entities/character.entity';

// ==================== 接口定义 ====================

export interface PipelineEvent {
  subject: string;
  predicate: string;
  object: string;
}

export interface PipelineForeshadowItem {
  title: string;
  description: string;
  severity: string;
  status: 'planted' | 'revealed';
  relatedForeshadowId?: string;
}

export interface PipelineStorylineUpdate {
  storylineName: string;
  progress: number;
  note: string;
}

export interface PipelineCharacterUpdate {
  characterName: string;
  stateChange: string;
}

export interface PipelineCausalEdge {
  sourceEvent: string;
  targetEvent: string;
  relation: string;
}

export interface PipelineResult {
  summary: string;
  events: PipelineEvent[];
  foreshadows: PipelineForeshadowItem[];
  storylineUpdates: PipelineStorylineUpdate[];
  tensionScore: number;
  characterUpdates: PipelineCharacterUpdate[];
  causalEdges: PipelineCausalEdge[];
  // 各步骤执行状态
  stepResults: Record<string, { passed: boolean; message?: string }>;
}

// ==================== Step 接口 ====================

interface PipelineStep {
  name: string;
  execute(ctx: PipelineContext): Promise<PipelineContext>;
}

interface PipelineContext {
  chapter: Chapter;
  novel: Novel;
  analysis: PipelineResult;
  stepResults: Record<string, { passed: boolean; message?: string }>;
}

// ==================== LLM System Prompts ====================

const NARRATIVE_SYNC_PROMPT = `你是一位专业的小说分析师。给定一个章节，请完成以下分析并返回 JSON。

只返回有效的 JSON，不要 markdown，不要解释。JSON 必须符合以下 TypeScript 模式：

{
  "summary": "章节的简洁摘要（中文 2-4 句）",
  "events": [
    { "subject": "主体", "predicate": "动作", "object": "客体" }
  ],
  "foreshadows": [
    {
      "title": "伏笔名称",
      "description": "伏笔描述",
      "severity": "minor|moderate|major|critical",
      "status": "planted|revealed",
      "relatedForeshadowId": null
    }
  ],
  "storylineUpdates": [
    {
      "storylineName": "故事线名称",
      "progress": 10,
      "note": "本故事线在本章的进展说明"
    }
  ],
  "tensionScore": 65,
  "characterUpdates": [
    {
      "characterName": "角色名",
      "stateChange": "角色在本章的状态变化描述"
    }
  ],
  "causalEdges": [
    {
      "sourceEvent": "前因事件描述",
      "targetEvent": "后果事件描述",
      "relation": "因果关系的类型（触发/加强/反转/消解）"
    }
  ]
}`;

const LLM_ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/llm/generate';

@Injectable()
export class PostChapterPipelineService {
  private readonly logger = new Logger(PostChapterPipelineService.name);

  constructor(
    @InjectRepository(ChapterSummary)
    private readonly chapterSummaryRepo: Repository<ChapterSummary>,
    @InjectRepository(Triple)
    private readonly tripleRepo: Repository<Triple>,
    @InjectRepository(Foreshadow)
    private readonly foreshadowRepo: Repository<Foreshadow>,
    @InjectRepository(Storyline)
    private readonly storylineRepo: Repository<Storyline>,
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
  ) {}

  // ========================================================================
  // 主入口：执行多步章后管线
  // ========================================================================

  /**
   * 执行章后统一管线。
   *
   * 步骤顺序（对标原始 ChapterAftermathPipeline）：
   *  1. narrativeSync    — 一次 LLM 调用产出摘要/事件/三元组/伏笔/因果边/角色突变/张力
   *  2. saveSummary      — 保存章节摘要到 ChapterSummary 表
   *  3. saveTriples      — 保存知识三元组到 Triple 表
   *  4. processForeshadows— 处理伏笔（新埋设 + 自动闭合）
   *  5. updateStorylines — 更新故事线进度
   *  6. updateCharacters — 更新角色状态（角色突变）
   *  7. saveCausalEdges  — 保存因果边到 Triple 表（带 causal 标签）
   *  8. bridgeContext    — 桥接上下文：为下一章准备前章摘要
   */
  async execute(chapter: Chapter, novel: Novel): Promise<PipelineResult> {
    this.logger.log(
      `Post-chapter pipeline starting for chapter ${chapter.number}: "${chapter.title}"`,
    );

    // 构建初始上下文
    let ctx: PipelineContext = {
      chapter,
      novel,
      analysis: this.getDefaultResult(chapter),
      stepResults: {},
    };

    const steps: PipelineStep[] = [
      { name: 'narrativeSync', execute: (c) => this.stepNarrativeSync(c) },
      { name: 'saveSummary', execute: (c) => this.stepSaveSummary(c) },
      { name: 'saveTriples', execute: (c) => this.stepSaveTriples(c) },
      { name: 'processForeshadows', execute: (c) => this.stepProcessForeshadows(c) },
      { name: 'updateStorylines', execute: (c) => this.stepUpdateStorylines(c) },
      { name: 'updateCharacters', execute: (c) => this.stepUpdateCharacters(c) },
      { name: 'saveCausalEdges', execute: (c) => this.stepSaveCausalEdges(c) },
      { name: 'bridgeContext', execute: (c) => this.stepBridgeContext(c) },
    ];

    for (const step of steps) {
      try {
        this.logger.debug(`  Step: ${step.name}`);
        ctx = await step.execute(ctx);
        // 如果步骤没有显式设置结果，标记为通过
        if (!ctx.stepResults[step.name]) {
          ctx.stepResults[step.name] = { passed: true };
        }
      } catch (err: any) {
        this.logger.warn(`  Step ${step.name} failed (non-fatal): ${err.message}`);
        ctx.stepResults[step.name] = {
          passed: false,
          message: err.message,
        };
      }
    }

    // 更新章节张力评分
    if (ctx.analysis.tensionScore > 0) {
      chapter.tensionScore = ctx.analysis.tensionScore;
    }

    const passedCount = Object.values(ctx.stepResults).filter((r) => r.passed).length;
    this.logger.log(
      `Post-chapter pipeline completed: ${passedCount}/${steps.length} steps passed, tension=${ctx.analysis.tensionScore}`,
    );

    ctx.analysis.stepResults = ctx.stepResults;
    return ctx.analysis;
  }

  // ========================================================================
  // 步骤 1：叙事同步（核心 LLM 分析调用）
  // ========================================================================

  private async stepNarrativeSync(ctx: PipelineContext): Promise<PipelineContext> {
    const { chapter, novel } = ctx;

    const activeForeshadows = await this.foreshadowRepo.find({
      where: { novelId: novel.id, status: 'planted' },
      select: ['id', 'title', 'description', 'plantChapterId', 'plantChapterTitle'],
    });

    const storylines = await this.storylineRepo.find({
      where: { novelId: novel.id },
      select: ['id', 'title'],
    });

    const characters = await this.characterRepo.find({
      where: { novelId: novel.id },
      select: ['id', 'name', 'status', 'personality'],
    });

    const userPrompt = JSON.stringify({
      chapter_title: chapter.title,
      chapter_number: chapter.number,
      chapter_content: (chapter.content || '').substring(0, 8000),
      novel_premise: novel.premise || '',
      active_foreshadows: activeForeshadows.map((f) => ({
        id: f.id,
        title: f.title,
        planted_in: f.plantChapterTitle,
      })),
      storylines: storylines.map((s) => ({ id: s.id, name: s.title })),
      characters: characters.map((c) => ({
        id: c.id,
        name: c.name,
        current_status: c.status,
      })),
    });

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: NARRATIVE_SYNC_PROMPT,
          userPrompt,
          temperature: 0.3,
          maxTokens: 4000,
        }),
      });

      if (!response.ok) {
        throw new Error(`LLM engine responded with ${response.status}`);
      }

      const data = await response.json();
      const text = data.text || data.output || JSON.stringify(data);
      ctx.analysis = this.parseAnalysisResult(text, chapter);
      ctx.stepResults['narrativeSync'] = { passed: true };
    } catch (err: any) {
      this.logger.error(`Narrative sync failed: ${err.message}`);
      ctx.analysis = this.getDefaultResult(chapter);
      ctx.stepResults['narrativeSync'] = {
        passed: false,
        message: err.message,
      };
    }

    return ctx;
  }

  // ========================================================================
  // 步骤 2：保存章节摘要
  // ========================================================================

  private async stepSaveSummary(ctx: PipelineContext): Promise<PipelineContext> {
    const { chapter, novel, analysis } = ctx;

    if (!analysis.summary) {
      ctx.stepResults['saveSummary'] = { passed: false, message: 'No summary to save' };
      return ctx;
    }

    const existing = await this.chapterSummaryRepo.findOneBy({ chapterId: chapter.id });
    if (existing) {
      existing.summary = analysis.summary;
      await this.chapterSummaryRepo.save(existing);
    } else {
      await this.chapterSummaryRepo.save(
        this.chapterSummaryRepo.create({
          novelId: novel.id,
          chapterId: chapter.id,
          chapterTitle: chapter.title,
          chapterNumber: chapter.number,
          summary: analysis.summary,
        }),
      );
    }

    ctx.stepResults['saveSummary'] = { passed: true };
    return ctx;
  }

  // ========================================================================
  // 步骤 3：保存知识三元组
  // ========================================================================

  private async stepSaveTriples(ctx: PipelineContext): Promise<PipelineContext> {
    const { chapter, novel, analysis } = ctx;

    if (!analysis.events || analysis.events.length === 0) {
      ctx.stepResults['saveTriples'] = { passed: true, message: 'No events to save' };
      return ctx;
    }

    let savedCount = 0;
    for (const event of analysis.events) {
      if (!event.subject || !event.predicate || !event.object) continue;
      await this.tripleRepo.save(
        this.tripleRepo.create({
          novelId: novel.id,
          userId: chapter.userId || '',
          subject: event.subject,
          predicate: event.predicate,
          object: event.object,
          source: 'post_chapter_pipeline',
        }),
      );
      savedCount++;
    }

    ctx.stepResults['saveTriples'] = { passed: true, message: `Saved ${savedCount} triples` };
    return ctx;
  }

  // ========================================================================
  // 步骤 4：处理伏笔（新埋设 + 自动闭合）
  // ========================================================================

  private async stepProcessForeshadows(ctx: PipelineContext): Promise<PipelineContext> {
    const { chapter, novel, analysis } = ctx;

    if (!analysis.foreshadows || analysis.foreshadows.length === 0) {
      ctx.stepResults['processForeshadows'] = { passed: true, message: 'No foreshadows to process' };
      return ctx;
    }

    const activeForeshadows = await this.foreshadowRepo.find({
      where: { novelId: novel.id, status: 'planted' },
    });

    let plantedCount = 0;
    let revealedCount = 0;

    for (const item of analysis.foreshadows) {
      if (item.status === 'planted') {
        // 新伏笔
        await this.foreshadowRepo.save(
          this.foreshadowRepo.create({
            novelId: novel.id,
            userId: chapter.userId || '',
            title: item.title,
            description: item.description,
            plantChapterId: chapter.id,
            plantChapterTitle: chapter.title,
            severity: item.severity || 'minor',
            status: 'planted',
          }),
        );
        plantedCount++;
      } else if (item.status === 'revealed') {
        // 尝试匹配已存在的伏笔并闭合
        const match = activeForeshadows.find(
          (f) =>
            f.title.toLowerCase().includes(item.title.toLowerCase()) ||
            item.title.toLowerCase().includes(f.title.toLowerCase()),
        );
        if (match) {
          match.status = 'revealed';
          match.revealChapterId = chapter.id;
          match.revealChapterTitle = chapter.title;
          await this.foreshadowRepo.save(match);
          revealedCount++;
        }
      }
    }

    ctx.stepResults['processForeshadows'] = {
      passed: true,
      message: `Planted ${plantedCount}, revealed ${revealedCount}`,
    };
    return ctx;
  }

  // ========================================================================
  // 步骤 5：更新故事线进度
  // ========================================================================

  private async stepUpdateStorylines(ctx: PipelineContext): Promise<PipelineContext> {
    const { novel, analysis } = ctx;

    if (!analysis.storylineUpdates || analysis.storylineUpdates.length === 0) {
      ctx.stepResults['updateStorylines'] = { passed: true, message: 'No updates' };
      return ctx;
    }

    const storylines = await this.storylineRepo.find({ where: { novelId: novel.id } });
    let updatedCount = 0;

    for (const update of analysis.storylineUpdates) {
      const match = storylines.find((s) =>
        s.title.toLowerCase().includes(update.storylineName?.toLowerCase() || ''),
      );
      if (match) {
        match.progress = Math.min(100, (match.progress || 0) + (update.progress || 0));
        await this.storylineRepo.save(match);
        updatedCount++;
      }
    }

    ctx.stepResults['updateStorylines'] = {
      passed: true,
      message: `Updated ${updatedCount} storylines`,
    };
    return ctx;
  }

  // ========================================================================
  // 步骤 6：更新角色状态（角色突变）
  // ========================================================================

  private async stepUpdateCharacters(ctx: PipelineContext): Promise<PipelineContext> {
    const { novel, analysis } = ctx;

    if (!analysis.characterUpdates || analysis.characterUpdates.length === 0) {
      ctx.stepResults['updateCharacters'] = { passed: true, message: 'No updates' };
      return ctx;
    }

    const characters = await this.characterRepo.find({ where: { novelId: novel.id } });
    let updatedCount = 0;

    for (const update of analysis.characterUpdates) {
      const match = characters.find((c) =>
        c.name.toLowerCase().includes(update.characterName?.toLowerCase() || ''),
      );
      if (match && update.stateChange) {
        match.status = 'active';
        match.arc = (match.arc || '') + `\n[章${update.characterName}] ${update.stateChange}`;
        await this.characterRepo.save(match);
        updatedCount++;
      }
    }

    ctx.stepResults['updateCharacters'] = {
      passed: true,
      message: `Updated ${updatedCount} characters`,
    };
    return ctx;
  }

  // ========================================================================
  // 步骤 7：保存因果边
  // ========================================================================

  private async stepSaveCausalEdges(ctx: PipelineContext): Promise<PipelineContext> {
    const { novel, analysis } = ctx;

    if (!analysis.causalEdges || analysis.causalEdges.length === 0) {
      ctx.stepResults['saveCausalEdges'] = { passed: true, message: 'No causal edges' };
      return ctx;
    }

    let savedCount = 0;
    for (const edge of analysis.causalEdges) {
      if (!edge.sourceEvent || !edge.targetEvent) continue;
      await this.tripleRepo.save(
        this.tripleRepo.create({
          novelId: novel.id,
          userId: '',
          subject: edge.sourceEvent,
          predicate: `[因果:${edge.relation}]`,
          object: edge.targetEvent,
          source: 'post_chapter_pipeline:causal',
        }),
      );
      savedCount++;
    }

    ctx.stepResults['saveCausalEdges'] = {
      passed: true,
      message: `Saved ${savedCount} causal edges`,
    };
    return ctx;
  }

  // ========================================================================
  // 步骤 8：桥接上下文（为下一章准备前章摘要）
  // ========================================================================

  private async stepBridgeContext(ctx: PipelineContext): Promise<PipelineContext> {
    const { chapter, novel, analysis } = ctx;

    // 确保章节摘要是最新的，以便下一章生成时使用
    if (analysis.summary) {
      const existing = await this.chapterSummaryRepo.findOneBy({ chapterId: chapter.id });
      if (!existing) {
        await this.chapterSummaryRepo.save(
          this.chapterSummaryRepo.create({
            novelId: novel.id,
            chapterId: chapter.id,
            chapterTitle: chapter.title,
            chapterNumber: chapter.number,
            summary: analysis.summary,
          }),
        );
      }
    }

    ctx.stepResults['bridgeContext'] = { passed: true };
    return ctx;
  }

  // ========================================================================
  // 辅助方法
  // ========================================================================

  /**
   * 解析 LLM 返回的 JSON 结果
   */
  private parseAnalysisResult(raw: string, chapter: Chapter): PipelineResult {
    try {
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          summary: parsed.summary || '',
          events: Array.isArray(parsed.events) ? parsed.events : [],
          foreshadows: Array.isArray(parsed.foreshadows) ? parsed.foreshadows : [],
          storylineUpdates: Array.isArray(parsed.storylineUpdates)
            ? parsed.storylineUpdates
            : [],
          tensionScore:
            typeof parsed.tensionScore === 'number' ? parsed.tensionScore : 50,
          characterUpdates: Array.isArray(parsed.characterUpdates)
            ? parsed.characterUpdates
            : [],
          causalEdges: Array.isArray(parsed.causalEdges) ? parsed.causalEdges : [],
          stepResults: {},
        };
      }
    } catch (e) {
      this.logger.warn('Failed to parse LLM JSON, using default');
    }
    return this.getDefaultResult(chapter);
  }

  private getDefaultResult(chapter?: Chapter): PipelineResult {
    return {
      summary: chapter ? `第${chapter.number}章：${chapter.title}` : '章节分析不可用',
      events: [],
      foreshadows: [],
      storylineUpdates: [],
      tensionScore: 50,
      characterUpdates: [],
      causalEdges: [],
      stepResults: {},
    };
  }
}
