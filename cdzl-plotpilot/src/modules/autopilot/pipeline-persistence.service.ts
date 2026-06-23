/**
 * PipelinePersistenceService — 管线持久化服务
 *
 * 对标原始 PlotPilot-4.6.0：
 *  - engine/infrastructure/persistence/checkpoint_store.py (261行) — Git 式版本控制
 *  - engine/infrastructure/persistence/trace_store.py (429行) — AI 调用追踪
 *  - engine/core/value_objects/checkpoint.py (158行) — Checkpoint 值对象
 *
 * 功能：
 *  1. Checkpoint 管理 — Git 式分支快照，支持回滚
 *  2. AI Trace 记录 — 记录每次 LLM 调用的完整链路
 *  3. 管线状态持久化 — 十步管线波次状态持久化
 *  4. 保留策略 — CHAPTER/ACT/MILESTONE/MANUAL 四级保留策略
 */

import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

// ==================== 接口定义 ====================

export enum CheckpointType {
  CHAPTER = 'CHAPTER',       // 章节完成后自动创建，保留最近 50 个
  ACT = 'ACT',               // 幕切换时创建，永久保留
  MILESTONE = 'MILESTONE',   // 大纲变更时创建，永久保留
  MANUAL = 'MANUAL',         // 手动创建，保留 30 天
}

export interface RetentionPolicy {
  maxCount: number;
  permanent: boolean;
  maxHours: number;  // 0 = 不限制
}

export const RETENTION_POLICIES: Record<CheckpointType, RetentionPolicy> = {
  [CheckpointType.CHAPTER]:   { maxCount: 50, permanent: false, maxHours: 0 },
  [CheckpointType.ACT]:       { maxCount: 0,  permanent: true,  maxHours: 0 },
  [CheckpointType.MILESTONE]: { maxCount: 0,  permanent: true,  maxHours: 0 },
  [CheckpointType.MANUAL]:    { maxCount: 20, permanent: false, maxHours: 720 },  // 30天
};

export interface Checkpoint {
  checkpointId: string;
  storyId: string;
  parentId: string | null;
  triggerType: CheckpointType;
  triggerReason: string;
  chapterNumber: number;
  createdAt: Date;

  // 快照内容 (JSON 字符串)
  storyState: Record<string, any>;
  characterMasks: Record<string, any>;
  emotionLedger: Record<string, any>;
  activeForeshadows: Array<{ id: string; title: string; status: string }>;
  outline: string;
  recentChaptersSummary: string;

  isDeleted?: boolean;
}

export interface CheckpointHead {
  storyId: string;
  currentCheckpointId: string;
  updatedAt: Date;
}

export interface AITraceSpan {
  spanId: string;
  parentSpanId: string | null;
  novelId: string;
  chapterNumber: number;
  phase: string;         // 管线阶段
  stage: string;         // 具体步骤
  stageLabel: string;    // 步骤标签
  contractKey: string;   // 合约标识
  variablesPreview: string;
  variablesFull: string;
  promptPreview: string;
  promptFull: string;
  responsePreview: string;
  responseFull: string;
  tokenInput: number;
  tokenOutput: number;
  latencyMs: number;
  createdAt: Date;
}

export interface AITraceArtifact {
  artifactId: string;
  spanId: string;
  kind: string;          // 'chapter_content' | 'outline' | 'analysis' | 'review'
  contentPreview: string;
  contentText: string;
  createdAt: Date;
}

export interface PipelineWaveState {
  novelId: string;
  chapterNumber: number;
  currentWave: number;          // 当前波次 0-9
  totalWaves: number;           // 总波次 = 10
  stepStatuses: Record<string, 'pending' | 'running' | 'completed' | 'failed'>;
  lastError?: string;
  startedAt?: Date;
  updatedAt?: Date;
}

// ==================== 内存存储（可替换为 DB） ====================

@Injectable()
export class PipelinePersistenceService {
  private readonly logger = new Logger(PipelinePersistenceService.name);

  // 内存存储（生产环境应替换为 PostgreSQL 表）
  private checkpoints: Map<string, Checkpoint> = new Map();
  private heads: Map<string, CheckpointHead> = new Map();
  private traces: AITraceSpan[] = [];
  private artifacts: AITraceArtifact[] = [];
  private waveStates: Map<string, PipelineWaveState> = new Map();

  // ========================================================================
  // Checkpoint 管理
  // ========================================================================

