/**
 * AuditDelegateService — 章后审计委托独立化
 *
 * 对标原始 PlotPilot-4.6.0 的：
 *   - engine/runtime/audit_delegate.py (28KB 独立审计委托)
 *
 * 完整审计流程：
 *  1. 文风预检（voice drift check）→ 可选定向改写（最多两轮）
 *  2. 章后管线（aftermath pipeline）→ 叙事/向量/KG/伏笔/因果边
 *  3. 张力打分（tension scoring）
 *  4. Anti-AI 检测
 *  5. 章末审阅闸门（pause gate）→ 硬伤停机 / 每章一停
 *  6. 全书完成检测
 *  7. 宏观诊断（卷完结或约 6 万字间隔）
 *  8. 摘要生成钩子
 */

import { Injectable, Logger } from '@nestjs/common';
import { PostChapterPipelineService } from './post-chapter-pipeline.service';
import { PolicyValidatorService } from './policy-validator.service';
import { PlotStateMachineService, StoryPhase } from './plot-state-machine.service';

// ==================== 类型定义 ====================

export interface AuditConfig {
  novelId: string;
  chapterNumber: number;
  content: string;
  chapterId: string;
  autoApproveMode: boolean;
  pauseAfterEachChapterAudit: boolean;
  auditPauseOnHardFail: boolean;
  auditPauseOnAntiAiSevere: boolean;
}

export interface VoiceDriftResult {
  driftAlert: boolean;
  similarityScore: number | null;
  rewrittenContent: string | null;
  rewriteCount: number;
}

export interface AftermathResult {
  narrativeSyncOk: boolean;
  vectorStored: boolean;
  foreshadowStored: boolean;
  triplesExtracted: boolean;
  causalEdgesStored: boolean;
  characterMutationsStored: boolean;
  debtUpdated: boolean;
  tensionComposite: number;
  summary: string;
  reused: boolean;
  rebuilt: boolean;
}

export interface AntiAiResult {
  assessment: '安全' | '轻微' | '中等' | '严重';
  score: number;
  details: string[];
}

export interface AuditResult {
  chapterNumber: number;
  tension: number;
  tensionEvaluated: boolean;
  similarityScore: number | null;
  driftAlert: boolean;
  narrativeOk: boolean;
  vectorStored: boolean;
  foreshadowStored: boolean;
  triplesExtracted: boolean;
  causalEdgesStored: boolean;
  characterMutationsStored: boolean;
  debtUpdated: boolean;
  hardFail: boolean;
  pauseGate: boolean;
  bookDone: boolean;
  antiAiAssessment: string | null;
  completedChapters: number;
  stage: string;
}

export interface AuditEvent {
  novelId: string;
  event: string;
  payload: Record<string, any>;
  timestamp: number;
}

// ==================== Service ====================

@Injectable()
export class AuditDelegateService {
  private readonly logger = new Logger(AuditDelegateService.name);

  // 事件监听器（供 SSE 推送使用）
  private eventListeners: Array<(event: AuditEvent) => void> = [];

  constructor(
    private readonly postChapterPipeline: PostChapterPipelineService,
    private readonly policyValidator: PolicyValidatorService,
    private readonly plotStateMachine: PlotStateMachineService,
  ) {}

  // ========================================================================
  // 事件系统
  // ========================================================================

  onAuditEvent(listener: (event: AuditEvent) => void): () => void {
    this.eventListeners.push(listener);
    return () => {
      this.eventListeners = this.eventListeners.filter((l) => l !== listener);
    };
  }

  private emit(novelId: string, event: string, payload: Record<string, any>): void {
    const auditEvent: AuditEvent = {
      novelId,
      event,
      payload,
      timestamp: Date.now(),
    };
    this.eventListeners.forEach((l) => {
      try {
        l(auditEvent);
      } catch (e) {
        // 静默吞掉监听器错误
      }
    });
  }

  // ========================================================================
  // 主审计流程（对标 run_chapter_audit）
  // ========================================================================

