/**
 * QualityGuardrailService — 质量守门人总控
 *
 * 对标原始 PlotPilot-4.6.0 engine/runtime/quality_guardrails/quality_guardrail.py (338行)。
 *
 * 七维度检查（含权重）：
 *  1. language_style        (0.23) — 语言风格
 *  2. character_consistency (0.23) — 角色一致性
 *  3. plot_density          (0.18) — 情节密度
 *  4. naming                (0.05) — 命名规范
 *  5. viewpoint             (0.10) — 视角控制
 *  6. rhythm                (0.13) — 叙事节奏
 *  7. macro_pacing          (0.08) — 宏观节奏
 *
 * 三种模式：
 *  - check()   — 检查模式，返回完整报告
 *  - enforce() — 强制模式，不达标抛出异常
 *  - advise()  — 建议模式，仅返回报告不拦截
 *
 * MIN_PASS_SCORE = 0.6
 * 弱信号折价：检测自动保存管线产生的笼统意图
 */

import { Injectable, Logger } from '@nestjs/common';
import { PolicyValidatorService, PolicyReport } from '../policy-validator.service';
import { CharacterConsistencyGuardrailService } from './character-consistency-guardrail.service';
import { NovelistSurfaceAuditService } from './novelist-surface-audit.service';

// ==================== 接口定义 ====================

export interface GuardrailContext {
  characterProfiles?: Array<{
    name: string;
    personality?: string;
    role?: string;
    speechStyle?: string;
    traumas?: string[];
    taboos?: string[];
    coreBeliefs?: string[];
    isThinProfile?: boolean;
  }>;
  era?: string;
  styleBaseline?: string;
  chapterGoal?: string;
  chapterNumber?: number;
  totalChapters?: number;
}

export interface QualityReport {
  passed: boolean;
  overallScore: number;       // 0.0 ~ 1.0
  percentageScore: number;   // 0 ~ 100
  dimensions: DimensionResult[];
  surfacePenalty: number;    // 表面审计总扣分
  allViolations: Violation[];
  thinProfileWarnings: string[];
  summary: string;
  recommendations: string[];
}

export interface DimensionResult {
  name: string;
  weight: number;
  score: number;             // 0.0 ~ 1.0
  violations: Violation[];
}

export interface Violation {
  dimension: string;
  rule: string;
  severity: 'warning' | 'error' | 'critical';
  message: string;
  snippet?: string;
}

export class QualityViolationError extends Error {
  constructor(
    public readonly report: QualityReport,
  ) {
    super(`Quality check failed: score ${(report.overallScore * 100).toFixed(0)}/100`);
    this.name = 'QualityViolationError';
  }
}

@Injectable()
export class QualityGuardrailService {
  private readonly logger = new Logger(QualityGuardrailService.name);
  private readonly MIN_PASS_SCORE = 0.6;

  constructor(
    private readonly policyValidator: PolicyValidatorService,
    private readonly characterGuardrail: CharacterConsistencyGuardrailService,
    private readonly surfaceAudit: NovelistSurfaceAuditService,
  ) {}

  // ========================================================================
  // 主入口
  // ========================================================================

  /**
   * 检查模式：返回完整质量报告
   */
  async check(text: string, context: GuardrailContext = {}): Promise<QualityReport> {
    if (!text || text.trim().length === 0) {
      return this.emptyReport();
    }

    const dimensions: DimensionResult[] = [];

    // 1-6. 基于规则的检查（复用 PolicyValidator）
    const policyReport = await this.policyValidator.validate(text, {
      characterNames: context.characterProfiles?.map((c) => c.name),
      era: context.era,
      styleBaseline: context.styleBaseline,
      chapterGoal: context.chapterGoal,
    });

    for (const dim of policyReport.dimensions) {
      dimensions.push({
        name: dim.name,
        weight: dim.weight,
        score: dim.score / 100,
        violations: dim.violations.map((v) => ({
          dimension: v.dimension,
          rule: v.rule,
          severity: v.severity,
          message: v.message,
          snippet: v.location?.snippet,
        })),
      });
    }

    // 7. 角色一致性独立检查
    if (context.characterProfiles && context.characterProfiles.length > 0) {
      const charReport = this.characterGuardrail.check(text, context.characterProfiles);
      dimensions.push({
        name: 'character_consistency',
        weight: 0.23,
        score: charReport.score / 100,
        violations: charReport.violations.map((v) => ({
          dimension: 'character_consistency',
          rule: v.category,
          severity: v.severity,
          message: v.message,
          snippet: v.snippet,
        })),
      });
    }

    // 8. 表面审计
    const surfaceReport = this.surfaceAudit.audit(text);
    const surfacePenalty = surfaceReport.totalPenalty;

    // 弱信号折价
    const weakSignalDiscount = this.isChapterGoalWeakSignal(context.chapterGoal) ? 0.05 : 0;

    // 计算总分
    const totalWeight = dimensions.reduce((sum, d) => sum + d.weight, 0);
    let weightedScore =
      totalWeight > 0
        ? dimensions.reduce((sum, d) => sum + d.score * d.weight, 0) / totalWeight
        : 1.0;

    // 应用表面扣分和弱信号折价
    weightedScore = Math.max(0, weightedScore - surfacePenalty - weakSignalDiscount);

    const allViolations = dimensions.flatMap((d) => d.violations);
    const thinProfileWarnings = context.characterProfiles
      ? context.characterProfiles
          .filter((c) => c.isThinProfile || (!c.personality && !c.role))
          .map((c) => c.name)
      : [];

    const passed = weightedScore >= this.MIN_PASS_SCORE &&
      !allViolations.some((v) => v.severity === 'critical');

    const recommendations = this.buildRecommendations(dimensions, surfaceReport, weakSignalDiscount);

    return {
      passed,
      overallScore: Math.round(weightedScore * 100) / 100,
      percentageScore: Math.round(weightedScore * 100),
      dimensions,
      surfacePenalty,
      allViolations,
      thinProfileWarnings,
      summary: this.buildSummary(weightedScore, allViolations, surfacePenalty),
      recommendations,
    };
  }

