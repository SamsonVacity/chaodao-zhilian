/**
 * ProseComposerService — 散文合成器 + 节拍合约系统
 *
 * 对标原始 PlotPilot-4.6.0 的：
 *   - engine/pipeline/prose_composer.py (ChapterProseInvocationComposer)
 *   - engine/pipeline/beat_contracts.py (BeatContracts 约束系统)
 *
 * 核心职责：
 *  1. 将节拍合约（beat contracts）组装成 LLM prompt 块
 *  2. 按字数预算合并节拍（短章合并、中章二分、长章按最小节拍合并）
 *  3. 序列化节拍为共享状态快照
 *  4. 散文合成 — 将大纲/上下文/风格指南注入 LLM 生成调用
 *
 * 节拍合约字段：
 *  - description: 节拍描述
 *  - target_words: 目标字数
 *  - focus: 节拍焦点（pacing/conflict/emotional/sensory）
 *  - function: 叙事功能
 *  - pov: 视角
 *  - cast_refs: 出场角色引用
 *  - location_refs: 场景引用
 *  - must_include / must_not_include: 约束
 *  - emotion_beat_cards: 情感节拍卡（goal/obstacle/active_action/delta）
 *  - handoff_to_next: 桥接到下一节拍的提示
 */

import { Injectable, Logger } from '@nestjs/common';

// ==================== 类型定义 ====================

export interface BeatCard {
  goal: string;
  obstacle: string;
  activeAction: string;
  delta: string;
  emotionGap: string;
  hookDelta: string;
  sensoryAnchor: string;
  forbiddenDrift: string;
}

export interface BeatContract {
  description: string;
  targetWords: number;
  focus: 'pacing' | 'conflict' | 'emotional' | 'sensory' | 'mixed';
  function: string;
  pov: string;
  locationId: string;
  castRefs: string[];
  locationRefs: string[];
  propRefs: string[];
  knowledgeRefs: string[];
  visibleAction: string;
  conflict: string;
  delta: string;
  handoffToNext: string;
  mustInclude: string[];
  mustNotInclude: string[];
  emotionBeatCards: BeatCard[];
  expansionHints: string[];
  entityManifest?: EntityManifest;
}

export interface EntityManifest {
  novelId: string;
  chapterNumber: number;
  refs: EntityRef[];
}

export interface EntityRef {
  kind: string;
  id: string;
}

export interface ProseCompositionRequest {
  novelId: string;
  chapterNumber: number;
  chapterTitle: string;
  novelTitle: string;
  genre: string;
  outline: string;
  contextText: string;
  styleGuide: string;
  targetWords: number;
  autoApproveMode: boolean;
  metadata: Record<string, any>;
  beats?: BeatContract[];
}

export interface ProseCompositionResult {
  content: string;
  awaitingReview: boolean;
  interrupted: boolean;
  status: string;
  beatPrompts: string[];
  mergedBeats: BeatContract[];
}

// ==================== Service ====================

@Injectable()
export class ProseComposerService {
  private readonly logger = new Logger(ProseComposerService.name);

  // 最低节拍字数（低于此值的节拍会被合并）
  private static readonly MIN_BEAT_WORDS = 350;

  // 章节字数阈值
  private static readonly SHORT_CHAPTER_THRESHOLD = 2200;
  private static readonly MEDIUM_CHAPTER_THRESHOLD = 3200;

  // ========================================================================
  // 主入口：构建散文合成 prompt
  // ========================================================================

  /**
   * 为 LLM 生成构建完整的散文合成 prompt。
   *
   * 流程：
   *  1. 按字数预算合并节拍
   *  2. 为合并后的节拍构建 prompt 块
   *  3. 组装上下文 + 风格指南 + 约束
   */
  buildCompositionPrompt(request: ProseCompositionRequest): {
    systemPrompt: string;
    userPrompt: string;
    mergedBeats: BeatContract[];
  } {
    const beats = request.beats || [];
    const merged = this.mergeBeatsByTarget(beats, request.targetWords);

    const beatPrompts = merged.map((b, i) => this.buildBeatPrompt(b, i, merged.length));

    const systemPrompt = this.buildSystemPrompt(request);
    const userPrompt = this.buildUserPrompt(request, beatPrompts);

    return { systemPrompt, userPrompt, mergedBeats: merged };
  }

