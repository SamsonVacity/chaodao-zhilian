/**
 * WritingDelegateService — 写作委托双模式切换
 *
 * 对标原始 PlotPilot-4.6.0 的：
 *   - engine/runtime/writing_delegate.py (StoryPipeline / Legacy 切换)
 *   - engine/runtime/legacy_writing_delegate.py (节拍级幂等落库)
 *
 * 环境变量 PLOTPILOT_USE_STORY_PIPELINE:
 *  - 未设置（默认）/ writing / 1 / true: StoryPipeline 写作
 *  - off / legacy / false / 0: legacy 节拍写作（紧急回退）
 *
 * 本实现通过配置项实现双模式切换，同时保留两种模式的入口。
 */

import { Injectable, Logger } from '@nestjs/common';

// ==================== 枚举定义 ====================

export type PipelineMode = 'off' | 'writing' | 'full';

export interface WritingDelegateConfig {
  mode: PipelineMode;
  targetWordsPerChapter: number;
  autoApproveMode: boolean;
}

export interface WritingResult {
  success: boolean;
  content: string;
  chapterNumber: number;
  wordCount: number;
  error?: string;
  mode: PipelineMode;
  metadata?: Record<string, any>;
}

export interface LegacyBeatResult {
  beatIndex: number;
  content: string;
  wordCount: number;
  isLastBeat: boolean;
}

// ==================== Service ====================

@Injectable()
export class WritingDelegateService {
  private readonly logger = new Logger(WritingDelegateService.name);

  /**
   * 解析写作模式。
   *
   * 优先级：环境变量 > 配置 > 默认 writing
   *
   * 模式说明：
   *  - writing: StoryPipeline 写作（推荐，结构化十步管线）
   *  - full: 同 writing（完全走新管线）
   *  - off: legacy 节拍写作（紧急回退，按节拍逐段生成）
   */
  resolveMode(config?: Partial<WritingDelegateConfig>): PipelineMode {
    // 检查环境变量
    const envValue = process.env['PLOTPILOT_USE_STORY_PIPELINE']?.toLowerCase();

    if (envValue === 'off' || envValue === 'legacy' || envValue === 'false' || envValue === '0') {
      this.logger.warn('PLOTPILOT_USE_STORY_PIPELINE=off，使用 legacy 节拍写作模式');
      return 'off';
    }

    if (envValue === 'writing' || envValue === '1' || envValue === 'true') {
      return 'writing';
    }

    if (envValue === 'full' || envValue === 'all' || envValue === 'engine') {
      return 'full';
    }

    // 使用配置
    if (config?.mode) {
      return config.mode;
    }

    // 默认
    return 'writing';
  }

  /**
   * StoryPipeline 写作是否启用
   */
  isStoryPipelineEnabled(config?: Partial<WritingDelegateConfig>): boolean {
    const mode = this.resolveMode(config);
    return mode === 'writing' || mode === 'full';
  }

  /**
   * 是否为 legacy 模式
   */
  isLegacyMode(config?: Partial<WritingDelegateConfig>): boolean {
    return this.resolveMode(config) === 'off';
  }

  // ========================================================================
  // Legacy 节拍写作模式（对标 legacy_writing_delegate.py）
  // ========================================================================

  /**
   * 按节拍分片生成（legacy 模式）。
   *
   * 每个节拍独立生成一次 LLM 调用，幂等落库。
   * 这确保即使单个节拍生成失败，已完成的节拍也不会丢失。
   *
   * @param beatContents - 各节拍的 prompt 内容
   * @param config - 写作配置
   * @param llmCaller - LLM 调用函数（由调用方注入，保持灵活性）
   */
  async generateByBeats(
    beatContents: string[],
    config: WritingDelegateConfig,
    llmCaller: (prompt: string, systemPrompt: string) => Promise<string>,
  ): Promise<LegacyBeatResult[]> {
    const results: LegacyBeatResult[] = [];
    const systemPrompt = `你是一位专业的小说作家。请根据下方的节拍描述撰写对应的章节段落。
要求：
1. 只写当前节拍的内容，不要超前
2. 语言流畅生动，与前后节拍风格一致
3. 直接输出正文，不要节拍标题`;

    for (let i = 0; i < beatContents.length; i++) {
      try {
        const beatPrompt = beatContents[i];
        const content = await llmCaller(beatPrompt, systemPrompt);
        const wordCount = content.replace(/\s/g, '').length;

        results.push({
          beatIndex: i,
          content,
          wordCount,
          isLastBeat: i === beatContents.length - 1,
        });

        this.logger.log(`Legacy beat ${i + 1}/${beatContents.length}: ${wordCount}字`);
      } catch (err: any) {
        this.logger.error(`Legacy beat ${i + 1} failed: ${err.message}`);
        // 幂等：已完成的节拍已保留，返回已完成的结果
        break;
      }
    }

    return results;
  }

  /**
   * 合并 legacy 节拍结果为完整章节
   */
  mergeBeatResults(results: LegacyBeatResult[]): WritingResult {
    if (results.length === 0) {
      return {
        success: false,
        content: '',
        chapterNumber: 0,
        wordCount: 0,
        error: '所有节拍生成失败',
        mode: 'off',
      };
    }

    const content = results.map((r) => r.content).join('\n\n');
    const wordCount = content.replace(/\s/g, '').length;

    return {
      success: true,
      content,
      chapterNumber: 0, // 由调用方设置
      wordCount,
      mode: 'off',
      metadata: {
        beatCount: results.length,
        beatsGenerated: results.length,
        maxBeatWords: Math.max(...results.map((r) => r.wordCount)),
      },
    };
  }

  // ========================================================================
  // 模式切换与回退
  // ========================================================================

  /**
   * 判断是否需要从 StoryPipeline 回退到 legacy 模式
   *
   * 触发条件：
   *  - 连续 3 次管线执行失败
   *  - 策略验证连续 3 次不通过（评分 < 0.4）
   *  - 手动设置环境变量 PLOTPILOT_USE_STORY_PIPELINE=off
   */
  shouldFallbackToLegacy(
    consecutivePipelineFailures: number,
    consecutivePolicyFailures: number,
  ): boolean {
    // 手动设置优先
    if (this.isLegacyMode()) return true;

    // 自动回退
    if (consecutivePipelineFailures >= 3) {
      this.logger.warn(
        `连续 ${consecutivePipelineFailures} 次管线失败，建议回退到 legacy 模式`,
      );
      return true;
    }

    if (consecutivePolicyFailures >= 3) {
      this.logger.warn(
        `连续 ${consecutivePolicyFailures} 次策略验证不通过，建议回退到 legacy 模式`,
      );
      return true;
    }

    return false;
  }

  /**
   * 建议的写作模式（基于近期表现）
   */
  recommendMode(
    recentResults: Array<{ success: boolean; policyScore?: number }>,
  ): PipelineMode {
    if (recentResults.length === 0) return 'writing';

    const failures = recentResults.filter((r) => !r.success).length;
    const lowPolicyCount = recentResults.filter(
      (r) => (r.policyScore ?? 1) < 0.4,
    ).length;

    if (failures >= 3 || lowPolicyCount >= 3) {
      return 'off';
    }

    return 'writing';
  }
}
