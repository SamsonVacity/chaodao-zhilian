/**
 * ContinuityLedgerService — 连续性台账
 *
 * 对标原始 PlotPilot-4.6.0:
 *   - engine/application/blueprint/services/chapter_continuity_ledger.py (11.21KB)
 *   - engine/pipeline/base.py 步骤2 (prepare_chapter_plan) 中的 continuity_context
 *
 * 追踪：
 *   - recent_events        最近 N 章的关键事件
 *   - previous_ending      上一章结尾状态（承诺了什么）
 *   - previous_handoff     上一章的桥接信息
 *   - unresolved_threads   未完成的线索
 *   - current_location     当前地理位置
 *   - character_state      主要角色当前状态
 *
 * 产出 planning_context 文本，注入到生成 prompt 中，
 * 让 LLM 知道"上一章结尾承诺了什么"、"当前位置在哪"、"哪些线索未完成"。
 */

import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Chapter } from '../chapters/entities/chapter.entity';
import { ChapterSummary } from '../knowledge/entities/chapter-summary.entity';
import { Foreshadow } from '../planning/entities/foreshadow.entity';
import { Storyline } from '../planning/entities/storyline.entity';
import { Character } from '../bible/entities/character.entity';
import { Novel } from '../novels/entities/novel.entity';

export interface ContinuityLedger {
  /** 前N章关键事件摘要 */
  recentEvents: string[];
  /** 上一章结尾段落（最后500字） */
  previousEnding: string;
  /** 上一章的桥接信息 */
  previousHandoff: string;
  /** 当前未完成的故事线 */
  unresolvedThreads: string[];
  /** 当前地理位置 */
  currentLocation: string;
  /** 主要角色当前状态 */
  characterStates: Array<{ name: string; status: string; lastKnownAction: string }>;
  /** 最近N章的章节号范围 */
  chapterRange: { from: number; to: number };
}

const LLM_ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/llm/generate';

@Injectable()
export class ContinuityLedgerService {
  private readonly logger = new Logger(ContinuityLedgerService.name);

  constructor(
    @InjectRepository(Chapter)
    private readonly chapterRepo: Repository<Chapter>,
    @InjectRepository(ChapterSummary)
    private readonly summaryRepo: Repository<ChapterSummary>,
    @InjectRepository(Foreshadow)
    private readonly foreshadowRepo: Repository<Foreshadow>,
    @InjectRepository(Storyline)
    private readonly storylineRepo: Repository<Storyline>,
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
  ) {}

  /**
   * 构建连续性台账。
   *
   * @param novelId 小说ID
   * @param chapterNumber 即将生成的章节号
   * @param lookback 回溯章节数（默认5）
   */
  async buildLedger(
    novelId: string,
    chapterNumber: number,
    lookback: number = 5,
  ): Promise<ContinuityLedger> {
    // 1. 获取最近N章
    const recentChapters = await this.chapterRepo.find({
      where: { novelId },
      order: { number: 'DESC' },
      take: lookback + 1,
      select: ['id', 'number', 'title', 'content'],
    });

    // 2. 获取最近N章的摘要
    const recentSummaries = await this.summaryRepo.find({
      where: { novelId },
      order: { chapterNumber: 'DESC' },
      take: lookback,
    });

    // 3. 获取未闭合的伏笔（未完成线索）
    const unresolvedForeshadows = await this.foreshadowRepo.find({
      where: { novelId, status: 'planted' },
      select: ['title', 'description', 'severity'],
    });

    // 4. 获取进行中的故事线
    const activeStorylines = await this.storylineRepo.find({
      where: { novelId },
      select: ['title', 'progress', 'status'],
    });

    // 5. 获取角色状态
    const characters = await this.characterRepo.find({
      where: { novelId },
      select: ['name', 'status', 'role'],
    });

    // 组装台账
    const sortedChapters = recentChapters.sort((a, b) => a.number - b.number);

    // 最近事件：从摘要中提取
    const recentEvents = recentSummaries
      .sort((a, b) => a.chapterNumber - b.chapterNumber)
      .map((s) => `第${s.chapterNumber}章：${s.summary}`);

    // 上一章结尾（最后500字）
    const prevChapter = sortedChapters.find((c) => c.number === chapterNumber - 1);
    const previousEnding = prevChapter?.content
      ? prevChapter.content.slice(-500)
      : '第一章';

    // 未完成线索
    const unresolvedThreads = [
      ...unresolvedForeshadows.map(
        (f) => `[${f.severity}] 伏笔：${f.title} — ${f.description}`,
      ),
      ...activeStorylines
        .filter((s) => (s.progress || 0) < 100)
        .map((s) => `故事线 [${s.progress || 0}%]：${s.title}`),
    ];

    // 角色状态
    const characterStates = characters.map((c) => ({
      name: c.name,
      status: c.status || '未知',
      lastKnownAction: `${c.role || '角色'} - ${c.status || '状态未知'}`,
    }));

    // 章节范围
    const chapterRange = {
      from: sortedChapters.length > 0 ? sortedChapters[0].number : 1,
      to: sortedChapters.length > 0
        ? sortedChapters[sortedChapters.length - 1].number
        : chapterNumber - 1,
    };

    return {
      recentEvents,
      previousEnding,
      previousHandoff: previousEnding
        ? `上一章结尾（第${chapterNumber - 1}章）：${previousEnding.substring(0, 200)}...`
        : '暂无前章',
      unresolvedThreads,
      currentLocation: this.extractLocation(prevChapter?.content || ''),
      characterStates,
      chapterRange,
    };
  }