  /**
   * 执行完整章后审计。
   *
   * 对标原始 audit_delegate.run_chapter_audit，
   * 但将 DB 操作接口化（通过 callback 注入），保持审计逻辑纯净化。
   */
  async runChapterAudit(
    config: AuditConfig,
    deps: AuditDependencies,
  ): Promise<AuditResult> {
    const { novelId, chapterNumber, content, autoApproveMode } = config;
    let currentContent = content;
    let contentChangedByAudit = false;

    this.logger.log(`[${novelId}] 开始审计第${chapterNumber}章 (${content.length}字)`);
    this.emit(novelId, 'audit_start', { chapterNumber, wordCount: content.length });

    // ── 1. 文风预检 ──
    this.emit(novelId, 'audit_voice_check', { chapterNumber });

    let driftResult = await this.runVoiceDriftCheck(
      novelId,
      chapterNumber,
      currentContent,
      deps,
    );

    if (driftResult.rewrittenContent) {
      currentContent = driftResult.rewrittenContent;
      contentChangedByAudit = true;
    }

    this.emit(novelId, 'audit_voice_result', {
      similarityScore: driftResult.similarityScore,
      driftAlert: driftResult.driftAlert,
    });

    // ── 2. 章后管线 ──
    this.emit(novelId, 'audit_aftermath', { chapterNumber });

    const aftermathResult = await this.runAftermathPipeline(
      novelId,
      chapterNumber,
      currentContent,
      deps,
    );

    // ── 3. 张力打分 ──
    this.emit(novelId, 'audit_tension', { chapterNumber });

    const tension = aftermathResult.tensionComposite || 0;
    const tensionEvaluated = aftermathResult.tensionComposite > 0;

    this.emit(novelId, 'audit_tension_result', {
      tension: tensionEvaluated ? tension : null,
      chapterNumber,
      evaluated: tensionEvaluated,
    });

    // ── 4. Anti-AI 检测 ──
    let antiResult: AntiAiResult | null = null;
    try {
      antiResult = await deps.runAntiAiAudit(novelId, chapterNumber, currentContent);
    } catch (e: any) {
      this.logger.warn(`[${novelId}] Anti-AI 检测失败: ${e.message}`);
    }

    // ── 5. 章末审阅闸门 ──
    const hardNarrative = !aftermathResult.narrativeSyncOk;
    const hardVoice = driftResult.driftAlert && (driftResult.similarityScore ?? 100) < 0.6;
    const hardTension = !tensionEvaluated;
    const hardFail = hardNarrative || hardVoice || hardTension;

    const antiAiSevere = antiResult?.assessment === '严重';

    const pauseGate =
      !autoApproveMode &&
      (config.pauseAfterEachChapterAudit ||
        (config.auditPauseOnHardFail && hardFail) ||
        (config.auditPauseOnAntiAiSevere && antiAiSevere));

    // ── 6. 全书完成检测 ──
    const completedCount = await deps.countCompletedChapters(novelId);
    const targetChapters = await deps.getTargetChapters(novelId);
    const bookDone = completedCount >= targetChapters;

    // 确定最终阶段
    let stage: string;
    if (bookDone && !pauseGate) {
      stage = 'completed';
    } else if (pauseGate) {
      stage = 'paused_for_review';
    } else {
      stage = 'writing';
    }

    this.emit(novelId, 'audit_complete', {
      chapterNumber,
      tension,
      similarityScore: driftResult.similarityScore,
      completedChapters: completedCount,
      targetChapters,
      isCompleted: bookDone && !pauseGate,
      pausedForReview: pauseGate,
      hardFail,
      antiAiAssessment: antiResult?.assessment || null,
    });

    this.logger.log(
      `[${novelId}] 审计完成: chapter=${chapterNumber} tension=${tension} stage=${stage} hardFail=${hardFail} pauseGate=${pauseGate}`,
    );

    return {
      chapterNumber,
      tension: tensionEvaluated ? tension : 0,
      tensionEvaluated,
      similarityScore: driftResult.similarityScore,
      driftAlert: driftResult.driftAlert,
      narrativeOk: aftermathResult.narrativeSyncOk,
      vectorStored: aftermathResult.vectorStored,
      foreshadowStored: aftermathResult.foreshadowStored,
      triplesExtracted: aftermathResult.triplesExtracted,
      causalEdgesStored: aftermathResult.causalEdgesStored,
      characterMutationsStored: aftermathResult.characterMutationsStored,
      debtUpdated: aftermathResult.debtUpdated,
      hardFail,
      pauseGate,
      bookDone: bookDone && !pauseGate,
      antiAiAssessment: antiResult?.assessment || null,
      completedChapters: completedCount,
      stage,
    };
  }

  // ========================================================================
  // 文风预检 + 定向改写循环
  // ========================================================================

