/**
 * GovernanceBudgetService — 写前叙事治理预算
 *
 * 对标原始 PlotPilot-4.6.0:
 *   - engine/pipeline/base.py 步骤1b (prepare_governance)
 *   - engine/runtime/quality_guardrails/quality_guardrail.py 中的 budget 概念
 *
 * 核心职责：
 *  1. 根据故事阶段分配本章叙事预算
 *  2. 写前连续性门控（检查是否可以安全生成下一章）
 *  3. 产出写前约束注入到上下文
 *
 * 预算维度：
 *  - maxNewStorylines    本章最多新增故事线数
 *  - maxReveals          本章最多揭示数
 *  - maxDebtClosures     本章最多债务回收数
 *  - minForeshadowAdvance 最少推进的伏笔数
 *  - styleDriftTolerance  风格漂移容忍度
 *  - continuityGate      连续性门控（pass/fail）
 */

import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Chapter } from '../chapters/entities/chapter.entity';
import { Novel } from '../novels/entities/novel.entity';
import { Foreshadow } from '../planning/entities/foreshadow.entity';
import { Storyline } from '../planning/entities/storyline.entity';

export interface GovernanceBudget {
  /** 本章最多新增故事线数 */
  maxNewStorylines: number;
  /** 本章最多揭示数（信息揭示+伏笔揭示） */
  maxReveals: number;
  /** 本章最多债务回收数 */
  maxDebtClosures: number;
  /** 最少推进的伏笔数 */
  minForeshadowAdvance: number;
  /** 风格漂移容忍度（0-100，越低越严格） */
  styleDriftTolerance: number;
  /** 最大允许的字数偏差百分比 */
  maxWordCountDeviation: number;
}

export interface ContinuityGate {
  passed: boolean;
  reason: string;
  /** 检查项 */
  checks: Array<{
    name: string;
    passed: boolean;
    detail: string;
  }>;
}

export interface GovernancePackage {
  /** 本章预算 */
  budget: GovernanceBudget;
  /** 连续性门控 */
  gate: ContinuityGate;
  /** 故事阶段 */
  phase: 'opening' | 'development' | 'convergence' | 'finale';
  /** 章节进度 */
  progress: { current: number; target: number; ratio: number };
  /** 写前上下文文本（用于注入 prompt） */
  preGenerationContext: string;
}

@Injectable()
export class GovernanceBudgetService {
  private readonly logger = new Logger(GovernanceBudgetService.name);

  constructor(
    @InjectRepository(Chapter)
    private readonly chapterRepo: Repository<Chapter>,
    @InjectRepository(Foreshadow)
    private readonly foreshadowRepo: Repository<Foreshadow>,
    @InjectRepository(Storyline)
    private readonly storylineRepo: Repository<Storyline>,
  ) {}

  /**
   * 为即将生成的章节准备治理预算 + 连续性门控
   */
  async prepareGovernance(
    novel: Novel,
    chapterNumber: number,
  ): Promise<GovernancePackage> {
    // 1. 检测故事阶段
    const phase = this.detectPhase(chapterNumber, novel.maxAutoChapters || 50);

    // 2. 计算进度
    const progress = {
      current: chapterNumber - 1,
      target: novel.maxAutoChapters || 50,
      ratio: (chapterNumber - 1) / (novel.maxAutoChapters || 50),
    };

    // 3. 分配预算
    const budget = this.allocateBudget(phase);

    // 4. 执行连续性门控
    const gate = await this.evaluateContinuityGate(novel.id, chapterNumber, budget);

    // 5. 生成写前上下文
    const preGenerationContext = this.buildPreGenerationContext(
      phase,
      budget,
      gate,
      progress,
    );

    return { budget, gate, phase, progress, preGenerationContext };
  }

  /**
   * 根据故事阶段分配预算
   *
   * 对标原始 _PHASE_BUDGET:
   *   OPENING:     new=3, reveals=1, debt=0
   *   DEVELOPMENT: new=2, reveals=3, debt=2
   *   CONVERGENCE: new=1, reveals=5, debt=4
   *   FINALE:      new=0, reveals=2, debt=6
   */
  allocateBudget(phase: string): GovernanceBudget {
    switch (phase) {
      case 'opening':
        return {
          maxNewStorylines: 3,
          maxReveals: 1,
          maxDebtClosures: 0,
          minForeshadowAdvance: 0,
          styleDriftTolerance: 25,
          maxWordCountDeviation: 20,
        };
      case 'development':
        return {
          maxNewStorylines: 2,
          maxReveals: 3,
          maxDebtClosures: 2,
          minForeshadowAdvance: 1,
          styleDriftTolerance: 20,
          maxWordCountDeviation: 15,
        };
      case 'convergence':
        return {
          maxNewStorylines: 1,
          maxReveals: 5,
          maxDebtClosures: 4,
          minForeshadowAdvance: 2,
          styleDriftTolerance: 15,
          maxWordCountDeviation: 10,
        };
      case 'finale':
        return {
          maxNewStorylines: 0,
          maxReveals: 2,
          maxDebtClosures: 6,
          minForeshadowAdvance: 3,
          styleDriftTolerance: 10,
          maxWordCountDeviation: 10,
        };
      default:
        return {
          maxNewStorylines: 2,
          maxReveals: 3,
          maxDebtClosures: 2,
          minForeshadowAdvance: 1,
          styleDriftTolerance: 20,
          maxWordCountDeviation: 15,
        };
    }
  }

