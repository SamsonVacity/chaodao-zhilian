/**
 * PipelineRecoveryService — 管线步骤恢复/回滚 + 波次遥测
 *
 * 对标原始 PlotPilot-4.6.0 的：
 *   - engine/pipeline/recovery.py (StepCommitBoundary + 中断策略)
 *   - engine/pipeline/telemetry.py (十步波次元数据)
 *
 * 核心职责：
 *  1. 定义每个管线步骤的提交边界（TRANSIENT/STABLE）
 *  2. 定义中断时的处理策略（RETRY_STEP/PRESERVE_RESULT/PAUSE_REVIEW）
 *  3. 十步管线波次元数据（wave index/id/label）
 *  4. 波次进度追踪 + 事件记录
 */

import { Injectable, Logger } from '@nestjs/common';

// ==================== 枚举定义 ====================

export enum StepCommitKind {
  TRANSIENT = 'transient',
  STABLE = 'stable',
}

export enum InterruptedAction {
  RETRY_STEP = 'retry_step',
  PRESERVE_RESULT = 'preserve_result',
  PAUSE_REVIEW = 'pause_review',
}

export enum PipelineStage {
  WRITING = 'writing',
  AUDITING = 'auditing',
}

// ==================== 类型定义 ====================

export interface PipelineStepBoundary {
  stepName: string;
  stableStage: PipelineStage;
  commitKind: StepCommitKind;
  onInterrupted: InterruptedAction;
}

export interface PipelineWaveMeta {
  index: number;
  id: string;
  label: string;
}

export interface PipelineWaveEvent {
  timestamp: number;
  wave: number;
  waveId: string;
  substep: string;
  label: string;
}

export interface PipelineRecoveryState {
  novelId: string;
  chapterNumber: number;
  currentStep: string;
  stableCheckpointStep: string | null;
  errors: Array<{ step: string; message: string; timestamp: number }>;
  waveEvents: PipelineWaveEvent[];
  waveStartedAt: Record<number, number>;
}

// ==================== 步骤边界定义 ====================

/**
 * 对标原始 PIPELINE_STEP_BOUNDARIES
 *
 * STABLE 步骤在失败后可以 PRESERVE_RESULT（已提交的内容不必重做）
 * TRANSIENT 步骤失败后 RETRY_STEP
 */
const PIPELINE_STEP_BOUNDARIES: Record<string, PipelineStepBoundary> = {
  find_next_chapter: {
    stepName: 'find_next_chapter',
    stableStage: PipelineStage.WRITING,
    commitKind: StepCommitKind.TRANSIENT,
    onInterrupted: InterruptedAction.RETRY_STEP,
  },
  prepare_governance: {
    stepName: 'prepare_governance',
    stableStage: PipelineStage.WRITING,
    commitKind: StepCommitKind.TRANSIENT,
    onInterrupted: InterruptedAction.RETRY_STEP,
  },
  prepare_chapter_plan: {
    stepName: 'prepare_chapter_plan',
    stableStage: PipelineStage.WRITING,
    commitKind: StepCommitKind.STABLE,
    onInterrupted: InterruptedAction.RETRY_STEP,
  },
  build_context: {
    stepName: 'build_context',
    stableStage: PipelineStage.WRITING,
    commitKind: StepCommitKind.TRANSIENT,
    onInterrupted: InterruptedAction.RETRY_STEP,
  },
  generate: {
    stepName: 'generate',
    stableStage: PipelineStage.WRITING,
    commitKind: StepCommitKind.TRANSIENT,
    onInterrupted: InterruptedAction.RETRY_STEP,
  },
  save_chapter: {
    stepName: 'save_chapter',
    stableStage: PipelineStage.AUDITING,
    commitKind: StepCommitKind.STABLE,
    onInterrupted: InterruptedAction.PRESERVE_RESULT,
  },
  validate_voice: {
    stepName: 'validate_voice',
    stableStage: PipelineStage.AUDITING,
    commitKind: StepCommitKind.TRANSIENT,
    onInterrupted: InterruptedAction.RETRY_STEP,
  },
  run_post_commit: {
    stepName: 'run_post_commit',
    stableStage: PipelineStage.AUDITING,
    commitKind: StepCommitKind.STABLE,
    onInterrupted: InterruptedAction.PRESERVE_RESULT,
  },
  score_tension: {
    stepName: 'score_tension',
    stableStage: PipelineStage.AUDITING,
    commitKind: StepCommitKind.STABLE,
    onInterrupted: InterruptedAction.PRESERVE_RESULT,
  },
  finalize: {
    stepName: 'finalize',
    stableStage: PipelineStage.AUDITING,
    commitKind: StepCommitKind.STABLE,
    onInterrupted: InterruptedAction.PRESERVE_RESULT,
  },
};

