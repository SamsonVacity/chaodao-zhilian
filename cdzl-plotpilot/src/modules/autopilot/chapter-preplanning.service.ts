/**
 * ChapterPreplanningService — 章节预规划服务
 *
 * 对标原始 PlotPilot-4.6.0:
 *   - engine/pipeline/base.py 步骤2 (prepare_chapter_plan)
 *   - ChapterPreplanningService 产出 continuity_context + 七段执行剧本
 *
 * 核心职责：
 *  1. 产出七段执行剧本（对标原始 chapter_plan 格式）
 *  2. 注入连续性上下文（来自 ContinuityLedger）
 *  3. 检测已有执行剧本 → 直接复用
 *  4. 降级：LLM 不可用时返回简化大纲
 *
 * 七段执行剧本格式（对标原始）：
 *  1. 开场场景 (Opening Scene)
 *  2. 事件展开 (Development)
 *  3. 冲突升级 (Escalation)
 *  4. 转折点 (Turning Point)
 *  5. 高潮推进 (Climax Build-up)
 *  6. 收束 (Resolution)
 *  7. 桥接/钩子 (Bridge/Hook)
 */

import { Injectable, Logger } from '@nestjs/common';

export interface ChapterBeat {
  /** 节拍编号 1-7 */
  index: number;
  /** 节拍名称 */
  name: string;
  /** 节拍描述 */
  description: string;
  /** 目标字数 */
  targetWords: number;
  /** 涉及角色 */
  characters: string[];
  /** 场景地点 */
  location: string;
  /** 核心冲突/事件 */
  coreConflict: string;
}

export interface ChapterExecutionPlan {
  /** 本章编号 */
  chapterNumber: number;
  /** 七段执行剧本 */
  beats: ChapterBeat[];
  /** 连续性上下文 */
  continuityContext: string;
  /** 治理预算 */
  governanceBudget: Record<string, number>;
  /** 总目标字数 */
  totalTargetWords: number;
}

const SEVEN_BEAT_NAMES = [
  '开场场景',
  '事件展开',
  '冲突升级',
  '转折点',
  '高潮推进',
  '收束',
  '桥接/钩子',
];

const LLM_ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/llm/generate';

const PLANNING_SYSTEM_PROMPT = `你是一位小说结构规划师。为指定章节生成七段执行剧本。

七段结构：
1. 开场场景 — 场景设定，角色状态展示，氛围铺垫
2. 事件展开 — 核心事件启动，次要冲突引入
3. 冲突升级 — 冲突加剧，角色面临选择/压力
4. 转折点 — 关键转折，信息揭示，角色决策
5. 高潮推进 — 冲突白热化，核心对抗展开
6. 收束 — 事件暂告段落，情感沉淀，结果呈现
7. 桥接/钩子 — 为下一章留下悬念或衔接

只返回 JSON，不要 markdown：
{
  "beats": [
    {
      "name": "开场场景",
      "description": "场景描述（50-100字）",
      "targetWords": 500,
      "characters": ["角色1", "角色2"],
      "location": "地点",
      "coreConflict": "核心冲突描述"
    }
  ],
  "continuityNotes": "连续性注意事项"
}`;

@Injectable()
export class ChapterPreplanningService {
  private readonly logger = new Logger(ChapterPreplanningService.name);

  /** 缓存最近生成的执行剧本 */
  private planCache = new Map<string, ChapterExecutionPlan>();

