/**
 * PlotStateMachineService — 故事阶段生命周期管理
 *
 * 对标原始 PlotPilot-4.6.0 的：
 *   - engine/runtime/plot_state_machine/state_machine.py
 *   - engine/application/writing_orchestrator.py (WritingOrchestrator)
 *
 * 核心设计：全局收敛沙漏
 *   OPENING(0-25%) → DEVELOPMENT(25-75%) → CONVERGENCE(75-90%) → FINALE(90-100%)
 *
 * 收敛期核心规则：
 *  - 禁止开新坑（新伏笔）
 *  - 强制填坑（未回收伏笔需安排回收计划）
 *  - 剧情密度提升
 *  - 日常场景减少
 *
 * 这确保了小说不会"烂尾"——到 75% 时，所有重要线索开始收束，就像沙漏的下半部分。
 */

import { Injectable, Logger } from '@nestjs/common';

// ==================== 枚举定义 ====================

export enum StoryPhase {
  OPENING = 'opening',
  DEVELOPMENT = 'development',
  CONVERGENCE = 'convergence',
  FINALE = 'finale',
}

export enum ForeshadowStatus {
  PLANTED = 'planted',
  REFERENCED = 'referenced',
  AWAKENING = 'awakening',
  RESOLVED = 'resolved',
  ABANDONED = 'abandoned',
}

export enum ChapterAction {
  PLANT = 'plant',
  REFERENCE = 'reference',
  AWAKEN = 'awaken',
  RESOLVE = 'resolve',
  ABANDON = 'abandon',
}

// ==================== 类型定义 ====================

export interface PhaseBudget {
  tensionBase: number;
  tensionPeak: number;
  dailyRatio: number;
}

export interface PhaseTransition {
  from: string;
  to: string;
  reason: string;
  timestamp: number;
}

export interface ForeshadowItem {
  id: string;
  description: string;
  status: ForeshadowStatus | string;
  emotionalWeight: number;
}

export interface ConvergencePlan {
  status: 'convergence_plan' | 'not_in_convergence';
  message?: string;
  totalForeshadows?: number;
  mustResolve: ForeshadowPlanItem[];
  canAbandon: ForeshadowPlanItem[];
  plan: ForeshadowPlanItem[];
}

export interface ForeshadowPlanItem {
  foreshadowId: string;
  description: string;
  action: ChapterAction | string;
  priority: number;
  emotionalWeight: number;
}

export interface StoryProgress {
  completedChapters: number;
  targetChapters: number;
  progress: number;
  currentPhase: StoryPhase;
  phaseInstruction: string;
  budget: PhaseBudget;
}

// ==================== 阶段预算定义 ====================

const PHASE_BUDGET: Record<StoryPhase, PhaseBudget> = {
  [StoryPhase.OPENING]: { tensionBase: 40, tensionPeak: 60, dailyRatio: 0.3 },
  [StoryPhase.DEVELOPMENT]: { tensionBase: 60, tensionPeak: 85, dailyRatio: 0.2 },
  [StoryPhase.CONVERGENCE]: { tensionBase: 75, tensionPeak: 95, dailyRatio: 0.1 },
  [StoryPhase.FINALE]: { tensionBase: 90, tensionPeak: 100, dailyRatio: 0.0 },
};

// 阶段转换规则
const PHASE_TRANSITIONS: Record<StoryPhase, StoryPhase[]> = {
  [StoryPhase.OPENING]: [StoryPhase.DEVELOPMENT],
  [StoryPhase.DEVELOPMENT]: [StoryPhase.CONVERGENCE],
  [StoryPhase.CONVERGENCE]: [StoryPhase.FINALE],
  [StoryPhase.FINALE]: [],
};

// 阶段进度阈值
const PHASE_THRESHOLDS = {
  OPENING_MAX: 0.25,
  DEVELOPMENT_MAX: 0.75,
  CONVERGENCE_MAX: 0.90,
};

// ==================== 阶段写作指令 ====================