  /**
   * 将台账格式化为 LLM prompt 可用的规划上下文
   */
  ledgerToPlanningContext(ledger: ContinuityLedger): string {
    const parts: string[] = [];

    parts.push('【连续性台账 — 写前规划上下文】');
    parts.push(`章节范围：第${ledger.chapterRange.from}章 ~ 第${ledger.chapterRange.to}章`);

    if (ledger.recentEvents.length > 0) {
      parts.push('\n【近期关键事件】');
      ledger.recentEvents.forEach((e) => parts.push(`  - ${e}`));
    }

    if (ledger.previousHandoff) {
      parts.push(`\n【前章桥接】\n  ${ledger.previousHandoff}`);
    }

    if (ledger.previousEnding) {
      parts.push(`\n【前章结尾承诺】\n  前章结尾文本：${ledger.previousEnding.substring(0, 300)}`);
    }

    if (ledger.currentLocation) {
      parts.push(`\n【当前位置】\n  ${ledger.currentLocation}`);
    }

    if (ledger.unresolvedThreads.length > 0) {
      parts.push(`\n【未完成线索】(${ledger.unresolvedThreads.length}条)`);
      ledger.unresolvedThreads.forEach((t) => parts.push(`  - ${t}`));
    }

    if (ledger.characterStates.length > 0) {
      parts.push(`\n【角色状态快照】`);
      ledger.characterStates.forEach((c) =>
        parts.push(`  - ${c.name}：${c.status} (${c.lastKnownAction})`),
      );
    }

    return parts.join('\n');
  }

  /**
   * 尝试通过 LLM 从章节内容提取当前位置
   */
  private extractLocation(content: string): string {
    if (!content || content.length < 100) return '未知';

    // 规则兜底：匹配常见地点模式
    const locationPatterns = [
      /在([\u4e00-\u9fa5]{2,8}(?:城|镇|村|店|楼|殿|阁|府|院|室|厅|山|谷|林|河|海|岛|塔|堡|宫|庙|寺|观|庄|园|街|巷|路|桥))[,，。]/,
      /([\u4e00-\u9fa5]{2,8}(?:城|镇|村|店|楼|殿|阁|府|院|室|厅))[里内中]/,
      /来到[了]?([\u4e00-\u9fa5]{2,8}(?:城|镇|村|店|楼|殿|阁|府|院|室|厅|山|谷|林|河|海|岛|塔|堡|宫|庙|寺|观|庄|园))/,
    ];

    for (const pattern of locationPatterns) {
      const match = content.match(pattern);
      if (match) return match[1];
    }

    return '未知地点';
  }

  /**
   * 通过 LLM 深度提取连续性上下文（可选增强）
   */
  async extractContinuityContext(
    ledger: ContinuityLedger,
    novelPremise: string,
  ): Promise<string> {
    const prompt = `根据以下连续性台账，为下一章的生成提供规划指导：

【台账】
${this.ledgerToPlanningContext(ledger)}

【小说前提】
${novelPremise}

请分析：
1. 下一章应该承接哪些未完成的线索？
2. 角色之间的动态关系应该如何发展？
3. 是否有需要立即解决或推进的紧迫事件？
4. 与前一章的结尾如何无缝衔接？

只返回中文分析，不要 JSON。`;

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userPrompt: prompt,
          temperature: 0.3,
          maxTokens: 800,
        }),
      });

      if (!response.ok) throw new Error(`LLM responded ${response.status}`);
      const data = await response.json();
      return (data.text || data.output || '').trim();
    } catch (err: any) {
      this.logger.warn(`Continuity context extraction failed: ${err.message}`);
      return this.ledgerToPlanningContext(ledger);
    }
  }
}
