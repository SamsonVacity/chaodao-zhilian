/**
 * VoiceRewriteService — 文风自动改写服务
 *
 * 对标原始 PlotPilot-4.6.0 engine/runtime/daemon_host.py 中的
 * 文风/风格漂移检测 + 自动多轮改写循环：
 *  - _score_voice_only()           — 预审计文风评分
 *  - _should_attempt_voice_rewrite() — 阈值判断 (0.68)
 *  - _build_voice_rewrite_variables() — 构建风格指纹+声音锚+大纲
 *  - _build_voice_rewrite_prompt()    — 渲染 CPMS 改写模板
 *  - _rewrite_chapter_for_voice()     — 单次改写
 *  - _apply_voice_rewrite_loop()      — 多轮改写循环（最多 LLM_MAX_TOTAL_ATTEMPTS）
 *  - _similarity_below_warning_threshold() — 告警阈值 (0.75)
 *
 * 以及：
 *  - _continuity_self_check()     — 衔接自检（章节首段与前章桥段衔接度）
 */

import { Injectable, Logger } from '@nestjs/common';

// ==================== 接口定义 ====================

export interface VoiceRewriteConfig {
  /** 文风相似度阈值，低于此值触发改写 (默认 0.68) */
  rewriteThreshold: number;
  /** 告警阈值，低于此值产生警告 (默认 0.75) */
  warningThreshold: number;
  /** 最大改写尝试次数 (默认 3) */
  maxAttempts: number;
  /** 衔接自检最大修整轮数 (默认 2) */
  maxContinuityRounds: number;
}

export interface VoiceScoreResult {
  score: number;           // 0.0 ~ 1.0
  belowRewriteThreshold: boolean;
  belowWarningThreshold: boolean;
  details: string;
}

export interface VoiceRewriteResult {
  originalContent: string;
  rewrittenContent: string;
  originalScore: number;
  finalScore: number;
  attempts: number;
  improved: boolean;
  history: Array<{ attempt: number; score: number; snippet: string }>;
}

export interface ContinuityCheckResult {
  passed: boolean;
  score: number;           // 0.0 ~ 1.0
  bridgeGap: string;       // 衔接问题描述
  fixedContent?: string;   // 修整后的内容
  rounds: number;
}

const LLM_ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/llm/generate';

const DEFAULT_CONFIG: VoiceRewriteConfig = {
  rewriteThreshold: 0.68,
  warningThreshold: 0.75,
  maxAttempts: 3,
  maxContinuityRounds: 2,
};

@Injectable()
export class VoiceRewriteService {
  private readonly logger = new Logger(VoiceRewriteService.name);
  private config: VoiceRewriteConfig = { ...DEFAULT_CONFIG };

  configure(config: Partial<VoiceRewriteConfig>): void {
    this.config = { ...this.config, ...config };
  }

  // ========================================================================
  // 文风评分
  // ========================================================================