  /**
   * 强制模式：不达标抛出异常
   */
  async enforce(text: string, context: GuardrailContext = {}): Promise<QualityReport> {
    const report = await this.check(text, context);
    if (!report.passed) {
      throw new QualityViolationError(report);
    }
    return report;
  }

  /**
   * 建议模式：仅返回报告不拦截
   */
  async advise(text: string, context: GuardrailContext = {}): Promise<QualityReport> {
    return this.check(text, context);
  }

  // ========================================================================
  // 弱信号检测
  // ========================================================================

  /**
   * 检测章节目标是否是自动保存管线产生的笼统意图
   */
  private isChapterGoalWeakSignal(chapterGoal?: string): boolean {
    if (!chapterGoal) return true;

    const weakPatterns = [
      /继续写作/,
      /推进剧情/,
      /发展故事/,
      /展开情节/,
      /描写/,
      /叙述/,
      /生成.*章/,
      /撰写/,
      /完成本章/,
    ];

    return weakPatterns.some((p) => p.test(chapterGoal));
  }

  // ========================================================================
  // 报告生成
  // ========================================================================

  private buildRecommendations(
    dimensions: DimensionResult[],
    surfaceReport: { totalPenalty: number; bulkyParagraphs: Array<{ lineNumber: number; length: number }> },
    weakSignalDiscount: number,
  ): string[] {
    const recommendations: string[] = [];

    // 低分维度建议
    for (const dim of dimensions) {
      if (dim.score < 0.7) {
        recommendations.push(`[${dim.name}] 得分 ${(dim.score * 100).toFixed(0)}，建议重点改进`);
      }
    }

    // 表面问题建议
    if (surfaceReport.totalPenalty > 0.05) {
      recommendations.push('表面文本质量有提升空间（播音腔/黏连/句式单调），建议润色');
    }

    if (surfaceReport.bulkyParagraphs.filter((p) => p.length > 500).length > 0) {
      recommendations.push('存在超长段落 (>500字)，建议拆分以提高可读性');
    }

    // 弱信号建议
    if (weakSignalDiscount > 0) {
      recommendations.push('章节目标过于笼统（自动保存管线），建议提供更具体的创作意图');
    }

    return recommendations;
  }

  private buildSummary(
    score: number,
    violations: Violation[],
    surfacePenalty: number,
  ): string {
    const pct = Math.round(score * 100);

    if (pct >= 85) {
      return `质量优秀 (${pct}/100)，共 ${violations.length} 条建议`;
    }
    if (pct >= 70) {
      return `质量良好 (${pct}/100)，${violations.length} 条需关注${surfacePenalty > 0.05 ? '，表面文本有改进空间' : ''}`;
    }
    if (pct >= 60) {
      return `质量达标 (${pct}/100)，${violations.length} 条问题需处理`;
    }
    return `质量不达标 (${pct}/100)，${violations.length} 条问题，建议修改后重试`;
  }

  private emptyReport(): QualityReport {
    return {
      passed: true,
      overallScore: 1.0,
      percentageScore: 100,
      dimensions: [],
      surfacePenalty: 0,
      allViolations: [],
      thinProfileWarnings: [],
      summary: '内容为空，无需检查',
      recommendations: [],
    };
  }
}