// ==================== 波次元数据 ====================

/**
 * 对标原始 STORY_PIPELINE_WAVES
 */
const STORY_PIPELINE_WAVES: PipelineWaveMeta[] = [
  { index: 1, id: 'find_chapter', label: '章节定位' },
  { index: 2, id: 'build_context', label: '组装上下文' },
  { index: 3, id: 'prepare_chapter_plan', label: '执行剧本' },
  { index: 4, id: 'generate', label: '正文生成' },
  { index: 5, id: 'validate_policy', label: '策略校验' },
  { index: 6, id: 'persist_chapter', label: '章节落盘' },
  { index: 7, id: 'voice_audit', label: '文风审计' },
  { index: 8, id: 'aftermath', label: '章后管线' },
  { index: 9, id: 'score_tension', label: '张力打分' },
  { index: 10, id: 'finalize', label: '收尾' },
];

const WAVE_TOTAL = STORY_PIPELINE_WAVES.length;

// ==================== Service ====================

@Injectable()
export class PipelineRecoveryService {
  private readonly logger = new Logger(PipelineRecoveryService.name);

  // 存储每个 novel 的恢复状态（生产环境应替换为 Redis）
  private states = new Map<string, PipelineRecoveryState>();

  // ========================================================================
  // 步骤边界查询
  // ========================================================================

  /**
   * 获取指定步骤的提交边界
   */
  getBoundary(stepName: string): PipelineStepBoundary {
    return (
      PIPELINE_STEP_BOUNDARIES[stepName] || {
        stepName,
        stableStage: PipelineStage.WRITING,
        commitKind: StepCommitKind.TRANSIENT,
        onInterrupted: InterruptedAction.RETRY_STEP,
      }
    );
  }

  /**
   * 判断步骤是否为稳定提交（STABLE）
   */
  isStableCommit(stepName: string): boolean {
    return this.getBoundary(stepName).commitKind === StepCommitKind.STABLE;
  }

  /**
   * 获取中断后的恢复策略
   */
  getRecoveryAction(stepName: string): InterruptedAction {
    return this.getBoundary(stepName).onInterrupted;
  }

  // ========================================================================
  // 波次元数据（对标 telemetry.py）
  // ========================================================================

  /**
   * 获取指定波次的元数据
   */
  getWaveMeta(waveIndex: number): PipelineWaveMeta | null {
    if (waveIndex < 1 || waveIndex > WAVE_TOTAL) return null;
    return STORY_PIPELINE_WAVES[waveIndex - 1];
  }

  /**
   * 获取全部波次清单（供 API/debug 枚举用）
   */
  getWavesManifest(): PipelineWaveMeta[] {
    return [...STORY_PIPELINE_WAVES];
  }

  /**
   * 获取波次总数
   */
  getWaveTotal(): number {
    return WAVE_TOTAL;
  }

  // ========================================================================
  // 恢复状态管理
  // ========================================================================

  /**
   * 初始化恢复状态（每章开始调用）
   */
  initState(novelId: string, chapterNumber: number): PipelineRecoveryState {
    const key = `${novelId}:${chapterNumber}`;
    const state: PipelineRecoveryState = {
      novelId,
      chapterNumber,
      currentStep: '',
      stableCheckpointStep: null,
      errors: [],
      waveEvents: [],
      waveStartedAt: {},
    };
    this.states.set(key, state);
    return state;
  }

  /**
   * 记录步骤开始（更新波次事件）
   */
  stepStarted(novelId: string, chapterNumber: number, stepName: string): void {
    const key = `${novelId}:${chapterNumber}`;
    const state = this.states.get(key);
    if (!state) return;

    state.currentStep = stepName;

    // 查找匹配的波次
    const waveIdx = this.stepNameToWaveIndex(stepName);
    if (waveIdx > 0) {
      const wave = this.getWaveMeta(waveIdx);
      if (wave && !state.waveStartedAt[waveIdx]) {
        state.waveStartedAt[waveIdx] = Date.now();
      }
      state.waveEvents.push({
        timestamp: Date.now(),
        wave: waveIdx,
        waveId: wave?.id || stepName,
        substep: stepName,
        label: wave?.label || stepName,
      });
    }

    // 稳定提交步骤 → 更新 checkpoint
    if (this.isStableCommit(stepName)) {
      state.stableCheckpointStep = stepName;
    }
  }