  /**
   * 对章节内容进行文风评分（预审计）
   */
  async scoreVoice(
    content: string,
    styleBaseline: { fingerprint: string; voiceAnchors: string[] },
  ): Promise<VoiceScoreResult> {
    if (!content || content.trim().length === 0) {
      return { score: 1.0, belowRewriteThreshold: false, belowWarningThreshold: false, details: '内容为空' };
    }

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `你是一位专业的文风分析专家。请比较给定文本与基线风格的相似度。
返回 JSON：
{
  "similarityScore": 0.85,     // 0.0~1.0，越高越相似
  "driftAreas": ["句式", "用词"], // 漂移领域
  "details": "具体分析描述"
}`,
          userPrompt: JSON.stringify({
            chapter_content: content.substring(0, 4000),
            style_baseline: styleBaseline,
          }),
          temperature: 0.2,
          maxTokens: 600,
        }),
      });

      if (!response.ok) {
        throw new Error(`LLM responded ${response.status}`);
      }

      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);

      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        const score = parsed.similarityScore ?? parsed.score ?? 0.8;

        return {
          score,
          belowRewriteThreshold: score < this.config.rewriteThreshold,
          belowWarningThreshold: score < this.config.warningThreshold,
          details: parsed.details || `相似度 ${(score * 100).toFixed(0)}%`,
        };
      }

      throw new Error('Failed to parse voice score response');
    } catch (err: any) {
      this.logger.warn(`Voice scoring failed: ${err.message}`);
      // 失败时不触发改写
      return {
        score: 0.8,
        belowRewriteThreshold: false,
        belowWarningThreshold: false,
        details: `评分失败: ${err.message}`,
      };
    }
  }

  /**
   * 判断是否应该尝试改写
   */
  shouldAttemptRewrite(scoreResult: VoiceScoreResult): boolean {
    return scoreResult.belowRewriteThreshold;
  }

  /**
   * 判断是否低于告警阈值
   */
  isBelowWarningThreshold(scoreResult: VoiceScoreResult): boolean {
    return scoreResult.belowWarningThreshold;
  }

  // ========================================================================
  // 文风改写循环
  // ========================================================================

  /**
   * 多轮文风改写循环
   * 对标 _apply_voice_rewrite_loop()
   */
  async applyVoiceRewriteLoop(
    content: string,
    styleBaseline: { fingerprint: string; voiceAnchors: string[] },
    chapterOutline?: string,
  ): Promise<VoiceRewriteResult> {
    let currentContent = content;
    let currentScore = 0;
    const history: Array<{ attempt: number; score: number; snippet: string }> = [];
    let attempts = 0;

    // 初始评分
    const initialScore = await this.scoreVoice(currentContent, styleBaseline);
    currentScore = initialScore.score;
    history.push({ attempt: 0, score: currentScore, snippet: currentContent.substring(0, 100) });

    if (!this.shouldAttemptRewrite(initialScore)) {
      return {
        originalContent: content,
        rewrittenContent: content,
        originalScore: currentScore,
        finalScore: currentScore,
        attempts: 0,
        improved: false,
        history,
      };
    }

    this.logger.log(
      `Voice score ${(currentScore * 100).toFixed(0)}% below threshold ${(this.config.rewriteThreshold * 100).toFixed(0)}%, starting rewrite loop`,
    );

    for (let i = 1; i <= this.config.maxAttempts; i++) {
      attempts = i;

      try {
        currentContent = await this.rewriteChapterForVoice(
          currentContent,
          styleBaseline,
          chapterOutline,
        );

        // 改写后重新评分
        const newScore = await this.scoreVoice(currentContent, styleBaseline);
        currentScore = newScore.score;
        history.push({ attempt: i, score: currentScore, snippet: currentContent.substring(0, 100) });

        this.logger.log(
          `Rewrite attempt ${i}/${this.config.maxAttempts}: score ${(currentScore * 100).toFixed(0)}%`,
        );

        // 达标则停止
        if (!newScore.belowRewriteThreshold) {
          this.logger.log('Voice rewrite succeeded');
          break;
        }
      } catch (err: any) {
        this.logger.error(`Voice rewrite attempt ${i} failed: ${err.message}`);
        break;
      }
    }

    return {
      originalContent: content,
      rewrittenContent: currentContent,
      originalScore: initialScore.score,
      finalScore: currentScore,
      attempts,
      improved: currentScore > initialScore.score,
      history,
    };
  }

  /**
   * 单次文风改写
   * 对标 _rewrite_chapter_for_voice()
   */
  private async rewriteChapterForVoice(
    content: string,
    styleBaseline: { fingerprint: string; voiceAnchors: string[] },
    chapterOutline?: string,
  ): Promise<string> {
    const prompt = this.buildVoiceRewritePrompt(content, styleBaseline, chapterOutline);

    const response = await fetch(LLM_ENGINE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemPrompt: `你是一位专业的小说编辑，擅长调整文风使其与既定风格一致。
请根据提供的风格基线和声音锚点，改写以下章节内容，使其风格与基线一致。
保持原有情节、对话和结构不变，只调整文风（句式、用词、节奏、语气）。
直接返回改写后的完整内容，不要添加任何解释。`,
        userPrompt: prompt,
        temperature: 0.4,
        maxTokens: Math.max(content.length + 1000, 8000),
      }),
    });

    if (!response.ok) {
      throw new Error(`LLM rewrite failed: ${response.status}`);
    }

    const data = await response.json();
    return data.text || data.output || data.content || content;
  }

  /**
   * 构建文风改写 Prompt
   * 对标 _build_voice_rewrite_prompt()
   */
  private buildVoiceRewritePrompt(
    content: string,
    styleBaseline: { fingerprint: string; voiceAnchors: string[] },
    chapterOutline?: string,
  ): string {
    const parts: string[] = [];

    parts.push('## 风格指纹（目标风格）');
    parts.push(styleBaseline.fingerprint);
    parts.push('');

    if (styleBaseline.voiceAnchors && styleBaseline.voiceAnchors.length > 0) {
      parts.push('## 声音锚点（必须保留的风格特征）');
      for (const anchor of styleBaseline.voiceAnchors) {
        parts.push(`- ${anchor}`);
      }
      parts.push('');
    }

    if (chapterOutline) {
      parts.push('## 章节大纲（保持情节不变）');
      parts.push(chapterOutline);
      parts.push('');
    }

    parts.push('## 需要改写的章节内容');
    parts.push(content);

    return parts.join('\n');
  }

  // ========================================================================
  // 衔接自检
  // ========================================================================

  /**
   * 衔接自检：检查章节首段与前章末段的衔接度
   * 对标 _continuity_self_check()
   */
  async continuitySelfCheck(
    currentContent: string,
    previousChapterEnd: string,
    chapterNumber: number,
  ): Promise<ContinuityCheckResult> {
    if (!currentContent || !previousChapterEnd) {
      return { passed: true, score: 1.0, bridgeGap: '', rounds: 0 };
    }

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `检查新章节开头与上一章结尾的衔接度。返回 JSON：
{
  "continuityScore": 0.85,    // 0.0~1.0 衔接度
  "gapDescription": "",        // 衔接问题描述（如无问题则为空）
  "needsFixing": false         // 是否需要修整
}`,
          userPrompt: JSON.stringify({
            chapter_number: chapterNumber,
            previous_chapter_end: previousChapterEnd.substring(previousChapterEnd.length - 500),
            current_chapter_start: currentContent.substring(0, 500),
          }),
          temperature: 0.2,
          maxTokens: 500,
        }),
      });

      if (!response.ok) {
        throw new Error(`LLM responded ${response.status}`);
      }

      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);

      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        const score = parsed.continuityScore ?? parsed.score ?? 0.8;
        const needsFixing = parsed.needsFixing ?? (score < 0.6);

        let fixedContent: string | undefined;

        if (needsFixing) {
          fixedContent = await this.fixContinuity(
            currentContent,
            previousChapterEnd,
            parsed.gapDescription || '',
          );
        }

        return {
          passed: !needsFixing,
          score,
          bridgeGap: parsed.gapDescription || '',
          fixedContent,
          rounds: needsFixing ? 1 : 0,
        };
      }

      throw new Error('Failed to parse continuity check response');
    } catch (err: any) {
      this.logger.warn(`Continuity self-check failed: ${err.message}`);
      return { passed: true, score: 0.7, bridgeGap: `检测失败: ${err.message}`, rounds: 0 };
    }
  }

  /**
   * 修整衔接问题
   */
  private async fixContinuity(
    content: string,
    previousChapterEnd: string,
    gapDescription: string,
  ): Promise<string> {
    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `你是一位专业的小说编辑。请修整以下章节的开头，使其与上一章结尾自然衔接。
只修改章节开头部分（前200-500字），保持后续内容不变。
直接返回修改后的完整章节内容。`,
          userPrompt: JSON.stringify({
            gap_description: gapDescription,
            previous_chapter_end: previousChapterEnd.substring(previousChapterEnd.length - 500),
            current_chapter_content: content,
          }),
          temperature: 0.3,
          maxTokens: Math.max(content.length + 1000, 8000),
        }),
      });

      if (!response.ok) {
        throw new Error(`LLM fix continuity failed: ${response.status}`);
      }

      const data = await response.json();
      return data.text || data.output || data.content || content;
    } catch (err: any) {
      this.logger.error(`Failed to fix continuity: ${err.message}`);
      return content;
    }
  }
}