  /**
   * 连续性门控：检查是否可以安全生成下一章
   */
  async evaluateContinuityGate(
    novelId: string,
    chapterNumber: number,
    budget: GovernanceBudget,
  ): Promise<ContinuityGate> {
    const checks: ContinuityGate['checks'] = [];

    // 检查1：前章状态
    const prevChapter = await this.chapterRepo.findOne({
      where: { novelId, number: chapterNumber - 1 },
      select: ['id', 'status', 'content'],
    });

    if (prevChapter) {
      const isComplete = prevChapter.status === 'completed' || prevChapter.status === 'draft';
      checks.push({
        name: 'prevChapterReady',
        passed: isComplete,
        detail: isComplete
          ? `第${chapterNumber - 1}章状态正常`
          : `第${chapterNumber - 1}章状态异常: ${prevChapter.status}`,
      });
    } else if (chapterNumber > 1) {
      checks.push({
        name: 'prevChapterReady',
        passed: false,
        detail: `第${chapterNumber - 1}章不存在`,
      });
    } else {
      checks.push({
        name: 'prevChapterReady',
        passed: true,
        detail: '第一章，无前章检查',
      });
    }

    // 检查2：活跃伏笔过多？
    const activeForeshadows = await this.foreshadowRepo.find({
      where: { novelId, status: 'planted' },
    });

    const tooManyForeshadows = activeForeshadows.length > 30;
    checks.push({
      name: 'foreshadowOverload',
      passed: !tooManyForeshadows,
      detail: tooManyForeshadows
        ? `活跃伏笔过多 (${activeForeshadows.length}个)，建议先闭合部分再继续`
        : `活跃伏笔: ${activeForeshadows.length}个，正常`,
    });

    // 检查3：故事线进度
    const storylines = await this.storylineRepo.find({
      where: { novelId },
      select: ['id', 'title', 'progress'],
    });

    const stalledStorylines = storylines.filter(
      (s) => (s.progress || 0) < 100 && (s.progress || 0) < chapterNumber * 3,
    );

    checks.push({
      name: 'storylineProgress',
      passed: true,
      detail: `${storylines.length}条故事线，${stalledStorylines.length}条未完成`,
    });

    // 汇总
    const failedChecks = checks.filter((c) => !c.passed);
    const passed = failedChecks.length === 0;

    return {
      passed,
      reason: passed
        ? '所有连续性检查通过'
        : `${failedChecks.length}项检查未通过: ${failedChecks.map((c) => c.name).join(', ')}`,
      checks,
    };
  }

  /**
   * 根据章节位置自动检测故事阶段
   *
   * 对标原始 detect_phase():
   *   - 前20%: OPENING
   *   - 20%-60%: DEVELOPMENT
   *   - 60%-85%: CONVERGENCE
   *   - 85%-100%: FINALE
   */
  detectPhase(
    chapterNumber: number,
    totalChapters: number,
  ): 'opening' | 'development' | 'convergence' | 'finale' {
    if (totalChapters <= 0) return 'opening';

    const ratio = chapterNumber / totalChapters;

    if (ratio < 0.2) return 'opening';
    if (ratio < 0.6) return 'development';
    if (ratio < 0.85) return 'convergence';
    return 'finale';
  }

  /**
   * 生成写前上下文文本（注入到 LLM prompt）
   */
  buildPreGenerationContext(
    phase: string,
    budget: GovernanceBudget,
    gate: ContinuityGate,
    progress: { current: number; target: number; ratio: number },
  ): string {
    const phaseLabels: Record<string, string> = {
      opening: '开局阶段：建立世界观、引入核心角色、铺设初始钩子。避免过多支线。',
      development: '发展阶段：展开支线、深化角色弧光、积累伏笔。可引入新角色。',
      convergence: '收束阶段：多条线索汇聚，伏笔逐步回收。减少新支线引入。',
      finale: '终局阶段：高潮对决、核心冲突解决、余韵收尾。禁止引入新支线。',
    };

    const lines: string[] = [];

    lines.push('【叙事治理预算 — 写前约束】');
    lines.push(`故事阶段：${phase} — ${phaseLabels[phase] || '未知阶段'}`);
    lines.push(`进度：${progress.current}/${progress.target} (${(progress.ratio * 100).toFixed(0)}%)`);

    lines.push('\n预算约束：');
    lines.push(`  - 最多新增故事线：${budget.maxNewStorylines}`);
    lines.push(`  - 最多揭示/回收：${budget.maxReveals}`);
    lines.push(`  - 最多债务闭合：${budget.maxDebtClosures}`);
    lines.push(`  - 最少推进伏笔：${budget.minForeshadowAdvance}`);
    lines.push(`  - 风格漂移容忍度：${budget.styleDriftTolerance}`);

    if (!gate.passed) {
      lines.push(`\n⚠️ 连续性门控未通过: ${gate.reason}`);
    }

    return lines.join('\n');
  }
}