  // ========================================================================
  // 节拍合约合并逻辑（对标 beat_contracts.py merge_beats_by_target）
  // ========================================================================

  /**
   * 按章节目标字数合并节拍：
   *  - ≤2200 字：全部合并为一个节拍
   *  - ≤3200 字：合并为两个节拍（前半+后半）
   *  - >3200 字：将 <350 字的节拍合并到相邻节拍
   */
  mergeBeatsByTarget(beats: BeatContract[], totalTarget: number): BeatContract[] {
    if (!beats || beats.length <= 1) return beats;

    if (totalTarget <= ProseComposerService.SHORT_CHAPTER_THRESHOLD) {
      // 短章：全部合并为一个
      let merged = beats[0];
      for (let i = 1; i < beats.length; i++) {
        merged = this.mergeTwoBeats(merged, beats[i]);
      }
      return [merged];
    }

    if (totalTarget <= ProseComposerService.MEDIUM_CHAPTER_THRESHOLD) {
      // 中章：前后各一半合并
      const mid = Math.max(1, Math.floor(beats.length / 2));
      let first = beats[0];
      for (let i = 1; i < mid; i++) {
        first = this.mergeTwoBeats(first, beats[i]);
      }
      let second = beats[mid];
      for (let i = mid + 1; i < beats.length; i++) {
        second = this.mergeTwoBeats(second, beats[i]);
      }
      return [first, second];
    }

    // 长章：合并小节拍（<350字）
    let result = [...beats];
    let changed = true;
    while (changed) {
      changed = false;
      const newResult: BeatContract[] = [];
      let i = 0;
      while (i < result.length) {
        const tw = result[i].targetWords || 0;
        if (tw < ProseComposerService.MIN_BEAT_WORDS && i + 1 < result.length) {
          newResult.push(this.mergeTwoBeats(result[i], result[i + 1]));
          i += 2;
          changed = true;
        } else {
          newResult.push(result[i]);
          i += 1;
        }
      }
      result = newResult;
    }
    return result;
  }

  /**
   * 合并两个节拍，保留双方的情感节拍卡和 prompt 块
   */
  mergeTwoBeats(a: BeatContract, b: BeatContract): BeatContract {
    const cards = [...(a.emotionBeatCards || []), ...(b.emotionBeatCards || [])];
    const descriptions = this.collectDescriptions(a).concat(this.collectDescriptions(b));
    const cardBlocks = this.collectCardBlocks(a).concat(this.collectCardBlocks(b));

    return {
      description: this.joinDescriptions(descriptions),
      targetWords: (a.targetWords || 0) + (b.targetWords || 0),
      focus: a.focus === b.focus ? a.focus : 'mixed',
      function: a.function || b.function || '',
      pov: a.pov || b.pov || '',
      locationId: a.locationId || b.locationId || '',
      castRefs: [...new Set([...(a.castRefs || []), ...(b.castRefs || [])])],
      locationRefs: [...new Set([...(a.locationRefs || []), ...(b.locationRefs || [])])],
      propRefs: [...new Set([...(a.propRefs || []), ...(b.propRefs || [])])],
      knowledgeRefs: [...new Set([...(a.knowledgeRefs || []), ...(b.knowledgeRefs || [])])],
      visibleAction: [a.visibleAction, b.visibleAction].filter(Boolean).join('；'),
      conflict: [a.conflict, b.conflict].filter(Boolean).join('；'),
      delta: [a.delta, b.delta].filter(Boolean).join('；'),
      handoffToNext: b.handoffToNext || a.handoffToNext || '',
      mustInclude: [...new Set([...(a.mustInclude || []), ...(b.mustInclude || [])])],
      mustNotInclude: [...new Set([...(a.mustNotInclude || []), ...(b.mustNotInclude || [])])],
      emotionBeatCards: cards,
      expansionHints: [...new Set([...(a.expansionHints || []), ...(b.expansionHints || [])])].slice(0, 4),
    };
  }

  // ========================================================================
  // Prompt 构建
  // ========================================================================