  /**
   * 记录步骤错误
   */
  stepFailed(novelId: string, chapterNumber: number, stepName: string, error: string): void {
    const key = `${novelId}:${chapterNumber}`;
    const state = this.states.get(key);
    if (!state) return;

    state.errors.push({
      step: stepName,
      message: error,
      timestamp: Date.now(),
    });
  }

  /**
   * 获取恢复上下文：从哪个步骤恢复
   */
  getRecoveryContext(novelId: string, chapterNumber: number): {
    canRecover: boolean;
    resumeFromStep: string | null;
    stableCheckpoint: string | null;
    totalErrors: number;
    waveEvents: PipelineWaveEvent[];
  } {
    const key = `${novelId}:${chapterNumber}`;
    const state = this.states.get(key);
    if (!state) {
      return {
        canRecover: false,
        resumeFromStep: null,
        stableCheckpoint: null,
        totalErrors: 0,
        waveEvents: [],
      };
    }

    const action = state.currentStep
      ? this.getRecoveryAction(state.currentStep)
      : InterruptedAction.RETRY_STEP;

    const canRecover =
      action === InterruptedAction.PRESERVE_RESULT && !!state.stableCheckpointStep;

    return {
      canRecover,
      resumeFromStep:
        canRecover && state.stableCheckpointStep
          ? this.getNextStep(state.stableCheckpointStep)
          : null,
      stableCheckpoint: state.stableCheckpointStep,
      totalErrors: state.errors.length,
      waveEvents: [...state.waveEvents],
    };
  }

  /**
   * 清除恢复状态
   */
  clearState(novelId: string, chapterNumber: number): void {
    const key = `${novelId}:${chapterNumber}`;
    this.states.delete(key);
  }

  // ========================================================================
  // 波次进度报告
  // ========================================================================

  /**
   * 生成波次进度摘要（供 SSE/前端轮询）
   */
  getProgressReport(novelId: string, chapterNumber: number): {
    waveIndex: number;
    waveId: string;
    waveLabel: string;
    total: number;
    startedAt: number | null;
    durationMs: number | null;
    completedSteps: number;
    errors: number;
  } {
    const key = `${novelId}:${chapterNumber}`;
    const state = this.states.get(key);

    const currentWaveIdx = state?.currentStep
      ? this.stepNameToWaveIndex(state.currentStep)
      : 0;

    const waveMeta = currentWaveIdx > 0 ? this.getWaveMeta(currentWaveIdx) : null;
    const startedAt = currentWaveIdx > 0 ? state?.waveStartedAt[currentWaveIdx] : null;

    return {
      waveIndex: currentWaveIdx,
      waveId: waveMeta?.id || 'idle',
      waveLabel: waveMeta?.label || '等待中',
      total: WAVE_TOTAL,
      startedAt: startedAt || null,
      durationMs: startedAt ? Date.now() - startedAt : null,
      completedSteps: currentWaveIdx > 0 ? currentWaveIdx - 1 : 0,
      errors: state?.errors.length || 0,
    };
  }

  // ========================================================================
  // 辅助方法
  // ========================================================================

  /**
   * 将步骤名映射到波次索引
   *
   * 兼容两种命名体系：
   *   原始名（find_next_chapter 等）和当前名（contextAssembly 等）
   */
  private stepNameToWaveIndex(stepName: string): number {
    const mapping: Record<string, number> = {
      // 原始命名
      find_next_chapter: 1,
      prepare_governance: 1,
      build_context: 2,
      prepare_chapter_plan: 3,
      generate: 4,
      validate_content: 5,
      validate_policy: 5,
      save_chapter: 6,
      persist_chapter: 6,
      validate_voice: 7,
      voice_audit: 7,
      run_post_commit: 8,
      aftermath: 8,
      score_tension: 9,
      finalize: 10,
      // 当前命名（cdzl-plotpilot 实际使用）
      contextAssembly: 2,
      characterStateLoad: 3,
      foreshadowLoad: 2,
      outlineExpansion: 4,
      scenePlanning: 4,
      contentGeneration: 5,
      governanceCheck: 6,
      evolutionAnalysis: 8,
      postProcess: 9,
      finalAssembly: 10,
    };
    return mapping[stepName] || 0;
  }

  /**
   * 获取下一个步骤（用于 STABLE checkpoint 后的恢复）
   */
  private getNextStep(stepName: string): string | null {
    const order = Object.keys(PIPELINE_STEP_BOUNDARIES);
    const idx = order.indexOf(stepName);
    return idx >= 0 && idx < order.length - 1 ? order[idx + 1] : null;
  }
}