const PHASE_INSTRUCTIONS: Record<StoryPhase, string> = {
  [StoryPhase.OPENING]: `【开局期写作指令】
- 铺陈悬念，建立世界观
- 引入核心角色，建立读者认同
- 埋设核心伏笔（emotional_weight > 0.8）
- 张力控制在40-60，适度起伏
- 日常场景占比约30%`,

  [StoryPhase.DEVELOPMENT]: `【发展期写作指令】
- 激化矛盾，推进角色成长弧线
- 引入支线角色和势力
- 持续埋设伏笔，已有伏笔适时提及
- 张力控制在60-85，高潮起伏
- 日常场景占比约20%（用于情感缓冲）`,

  [StoryPhase.CONVERGENCE]: `【收敛期写作指令 — 禁止开新坑】
- 不再埋设新伏笔，所有伏笔进入唤醒/回收流程
- 剧情密度大幅提升
- 日常场景降至10%以下
- 张力控制在75-95，持续高压
- 核心伏笔必须安排回收计划`,

  [StoryPhase.FINALE]: `【终局期写作指令 — 强制填坑】
- 所有未回收伏笔必须在3章内解决
- 终极对决，切断日常
- 张力90-100，全程高压
- 不允许日常场景
- 核心角色弧线必须完成`,
};

// ==================== Service ====================

@Injectable()
export class PlotStateMachineService {
  private readonly logger = new Logger(PlotStateMachineService.name);

  private currentPhase: StoryPhase = StoryPhase.OPENING;
  private phaseHistory: PhaseTransition[] = [];

  // ========================================================================
  // 阶段管理
  // ========================================================================

  /**
   * 根据进度计算当前阶段
   */
  computePhase(completedChapters: number, targetChapters: number): StoryPhase {
    if (targetChapters <= 0) return StoryPhase.OPENING;

    const progress = completedChapters / targetChapters;

    if (progress >= PHASE_THRESHOLDS.CONVERGENCE_MAX) {
      return StoryPhase.FINALE;
    }
    if (progress >= PHASE_THRESHOLDS.DEVELOPMENT_MAX) {
      return StoryPhase.CONVERGENCE;
    }
    if (progress >= PHASE_THRESHOLDS.OPENING_MAX) {
      return StoryPhase.DEVELOPMENT;
    }
    return StoryPhase.OPENING;
  }

  /**
   * 同步阶段（根据进度自动计算并执行转换）
   */
  syncPhase(completedChapters: number, targetChapters: number): StoryPhase {
    const newPhase = this.computePhase(completedChapters, targetChapters);
    if (newPhase !== this.currentPhase && this.canTransition(newPhase)) {
      this.transition(newPhase, `进度 ${completedChapters}/${targetChapters}`);
    }
    return this.currentPhase;
  }

  /**
   * 手动设置阶段
   */
  setPhase(phase: StoryPhase): void {
    if (phase !== this.currentPhase && this.canTransition(phase)) {
      this.transition(phase, '手动设置');
    }
  }

  getCurrentPhase(): StoryPhase {
    return this.currentPhase;
  }

  canTransition(target: StoryPhase): boolean {
    return PHASE_TRANSITIONS[this.currentPhase]?.includes(target) ?? false;
  }

  transition(target: StoryPhase, reason: string = ''): boolean {
    if (!this.canTransition(target)) {
      this.logger.warn(
        `不允许的阶段转换: ${this.currentPhase} → ${target}`,
      );
      return false;
    }

    const oldPhase = this.currentPhase;
    this.currentPhase = target;
    this.phaseHistory.push({
      from: oldPhase,
      to: target,
      reason,
      timestamp: Date.now(),
    });

    this.logger.log(`故事阶段转换: ${oldPhase} → ${target} (${reason})`);
    return true;
  }

  // ========================================================================
  // 伏笔管理规则
  // ========================================================================

  /**
   * 当前阶段是否允许埋设新伏笔
   */
  isNewForeshadowAllowed(): boolean {
    return this.currentPhase === StoryPhase.OPENING || this.currentPhase === StoryPhase.DEVELOPMENT;
  }

  /**
   * 获取指定伏笔在当前阶段应执行的操作
   */
  getForeshadowAction(status: ForeshadowStatus | string): ChapterAction | null {
    if (this.currentPhase === StoryPhase.CONVERGENCE) {
      if (status === ForeshadowStatus.PLANTED || status === 'planted') return ChapterAction.AWAKEN;
      if (status === ForeshadowStatus.REFERENCED || status === 'referenced') return ChapterAction.AWAKEN;
      if (status === ForeshadowStatus.AWAKENING || status === 'awakening') return ChapterAction.RESOLVE;
    }

    if (this.currentPhase === StoryPhase.FINALE) {
      const needsResolution = [
        ForeshadowStatus.PLANTED,
        ForeshadowStatus.REFERENCED,
        ForeshadowStatus.AWAKENING,
      ];
      if (needsResolution.includes(status as ForeshadowStatus)) {
        return ChapterAction.RESOLVE;
      }
    }

    return null;
  }

