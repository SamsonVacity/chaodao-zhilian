/**
 * EmotionLedgerExtractorService — 情绪账本 LLM 提取器
 *
 * 对标原始 PlotPilot-4.6.0:
 *   - engine/infrastructure/memory/emotion_ledger_extractor.py (178行)
 *   - engine/core/value_objects/emotion_ledger.py (241行)
 *
 * 从章节正文中通过 LLM 提取情绪账本变更：
 *   - EmotionalWound  情感创伤（负向事件，强度 0-10）
 *   - EmotionalBoon   情感增益（正向事件，强度 0-10）
 *   - PowerShift      权力转移（实体间权力/地位变化）
 *   - OpenLoop        未闭合循环（悬而未决的叙事线）
 *
 * 提取结果写入 PipelinePersistenceService 的 checkpoint 中，
 * 供下一章 ContextBuilder T1 层注入使用。
 */

import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Chapter } from '../chapters/entities/chapter.entity';

export interface EmotionalWound {
  description: string;
  intensity: number; // 0.0 - 10.0
  sourceChapter: number;
  targetCharacter: string;
}

export interface EmotionalBoon {
  description: string;
  intensity: number; // 0.0 - 10.0
  sourceChapter: number;
  targetCharacter: string;
}

export interface PowerShift {
  fromEntity: string;
  toEntity: string;
  description: string;
  chapter: number;
}

export interface OpenLoop {
  description: string;
  urgency: number; // 0.0 - 10.0
  createdChapter: number;
}

export interface EmotionLedgerResult {
  wounds: EmotionalWound[];
  boons: EmotionalBoon[];
  powerShifts: PowerShift[];
  openLoops: OpenLoop[];
  /** 情感净值：正=净收益，负=净创伤 */
  emotionalBalance: number;
  /** 摘要统计 */
  summary: {
    woundCount: number;
    significantWounds: number;
    boonCount: number;
    powerShiftCount: number;
    openLoopCount: number;
    urgentLoops: number;
  };
}

const LLM_ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/llm/generate';

const EXTRACTOR_SYSTEM_PROMPT = `你是一位小说情感分析师。从章节内容中提取情感账本变更。

只返回 JSON，不要 markdown，不要解释：

{
  "wounds": [
    { "description": "情感创伤描述", "intensity": 7.5, "targetCharacter": "受创角色名" }
  ],
  "boons": [
    { "description": "情感增益描述", "intensity": 6.0, "targetCharacter": "受益角色名" }
  ],
  "powerShifts": [
    { "fromEntity": "原权力方", "toEntity": "新权力方", "description": "权力转移描述" }
  ],
  "openLoops": [
    { "description": "未闭合的叙事循环描述", "urgency": 8.0 }
  ]
}

规则：
- intensity/urgency 范围 0.0-10.0，5.0 以上为显著
- 如果没有某项变更，返回空数组 []
- wound 描述负向情感事件（失落、背叛、恐惧等）
- boon 描述正向情感事件（成长、和解、胜利等）
- powerShift 描述权力/地位/优势在实体间的转移
- openLoop 描述悬而未决的问题、谜团或承诺`;

@Injectable()
export class EmotionLedgerExtractorService {
  private readonly logger = new Logger(EmotionLedgerExtractorService.name);

  constructor() {}