  /**
   * 创建检查点
   */
  createCheckpoint(params: {
    storyId: string;
    triggerType: CheckpointType;
    triggerReason: string;
    chapterNumber: number;
    storyState: Record<string, any>;
    characterMasks?: Record<string, any>;
    emotionLedger?: Record<string, any>;
    activeForeshadows?: Array<{ id: string; title: string; status: string }>;
    outline?: string;
    recentChaptersSummary?: string;
  }): Checkpoint {
    const parentId = this.getHead(params.storyId)?.currentCheckpointId || null;

    const checkpoint: Checkpoint = {
      checkpointId: this.generateId('cp'),
      storyId: params.storyId,
      parentId,
      triggerType: params.triggerType,
      triggerReason: params.triggerReason,
      chapterNumber: params.chapterNumber,
      createdAt: new Date(),
      storyState: params.storyState,
      characterMasks: params.characterMasks || {},
      emotionLedger: params.emotionLedger || {},
      activeForeshadows: params.activeForeshadows || [],
      outline: params.outline || '',
      recentChaptersSummary: params.recentChaptersSummary || '',
    };

    this.checkpoints.set(checkpoint.checkpointId, checkpoint);

    // 更新 HEAD
    this.heads.set(params.storyId, {
      storyId: params.storyId,
      currentCheckpointId: checkpoint.checkpointId,
      updatedAt: new Date(),
    });

    // 执行保留策略
    this.enforceRetention(params.storyId, params.triggerType);

    this.logger.log(
      `Checkpoint ${checkpoint.checkpointId} created: ${params.triggerType} @ chapter ${params.chapterNumber}`,
    );

    return checkpoint;
  }

  /**
   * 获取当前 HEAD
   */
  getHead(storyId: string): CheckpointHead | null {
    return this.heads.get(storyId) || null;
  }

  /**
   * 获取检查点
   */
  getCheckpoint(checkpointId: string): Checkpoint | null {
    return this.checkpoints.get(checkpointId) || null;
  }