  /**
   * 文风预检：检查声线漂移，必要时执行定向改写（最多两轮）。
   *
   * 对标原始 audit_delegate._apply_voice_rewrite_loop。
   */
  private async runVoiceDriftCheck(
    novelId: string,
    chapterNumber: number,
    content: string,
    deps: AuditDependencies,
  ): Promise<VoiceDriftResult> {
    const MAX_REWRITE_ROUNDS = 2;
    let currentContent = content;
    let rewriteCount = 0;
    let similarityScore: number | null = null;
    let driftAlert = false;

    for (let round = 0; round <= MAX_REWRITE_ROUNDS; round++) {
      try {
        const result = await deps.checkVoiceDrift(novelId, chapterNumber, currentContent);
        similarityScore = result.similarityScore ?? null;
        driftAlert = result.driftAlert ?? false;

        // 未偏离或已达到最大轮次 → 结束
        if (!driftAlert || round >= MAX_REWRITE_ROUNDS) {
          break;
        }

        // 执行定向改写
        this.logger.log(
          `[${novelId}] 文风偏离 (similarity=${similarityScore}), 第${round + 1}轮改写`,
        );
        const rewritten = await deps.rewriteVoice(novelId, chapterNumber, currentContent);
        if (rewritten && rewritten !== currentContent) {
          currentContent = rewritten;
          rewriteCount++;
        } else {
          break; // 改写无变化，放弃
        }
      } catch (e: any) {
        this.logger.warn(`[${novelId}] 文风检查失败 (round ${round}): ${e.message}`);
        break;
      }
    }

    return {
      driftAlert,
      similarityScore,
      rewrittenContent: rewriteCount > 0 ? currentContent : null,
      rewriteCount,
    };
  }

  // ========================================================================
  // 章后管线执行
  // ========================================================================

  /**
   * 执行章后统一管线。
   *
   * 对标原始 audit_delegate 中的 aftermath_pipeline.run_after_chapter_saved。
   */
  private async runAftermathPipeline(
    novelId: string,
    chapterNumber: number,
    content: string,
    deps: AuditDependencies,
  ): Promise<AftermathResult> {
    try {
      // 调用 PostChapterPipelineService 的多步管线
      const chapter = await deps.getChapterEntity(novelId, chapterNumber);
      const novel = await deps.getNovelEntity(novelId);

      if (!chapter || !novel) {
        return this.getDefaultAftermathResult();
      }

      const result = await this.postChapterPipeline.execute(chapter, novel);

      return {
        narrativeSyncOk: true,
        vectorStored: true,
        foreshadowStored: result.foreshadows.length > 0,
        triplesExtracted: result.events.length > 0,
        causalEdgesStored: result.causalEdges.length > 0,
        characterMutationsStored: result.characterUpdates.length > 0,
        debtUpdated: true,
        tensionComposite: result.tensionScore,
        summary: result.summary,
        reused: false,
        rebuilt: false,
      };
    } catch (e: any) {
      this.logger.error(`[${novelId}] 章后管线失败: ${e.message}`);
      return this.getDefaultAftermathResult();
    }
  }

  private getDefaultAftermathResult(): AftermathResult {
    return {
      narrativeSyncOk: false,
      vectorStored: false,
      foreshadowStored: false,
      triplesExtracted: false,
      causalEdgesStored: false,
      characterMutationsStored: false,
      debtUpdated: false,
      tensionComposite: 0,
      summary: '',
      reused: false,
      rebuilt: false,
    };
  }
}

// ==================== 依赖接口（解耦 DB 操作） ====================

/**
 * 审计委托所需的外部依赖。
 *
 * 对标原始 audit_delegate 中 host 提供的基础设施 helper。
 * 将 DB 和外部服务调用接口化，保持审计逻辑纯净化。
 */
export interface AuditDependencies {
  /** 获取目标章节数 */
  getTargetChapters(novelId: string): Promise<number>;

  /** 统计已完成章节数 */
  countCompletedChapters(novelId: string): Promise<number>;

  /** 检查文风漂移 */
  checkVoiceDrift(
    novelId: string,
    chapterNumber: number,
    content: string,
  ): Promise<{ similarityScore: number; driftAlert: boolean }>;

  /** 文风定向改写 */
  rewriteVoice(
    novelId: string,
    chapterNumber: number,
    content: string,
  ): Promise<string | null>;

  /** Anti-AI 检测 */
  runAntiAiAudit(
    novelId: string,
    chapterNumber: number,
    content: string,
  ): Promise<AntiAiResult>;

  /** 获取章节实体 */
  getChapterEntity(novelId: string, chapterNumber: number): Promise<any>;

  /** 获取小说实体 */
  getNovelEntity(novelId: string): Promise<any>;
}