  private buildSystemPrompt(request: ProseCompositionRequest): string {
    const genreHint = request.genre ? `\n题材风格：${request.genre}` : '';
    const styleBlock = request.styleGuide ? `\n【文风要求】\n${request.styleGuide}` : '';

    return `你是一位专业的小说作家，正在进行全章正文撰写。
请严格遵循下方的节拍合约逐段撰写，按顺序自然衔接，不要写成提纲或分标题。
每个节拍合约中的「必须包含/禁止包含」是硬性约束。${genreHint}${styleBlock}

写作规则：
1. 使用中文创作，语言流畅生动
2. 严格遵循角色设定和世界观
3. 节拍之间要有自然的场景过渡
4. 适时推进或揭示活跃伏笔
5. 直接输出正文，不要写"第X章"标题`;
  }

  private buildUserPrompt(request: ProseCompositionRequest, beatPrompts: string[]): string {
    const parts: string[] = [];

    parts.push(`【章节信息】`);
    parts.push(`小说：${request.novelTitle || '未命名'}`);
    parts.push(`章节：第${request.chapterNumber}章 ${request.chapterTitle || ''}`);
    parts.push(`目标字数：${request.targetWords}字`);

    if (request.outline) {
      parts.push(`\n【章节大纲】\n${request.outline}`);
    }

    if (request.contextText) {
      parts.push(`\n【前情提要】\n${request.contextText.substring(0, 3000)}`);
    }

    parts.push(`\n【节拍合约 — 必须逐段按顺序完成】`);
    beatPrompts.forEach((bp) => parts.push(bp));

    parts.push(`\n请开始撰写正文：`);

    return parts.join('\n');
  }

  /**
   * 为单个节拍构建 LLM prompt 块
   */
  buildBeatPrompt(beat: BeatContract, index: number, total: number): string {
    const lines: string[] = [];
    const label = total > 1 ? `节拍 ${index + 1}/${total}` : '本章节拍';

    lines.push(`━━━ ${label} ━━━`);

    if (beat.targetWords > 0) {
      lines.push(`目标字数：约${beat.targetWords}字`);
    }

    if (beat.description) {
      lines.push(`描述：${beat.description}`);
    }

    if (beat.visibleAction) {
      lines.push(`可见动作：${beat.visibleAction}`);
    }

    if (beat.conflict) {
      lines.push(`冲突：${beat.conflict}`);
    }

    if (beat.delta) {
      lines.push(`状态变化：${beat.delta}`);
    }

    if (beat.function) {
      lines.push(`叙事功能：${beat.function}`);
    }

    if (beat.focus && beat.focus !== 'mixed') {
      const focusLabels: Record<string, string> = {
        pacing: '节奏推进',
        conflict: '冲突展开',
        emotional: '情感渲染',
        sensory: '感官描写',
      };
      lines.push(`焦点：${focusLabels[beat.focus] || beat.focus}`);
    }

    if (beat.castRefs.length > 0) {
      lines.push(`出场角色：${beat.castRefs.join('、')}`);
    }

    if (beat.locationRefs.length > 0) {
      lines.push(`场景：${beat.locationRefs.join('、')}`);
    }

    if (beat.mustInclude.length > 0) {
      lines.push(`必须包含：${beat.mustInclude.join('；')}`);
    }

    if (beat.mustNotInclude.length > 0) {
      lines.push(`禁止包含：${beat.mustNotInclude.join('；')}`);
    }

    // 情感节拍卡
    if (beat.emotionBeatCards.length > 0) {
      lines.push(`情感节拍卡：`);
      beat.emotionBeatCards.forEach((card, ci) => {
        const cardLines: string[] = [];
        if (card.goal) cardLines.push(`目标: ${card.goal}`);
        if (card.obstacle) cardLines.push(`阻碍: ${card.obstacle}`);
        if (card.activeAction) cardLines.push(`主动动作: ${card.activeAction}`);
        if (card.delta) cardLines.push(`变化: ${card.delta}`);
        if (card.emotionGap) cardLines.push(`情感缺口: ${card.emotionGap}`);
        if (card.hookDelta) cardLines.push(`钩子变化: ${card.hookDelta}`);
        if (card.sensoryAnchor) cardLines.push(`感官锚点: ${card.sensoryAnchor}`);
        if (card.forbiddenDrift) cardLines.push(`禁止偏离: ${card.forbiddenDrift}`);
        if (cardLines.length > 0) {
          lines.push(`  [${ci + 1}] ${cardLines.join(' | ')}`);
        }
      });
    }

    if (beat.handoffToNext) {
      lines.push(`→ 桥接到下一节拍：${beat.handoffToNext}`);
    }

    if (beat.expansionHints.length > 0) {
      lines.push(`展开提示：${beat.expansionHints.join('；')}`);
    }

    return lines.join('\n');
  }