  /**
   * 列出故事的所有检查点
   */
  listCheckpoints(storyId: string, type?: CheckpointType): Checkpoint[] {
    let list = Array.from(this.checkpoints.values())
      .filter((cp) => cp.storyId === storyId && !cp.isDeleted);

    if (type) {
      list = list.filter((cp) => cp.triggerType === type);
    }

    return list.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  /**
   * 回滚到指定检查点
   */
  rollback(checkpointId: string): Checkpoint | null {
    const checkpoint = this.checkpoints.get(checkpointId);
    if (!checkpoint || checkpoint.isDeleted) {
      this.logger.warn(`Cannot rollback: checkpoint ${checkpointId} not found or deleted`);
      return null;
    }

    // 更新 HEAD
    this.heads.set(checkpoint.storyId, {
      storyId: checkpoint.storyId,
      currentCheckpointId: checkpointId,
      updatedAt: new Date(),
    });

    this.logger.log(
      `Rolled back story ${checkpoint.storyId} to checkpoint ${checkpointId} (chapter ${checkpoint.chapterNumber})`,
    );

    return checkpoint;
  }

  /**
   * 获取子检查点（用于分支探索）
   */
  getChildren(checkpointId: string): Checkpoint[] {
    return Array.from(this.checkpoints.values())
      .filter((cp) => cp.parentId === checkpointId && !cp.isDeleted)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  /**
   * 软删除检查点
   */
  softDelete(checkpointId: string): boolean {
    const checkpoint = this.checkpoints.get(checkpointId);
    if (!checkpoint) return false;

    checkpoint.isDeleted = true;
    this.checkpoints.set(checkpointId, checkpoint);
    return true;
  }

  /**
   * 执行保留策略
   */
  private enforceRetention(storyId: string, type: CheckpointType): void {
    const policy = RETENTION_POLICIES[type];
    if (policy.permanent) return;  // 永久保留

    const checkpoints = this.listCheckpoints(storyId, type);
    const active = checkpoints.filter((cp) => !cp.isDeleted);

    // 超量删除
    if (policy.maxCount > 0 && active.length > policy.maxCount) {
      const toDelete = active.slice(policy.maxCount);
      for (const cp of toDelete) {
        this.softDelete(cp.checkpointId);
      }
      this.logger.log(
        `Retention enforced: deleted ${toDelete.length} ${type} checkpoints for story ${storyId}`,
      );
    }

    // 超时删除
    if (policy.maxHours > 0) {
      const now = Date.now();
      for (const cp of active) {
        if (now - cp.createdAt.getTime() > policy.maxHours * 3600 * 1000) {
          this.softDelete(cp.checkpointId);
        }
      }
    }
  }

  // ========================================================================
  // AI Trace 记录
  // ========================================================================

  /**
   * 记录 AI 调用 Span
   */
  recordAISpan(span: Omit<AITraceSpan, 'createdAt'>): AITraceSpan {
    const fullSpan: AITraceSpan = {
      ...span,
      createdAt: new Date(),
    };
    this.traces.push(fullSpan);
    return fullSpan;
  }

  /**
   * 记录 AI 产物
   */
  recordAIArtifact(artifact: Omit<AITraceArtifact, 'createdAt'>): AITraceArtifact {
    const fullArtifact: AITraceArtifact = {
      ...artifact,
      createdAt: new Date(),
    };
    this.artifacts.push(fullArtifact);
    return fullArtifact;
  }

  /**
   * 查询 AI 调用时间线
   */
  getAITimeline(novelId: string, chapterNumber?: number): AITraceSpan[] {
    let spans = this.traces.filter((s) => s.novelId === novelId);
    if (chapterNumber !== undefined) {
      spans = spans.filter((s) => s.chapterNumber === chapterNumber);
    }
    return spans.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  /**
   * 按阶段列出 Spans
   */
  listSpansByStage(novelId: string, stage: string): AITraceSpan[] {
    return this.traces
      .filter((s) => s.novelId === novelId && s.stage === stage)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  /**
   * 列出所有 AI 阶段
   */
  listAIStages(novelId: string): string[] {
    const stages = new Set<string>();
    for (const span of this.traces) {
      if (span.novelId === novelId) {
        stages.add(span.stage);
      }
    }
    return Array.from(stages);
  }

  /**
   * 获取 Span 的产物
   */
  getArtifactsBySpan(spanId: string): AITraceArtifact[] {
    return this.artifacts
      .filter((a) => a.spanId === spanId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  // ========================================================================
  // 管线波次状态
  // ========================================================================

  /**
   * 获取或初始化波次状态
   */
  getWaveState(novelId: string, chapterNumber: number): PipelineWaveState {
    const key = `${novelId}_${chapterNumber}`;
    let state = this.waveStates.get(key);

    if (!state) {
      state = {
        novelId,
        chapterNumber,
        currentWave: 0,
        totalWaves: 10,
        stepStatuses: {},
        startedAt: new Date(),
      };
      this.waveStates.set(key, state);
    }

    return state;
  }

  /**
   * 更新波次状态
   */
  updateWaveState(
    novelId: string,
    chapterNumber: number,
    updates: Partial<Pick<PipelineWaveState, 'currentWave' | 'lastError'>> & {
      stepStatus?: { stepName: string; status: 'pending' | 'running' | 'completed' | 'failed' };
    },
  ): PipelineWaveState {
    const state = this.getWaveState(novelId, chapterNumber);

    if (updates.currentWave !== undefined) {
      state.currentWave = updates.currentWave;
    }
    if (updates.lastError !== undefined) {
      state.lastError = updates.lastError;
    }
    if (updates.stepStatus) {
      state.stepStatuses[updates.stepStatus.stepName] = updates.stepStatus.status;
    }
    state.updatedAt = new Date();

    this.waveStates.set(`${novelId}_${chapterNumber}`, state);
    return state;
  }

  /**
   * 清除波次状态
   */
  clearWaveState(novelId: string, chapterNumber: number): void {
    this.waveStates.delete(`${novelId}_${chapterNumber}`);
  }

  /**
   * 获取管线进度 (0.0 ~ 1.0)
   */
  getWaveProgress(novelId: string, chapterNumber: number): number {
    const state = this.getWaveState(novelId, chapterNumber);
    const completed = Object.values(state.stepStatuses).filter((s) => s === 'completed').length;
    return completed / state.totalWaves;
  }

  // ========================================================================
  // 统计与诊断
  // ========================================================================

  /**
   * 获取 Token 使用统计
   */
  getTokenStats(novelId: string): { totalInput: number; totalOutput: number; spanCount: number } {
    const spans = this.traces.filter((s) => s.novelId === novelId);
    return {
      totalInput: spans.reduce((sum, s) => sum + s.tokenInput, 0),
      totalOutput: spans.reduce((sum, s) => sum + s.tokenOutput, 0),
      spanCount: spans.length,
    };
  }

  /**
   * 获取平均延迟
   */
  getAverageLatency(novelId: string): number {
    const spans = this.traces.filter((s) => s.novelId === novelId);
    if (spans.length === 0) return 0;
    return spans.reduce((sum, s) => sum + s.latencyMs, 0) / spans.length;
  }

  // ========================================================================
  // 辅助
  // ========================================================================

  private generateId(prefix: string): string {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 8);
    return `${prefix}_${timestamp}_${random}`;
  }
}