  /**
   * 从章节正文提取情绪账本变更
   */
  async extract(chapter: Chapter): Promise<EmotionLedgerResult> {
    if (!chapter.content || chapter.content.length < 200) {
      return this.emptyResult(chapter.number);
    }

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: EXTRACTOR_SYSTEM_PROMPT,
          userPrompt: JSON.stringify({
            chapter_number: chapter.number,
            chapter_title: chapter.title,
            chapter_content: chapter.content.substring(0, 6000),
          }),
          temperature: 0.3,
          maxTokens: 2000,
        }),
      });

      if (!response.ok) {
        throw new Error(`LLM engine responded with ${response.status}`);
      }

      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);

      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return this.buildResult(parsed, chapter.number);
      }
    } catch (err: any) {
      this.logger.warn(`Emotion ledger extraction failed: ${err.message}`);
    }

    return this.emptyResult(chapter.number);
  }

  /**
   * 合并两个情绪账本（增量更新）
   */
  merge(current: EmotionLedgerResult, incoming: EmotionLedgerResult): EmotionLedgerResult {
    const merged = {
      wounds: [...current.wounds, ...incoming.wounds],
      boons: [...current.boons, ...incoming.boons],
      powerShifts: [...current.powerShifts, ...incoming.powerShifts],
      openLoops: [...current.openLoops, ...incoming.openLoops],
      emotionalBalance: 0,
      summary: {
        woundCount: 0,
        significantWounds: 0,
        boonCount: 0,
        powerShiftCount: 0,
        openLoopCount: 0,
        urgentLoops: 0,
      },
    };

    merged.emotionalBalance = this.calcBalance(merged);
    merged.summary = this.buildSummary(merged);
    return merged;
  }

  /**
   * 闭合一个 open loop
   */
  closeLoop(ledger: EmotionLedgerResult, index: number): OpenLoop | null {
    if (index >= 0 && index < ledger.openLoops.length) {
      const closed = ledger.openLoops.splice(index, 1)[0];
      ledger.summary = this.buildSummary(ledger);
      ledger.emotionalBalance = this.calcBalance(ledger);
      return closed;
    }
    return null;
  }

  /**
   * 格式化情绪账本为 LLM 上下文文本（供 T1 层注入）
   */
  toContextText(ledger: EmotionLedgerResult, maxItems: number = 20): string {
    const parts: string[] = [];

    if (ledger.wounds.length > 0) {
      parts.push(`【情感创伤】(${ledger.wounds.length}项)`);
      ledger.wounds.slice(-maxItems).forEach((w) => {
        parts.push(`  - Ch.${w.sourceChapter} [${w.targetCharacter}] (强度${w.intensity}) ${w.description}`);
      });
    }

    if (ledger.boons.length > 0) {
      parts.push(`【情感增益】(${ledger.boons.length}项)`);
      ledger.boons.slice(-maxItems).forEach((b) => {
        parts.push(`  - Ch.${b.sourceChapter} [${b.targetCharacter}] (强度${b.intensity}) ${b.description}`);
      });
    }

    if (ledger.powerShifts.length > 0) {
      parts.push(`【权力转移】(${ledger.powerShifts.length}项)`);
      ledger.powerShifts.slice(-maxItems).forEach((ps) => {
        parts.push(`  - Ch.${ps.chapter} ${ps.fromEntity} → ${ps.toEntity}: ${ps.description}`);
      });
    }

    if (ledger.openLoops.length > 0) {
      parts.push(`【未闭合循环】(${ledger.openLoops.length}项)`);
      ledger.openLoops.slice(-maxItems).forEach((ol) => {
        parts.push(`  - Ch.${ol.createdChapter} (紧急度${ol.urgency}) ${ol.description}`);
      });
    }

    if (parts.length === 0) {
      return '[情感账本] 空';
    }

    parts.push(`\n情感净值: ${ledger.emotionalBalance > 0 ? '+' : ''}${ledger.emotionalBalance.toFixed(1)}`);
    return parts.join('\n');
  }

  // ==================== 私有方法 ====================

  private buildResult(parsed: any, chapterNumber: number): EmotionLedgerResult {
    const wounds: EmotionalWound[] = (parsed.wounds || []).map((w: any) => ({
      description: w.description || '',
      intensity: Math.min(10, Math.max(0, Number(w.intensity) || 5)),
      sourceChapter: chapterNumber,
      targetCharacter: w.targetCharacter || '未知角色',
    }));

    const boons: EmotionalBoon[] = (parsed.boons || []).map((b: any) => ({
      description: b.description || '',
      intensity: Math.min(10, Math.max(0, Number(b.intensity) || 5)),
      sourceChapter: chapterNumber,
      targetCharacter: b.targetCharacter || '未知角色',
    }));

    const powerShifts: PowerShift[] = (parsed.powerShifts || []).map((ps: any) => ({
      fromEntity: ps.fromEntity || '未知',
      toEntity: ps.toEntity || '未知',
      description: ps.description || '',
      chapter: chapterNumber,
    }));

    const openLoops: OpenLoop[] = (parsed.openLoops || []).map((ol: any) => ({
      description: ol.description || '',
      urgency: Math.min(10, Math.max(0, Number(ol.urgency) || 5)),
      createdChapter: chapterNumber,
    }));

    const result: EmotionLedgerResult = {
      wounds,
      boons,
      powerShifts,
      openLoops,
      emotionalBalance: 0,
      summary: { woundCount: 0, significantWounds: 0, boonCount: 0, powerShiftCount: 0, openLoopCount: 0, urgentLoops: 0 },
    };

    result.emotionalBalance = this.calcBalance(result);
    result.summary = this.buildSummary(result);
    return result;
  }

  private emptyResult(chapterNumber: number): EmotionLedgerResult {
    return {
      wounds: [],
      boons: [],
      powerShifts: [],
      openLoops: [],
      emotionalBalance: 0,
      summary: {
        woundCount: 0,
        significantWounds: 0,
        boonCount: 0,
        powerShiftCount: 0,
        openLoopCount: 0,
        urgentLoops: 0,
      },
    };
  }

  private calcBalance(ledger: { wounds: EmotionalWound[]; boons: EmotionalBoon[] }): number {
    const totalWound = ledger.wounds.reduce((sum, w) => sum + w.intensity, 0);
    const totalBoon = ledger.boons.reduce((sum, b) => sum + b.intensity, 0);
    return totalBoon - totalWound;
  }

  private buildSummary(ledger: EmotionLedgerResult): EmotionLedgerResult['summary'] {
    return {
      woundCount: ledger.wounds.length,
      significantWounds: ledger.wounds.filter((w) => w.intensity >= 5).length,
      boonCount: ledger.boons.length,
      powerShiftCount: ledger.powerShifts.length,
      openLoopCount: ledger.openLoops.length,
      urgentLoops: ledger.openLoops.filter((l) => l.urgency >= 7).length,
    };
  }
}