  // ========================================================================
  // 辅助方法
  // ========================================================================

  /**
   * 序列化节拍为共享状态快照
   */
  serializeBeatsForSnapshot(beats: BeatContract[]): Record<string, any>[] {
    return beats.map((b) => ({
      description: b.description || '',
      targetWords: b.targetWords || 0,
      focus: b.focus || 'pacing',
      locationId: b.locationId || '',
      function: b.function || '',
      pov: b.pov || '',
      castRefs: b.castRefs || [],
      locationRefs: b.locationRefs || [],
      propRefs: b.propRefs || [],
      knowledgeRefs: b.knowledgeRefs || [],
      visibleAction: b.visibleAction || '',
      conflict: b.conflict || '',
      delta: b.delta || '',
      handoffToNext: b.handoffToNext || '',
      mustInclude: b.mustInclude || [],
      mustNotInclude: b.mustNotInclude || [],
      beatCards: (b.emotionBeatCards || []).map((c) => ({
        goal: c.goal || '',
        obstacle: c.obstacle || '',
        activeAction: c.activeAction || '',
        delta: c.delta || '',
        emotionGap: c.emotionGap || '',
        hookDelta: c.hookDelta || '',
        sensoryAnchor: c.sensoryAnchor || '',
        forbiddenDrift: c.forbiddenDrift || '',
      })),
    }));
  }

  /**
   * 从节拍创建空合约
   */
  createEmptyBeat(overrides: Partial<BeatContract> = {}): BeatContract {
    return {
      description: '',
      targetWords: 800,
      focus: 'mixed',
      function: '',
      pov: '',
      locationId: '',
      castRefs: [],
      locationRefs: [],
      propRefs: [],
      knowledgeRefs: [],
      visibleAction: '',
      conflict: '',
      delta: '',
      handoffToNext: '',
      mustInclude: [],
      mustNotInclude: [],
      emotionBeatCards: [],
      expansionHints: [],
      ...overrides,
    };
  }

  private collectDescriptions(beat: BeatContract): string[] {
    const desc = this.cleanDescription(beat.description || '');
    return desc ? [desc] : [];
  }

  private collectCardBlocks(beat: BeatContract): { targetWords: number; block: string }[] {
    const cards = beat.emotionBeatCards || [];
    if (cards.length === 0) return [];
    const block = cards
      .map(
        (c) =>
          `目标:${c.goal || '-'}|阻碍:${c.obstacle || '-'}|动作:${c.activeAction || '-'}|变化:${c.delta || '-'}`,
      )
      .join('\n');
    return block ? [{ targetWords: beat.targetWords || 0, block }] : [];
  }

  private cleanDescription(text: string): string {
    const prefix = '【章纲节选·须落实】';
    let raw = (text || '').trim();
    while (raw.includes(prefix)) {
      const start = raw.indexOf(prefix);
      const nl = raw.indexOf('\n', start);
      if (nl < 0) {
        raw = raw.substring(0, start).trim();
        break;
      }
      raw = (raw.substring(0, start) + raw.substring(nl + 1)).trim();
    }
    return raw;
  }

  private joinDescriptions(descriptions: string[]): string {
    if (descriptions.length === 0) return '';
    if (descriptions.length === 1) return descriptions[0];
    const lines = ['本次一次性写完整章正文，覆盖以下连续节拍：'];
    descriptions.forEach((desc, idx) => lines.push(`${idx + 1}. ${desc}`));
    lines.push('以上节拍必须按顺序自然衔接，不要写成提纲或分标题。');
    return lines.join('\n');
  }
}