  // ========================================================================
  // 收敛计划
  // ========================================================================

  /**
   * 生成收敛期伏笔回收计划
   */
  generateConvergencePlan(activeForeshadows: ForeshadowItem[]): ConvergencePlan {
    if (this.currentPhase !== StoryPhase.CONVERGENCE && this.currentPhase !== StoryPhase.FINALE) {
      return {
        status: 'not_in_convergence',
        message: '当前阶段不需要收敛计划',
        mustResolve: [],
        canAbandon: [],
        plan: [],
      };
    }

    // 按重要度排序
    const sorted = [...activeForeshadows].sort(
      (a, b) => (b.emotionalWeight || 0.5) - (a.emotionalWeight || 0.5),
    );

    const plan: ForeshadowPlanItem[] = sorted.map((f, i) => ({
      foreshadowId: f.id,
      description: f.description,
      action: this.getForeshadowAction(f.status) || 'resolve',
      priority: i + 1,
      emotionalWeight: f.emotionalWeight || 0.5,
    }));

    return {
      status: 'convergence_plan',
      totalForeshadows: plan.length,
      mustResolve: plan.filter((p) => p.emotionalWeight > 0.8),
      canAbandon: plan.filter((p) => p.emotionalWeight < 0.3),
      plan,
    };
  }

  // ========================================================================
  // 预算与指令
  // ========================================================================

  /**
   * 获取当前阶段的章节预算
   */
  getChapterBudget(): PhaseBudget {
    return PHASE_BUDGET[this.currentPhase];
  }

  /**
   * 获取当前阶段的 T0 层注入指令
   */
  getPhaseInstruction(): string {
    return PHASE_INSTRUCTIONS[this.currentPhase];
  }

  /**
   * 获取阶段特定的 LLM 提示片段
   */
  getPhasePromptSnippet(): string {
    switch (this.currentPhase) {
      case StoryPhase.CONVERGENCE:
        return '【重要】当前处于收敛期。不要引入新的伏笔或支线，专注于已有线索的推进和回收。';
      case StoryPhase.FINALE:
        return '【重要】当前处于终局期。所有线索必须收束，核心冲突即将爆发。专注高张力的决定性时刻。';
      default:
        return '';
    }
  }

  // ========================================================================
  // 进度计算
  // ========================================================================

  /**
   * 计算故事进度
   */
  computeProgress(completedChapters: number, targetChapters: number): StoryProgress {
    const progress = targetChapters > 0 ? completedChapters / targetChapters : 0;
    const budget = this.getChapterBudget();

    return {
      completedChapters,
      targetChapters,
      progress: Math.min(1, progress),
      currentPhase: this.currentPhase,
      phaseInstruction: this.getPhaseInstruction(),
      budget,
    };
  }

  /**
   * 判断是否应触发幕切换 Checkpoint（25% 和 75% 是两个关键转折点）
   */
  shouldTriggerActCheckpoint(
    completedChapters: number,
    targetChapters: number,
  ): boolean {
    if (targetChapters <= 0) return false;

    const progress = completedChapters / targetChapters;
    const prevProgress = (completedChapters - 1) / targetChapters;

    const thresholds = [0.25, 0.75];
    for (const t of thresholds) {
      if (prevProgress < t && progress >= t) {
        return true;
      }
    }
    return false;
  }

  // ========================================================================
  // 序列化
  // ========================================================================

  toDict(): Record<string, any> {
    return {
      currentPhase: this.currentPhase,
      isNewForeshadowAllowed: this.isNewForeshadowAllowed(),
      chapterBudget: this.getChapterBudget(),
      phaseInstruction: this.getPhaseInstruction(),
      phaseHistory: this.phaseHistory,
    };
  }

  /**
   * 重置状态机（新故事开始时调用）
   */
  reset(): void {
    this.currentPhase = StoryPhase.OPENING;
    this.phaseHistory = [];
    this.logger.log('PlotStateMachine 已重置为 OPENING');
  }
}