  /**
   * 为指定章节生成七段执行剧本
   *
   * @param novelId 小说ID
   * @param chapterNumber 章节编号
   * @param novelPremise 小说前提
   * @param continuityContext 连续性台账上下文（来自 ContinuityLedger）
   * @param governanceBudget 叙事治理预算
   * @param totalTargetWords 总目标字数
   */
  async prepareExecutionPlan(
    novelId: string,
    chapterNumber: number,
    novelPremise: string,
    continuityContext: string,
    governanceBudget: Record<string, number> = {},
    totalTargetWords: number = 4000,
  ): Promise<ChapterExecutionPlan> {
    // 检查缓存
    const cacheKey = `${novelId}:${chapterNumber}`;
    const cached = this.planCache.get(cacheKey);
    if (cached) {
      this.logger.debug(`Using cached execution plan for chapter ${chapterNumber}`);
      return cached;
    }

    const prompt = `为小说第${chapterNumber}章生成七段执行剧本。

【小说前提】
${novelPremise || '未设定'}

【连续性台账】
${continuityContext || '暂无上下文'}

【治理预算】
${JSON.stringify(governanceBudget, null, 2) || '无预算约束'}

【目标字数】${totalTargetWords}字

要求：
- 七段结构完整，每段之间有明确的因果/情感递进
- 考虑连续性台账中的未完成线索
- 字数分配合理（总${totalTargetWords}字）
- 角色行为符合治理预算约束`;

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: PLANNING_SYSTEM_PROMPT,
          userPrompt: prompt,
          temperature: 0.5,
          maxTokens: 2500,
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
        const plan = this.buildPlan(
          chapterNumber,
          parsed,
          continuityContext,
          governanceBudget,
          totalTargetWords,
        );
        this.planCache.set(cacheKey, plan);
        return plan;
      }
    } catch (err: any) {
      this.logger.warn(`Execution plan generation failed: ${err.message}, using fallback`);
    }

    // 降级：生成简化七段剧本
    return this.buildFallbackPlan(
      chapterNumber,
      continuityContext,
      governanceBudget,
      totalTargetWords,
    );
  }

  /**
   * 将执行剧本格式化为生成 prompt 可用的上下文
   */
  planToPromptContext(plan: ChapterExecutionPlan): string {
    const lines: string[] = [];

    lines.push('【七段执行剧本】');
    lines.push(`本章目标总字数：${plan.totalTargetWords}字`);

    if (Object.keys(plan.governanceBudget).length > 0) {
      lines.push(`治理预算：${JSON.stringify(plan.governanceBudget)}`);
    }

    lines.push('');

    for (const beat of plan.beats) {
      lines.push(`--- 第${beat.index}段：${beat.name} ---`);
      lines.push(`  地点：${beat.location}`);
      lines.push(`  角色：${beat.characters.join('、')}`);
      lines.push(`  核心冲突：${beat.coreConflict}`);
      lines.push(`  描述：${beat.description}`);
      lines.push(`  目标字数：${beat.targetWords}字`);
      lines.push('');
    }

    if (plan.continuityContext) {
      lines.push(`【连续性注意事项】`);
      lines.push(plan.continuityContext);
    }

    return lines.join('\n');
  }

  /**
   * 清除缓存（章节完成后调用）
   */
  clearCache(novelId: string, chapterNumber: number): void {
    const key = `${novelId}:${chapterNumber}`;
    this.planCache.delete(key);
  }

  // ==================== 私有方法 ====================

  private buildPlan(
    chapterNumber: number,
    parsed: any,
    continuityContext: string,
    governanceBudget: Record<string, number>,
    totalTargetWords: number,
  ): ChapterExecutionPlan {
    const beatsPerSegment = Math.floor(totalTargetWords / 7);

    const beats: ChapterBeat[] = (parsed.beats || []).map((b: any, i: number) => ({
      index: i + 1,
      name: b.name || SEVEN_BEAT_NAMES[i] || `第${i + 1}段`,
      description: b.description || '待展开',
      targetWords: b.targetWords || beatsPerSegment,
      characters: Array.isArray(b.characters) ? b.characters : [],
      location: b.location || '待定',
      coreConflict: b.coreConflict || '待定',
    }));

    // 补齐不足7段
    while (beats.length < 7) {
      const idx = beats.length;
      beats.push({
        index: idx + 1,
        name: SEVEN_BEAT_NAMES[idx],
        description: '自动补齐段落',
        targetWords: beatsPerSegment,
        characters: [],
        location: '待定',
        coreConflict: '待定',
      });
    }

    return {
      chapterNumber,
      beats: beats.slice(0, 7),
      continuityContext: parsed.continuityNotes || continuityContext,
      governanceBudget,
      totalTargetWords,
    };
  }

  private buildFallbackPlan(
    chapterNumber: number,
    continuityContext: string,
    governanceBudget: Record<string, number>,
    totalTargetWords: number,
  ): ChapterExecutionPlan {
    const beatsPerSegment = Math.floor(totalTargetWords / 7);

    const beats: ChapterBeat[] = SEVEN_BEAT_NAMES.map((name, i) => ({
      index: i + 1,
      name,
      description: '自动降级段落（LLM不可用）',
      targetWords: beatsPerSegment,
      characters: [],
      location: '待定',
      coreConflict: '待定',
    }));

    return {
      chapterNumber,
      beats,
      continuityContext,
      governanceBudget,
      totalTargetWords,
    };
  }
}
