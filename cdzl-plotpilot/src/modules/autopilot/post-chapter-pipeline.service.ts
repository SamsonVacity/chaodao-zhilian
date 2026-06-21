import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Chapter } from '../chapters/entities/chapter.entity';
import { Novel } from '../novels/entities/novel.entity';
import { ChapterSummary } from '../knowledge/entities/chapter-summary.entity';
import { Triple } from '../knowledge/entities/triple.entity';
import { Foreshadow } from '../planning/entities/foreshadow.entity';
import { Storyline } from '../planning/entities/storyline.entity';
import { Character } from '../bible/entities/character.entity';

// ==================== 接口定义 ====================

export interface PipelineEvent {
  subject: string;
  predicate: string;
  object: string;
}

export interface PipelineForeshadowItem {
  title: string;
  description: string;
  severity: string;
  status: 'planted' | 'revealed';
  relatedForeshadowId?: string;
}

export interface PipelineStorylineUpdate {
  storylineId: string;
  progress: number;
  note: string;
}

export interface PipelineCharacterUpdate {
  characterId: string;
  stateChange: string;
}

export interface PipelineResult {
  summary: string;
  events: PipelineEvent[];
  foreshadows: PipelineForeshadowItem[];
  storylineUpdates: PipelineStorylineUpdate[];
  tensionScore: number;
  characterUpdates: PipelineCharacterUpdate[];
}

const PIPELINE_SYSTEM_PROMPT = `你是一位专业的小说分析师。给定一个章节，请完成以下分析并返回 JSON。

只返回有效的 JSON，不要 markdown，不要解释。JSON 必须符合以下 TypeScript 模式：

{
  "summary": "章节的简洁摘要（中文 2-4 句）",
  "events": [
    { "subject": "主体", "predicate": "动作", "object": "客体" }
  ],
  "foreshadows": [
    {
      "title": "伏笔名称",
      "description": "伏笔描述",
      "severity": "minor|moderate|major|critical",
      "status": "planted|revealed",
      "relatedForeshadowId": null
    }
  ],
  "storylineUpdates": [
    {
      "storylineName": "故事线名称",
      "progress": 10,
      "note": "本故事线在本章的进展说明"
    }
  ],
  "tensionScore": 65,
  "characterUpdates": [
    {
      "characterName": "角色名",
      "stateChange": "角色在本章的状态变化描述"
    }
  ]
}`;

const LLM_ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/llm/generate';

@Injectable()
export class PostChapterPipelineService {
  private readonly logger = new Logger(PostChapterPipelineService.name);

  constructor(
    @InjectRepository(ChapterSummary)
    private readonly chapterSummaryRepo: Repository<ChapterSummary>,
    @InjectRepository(Triple)
    private readonly tripleRepo: Repository<Triple>,
    @InjectRepository(Foreshadow)
    private readonly foreshadowRepo: Repository<Foreshadow>,
    @InjectRepository(Storyline)
    private readonly storylineRepo: Repository<Storyline>,
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
  ) {}

  /**
   * 执行章后统一管线：
   * 一次 LLM 调用完成摘要+事件+伏笔+故事线+张力+角色更新
   */
  async execute(chapter: Chapter, novel: Novel): Promise<PipelineResult> {
    this.logger.log(`Executing post-chapter pipeline for chapter ${chapter.number}: "${chapter.title}"`);

    // 1. 调用 LLM 分析章节
    const analysisResult = await this.callLLMAnalysis(chapter, novel);

    // 2. 保存章节摘要
    await this.saveChapterSummary(chapter, novel.id, analysisResult.summary);

    // 3. 保存知识三元组
    await this.saveTriples(chapter.novelId, chapter.userId || novel.userId, analysisResult.events);

    // 4. 处理伏笔（新增+闭合）
    await this.processForeshadows(chapter, novel.id, chapter.userId || novel.userId, analysisResult.foreshadows);

    // 5. 更新故事线进度
    await this.updateStorylines(novel.id, analysisResult.storylineUpdates);

    // 6. 更新角色状态
    await this.updateCharacterStates(novel.id, analysisResult.characterUpdates);

    // 7. 更新章节张力评分
    chapter.tensionScore = analysisResult.tensionScore;
    this.logger.log(`Post-chapter pipeline completed. Tension: ${analysisResult.tensionScore}`);

    return analysisResult;
  }

  /**
   * 调用 LLM 引擎进行章节分析
   */
  private async callLLMAnalysis(chapter: Chapter, novel: Novel): Promise<PipelineResult> {
    const activeForeshadows = await this.foreshadowRepo.find({
      where: { novelId: novel.id, status: 'planted' },
      select: ['id', 'title', 'description', 'plantChapterId', 'plantChapterTitle'],
    });

    const storylines = await this.storylineRepo.find({
      where: { novelId: novel.id },
      select: ['id', 'title'],
    });

    const characters = await this.characterRepo.find({
      where: { novelId: novel.id },
      select: ['id', 'name', 'status', 'personality'],
    });

    const userPrompt = JSON.stringify({
      chapter_title: chapter.title,
      chapter_number: chapter.number,
      chapter_content: (chapter.content || '').substring(0, 8000),
      novel_premise: novel.premise || '',
      active_foreshadows: activeForeshadows.map(f => ({
        id: f.id,
        title: f.title,
        planted_in: f.plantChapterTitle,
      })),
      storylines: storylines.map(s => ({ id: s.id, name: s.title })),
      characters: characters.map(c => ({ id: c.id, name: c.name, current_status: c.status })),
    });

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: PIPELINE_SYSTEM_PROMPT,
          userPrompt,
          temperature: 0.3,
          maxTokens: 4000,
        }),
      });

      if (!response.ok) {
        throw new Error(`LLM engine responded with ${response.status}`);
      }

      const data = await response.json();
      const text = data.text || data.output || JSON.stringify(data);
      return this.parsePipelineResult(text);
    } catch (err: any) {
      this.logger.error(`LLM analysis failed: ${err.message}`);
      return this.getDefaultPipelineResult(chapter);
    }
  }

  /**
   * 解析 LLM 返回的 JSON 结果
   */
  private parsePipelineResult(raw: string): PipelineResult {
    try {
      // 尝试提取 JSON 块
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          summary: parsed.summary || '',
          events: Array.isArray(parsed.events) ? parsed.events : [],
          foreshadows: Array.isArray(parsed.foreshadows) ? parsed.foreshadows : [],
          storylineUpdates: Array.isArray(parsed.storylineUpdates) ? parsed.storylineUpdates : [],
          tensionScore: typeof parsed.tensionScore === 'number' ? parsed.tensionScore : 50,
          characterUpdates: Array.isArray(parsed.characterUpdates) ? parsed.characterUpdates : [],
        };
      }
    } catch (e) {
      this.logger.warn('Failed to parse LLM JSON, using default');
    }
    return this.getDefaultPipelineResult(null!);
  }

  private getDefaultPipelineResult(chapter?: Chapter): PipelineResult {
    return {
      summary: chapter ? `第${chapter.number}章：${chapter.title}` : '章节分析不可用',
      events: [],
      foreshadows: [],
      storylineUpdates: [],
      tensionScore: 50,
      characterUpdates: [],
    };
  }

  /**
   * 保存章节摘要到 ChapterSummary 表
   */
  private async saveChapterSummary(chapter: Chapter, novelId: string, summary: string): Promise<void> {
    const existing = await this.chapterSummaryRepo.findOneBy({ chapterId: chapter.id });
    if (existing) {
      existing.summary = summary;
      await this.chapterSummaryRepo.save(existing);
    } else {
      await this.chapterSummaryRepo.save(this.chapterSummaryRepo.create({
        novelId,
        chapterId: chapter.id,
        chapterTitle: chapter.title,
        chapterNumber: chapter.number,
        summary,
      }));
    }
  }

  /**
   * 保存知识三元组
   */
  private async saveTriples(novelId: string, userId: string, events: PipelineEvent[]): Promise<void> {
    for (const event of events) {
      if (!event.subject || !event.predicate || !event.object) continue;
      await this.tripleRepo.save(this.tripleRepo.create({
        novelId,
        userId,
        subject: event.subject,
        predicate: event.predicate,
        object: event.object,
        source: 'post_chapter_pipeline',
      }));
    }
  }

  /**
   * 处理伏笔：新埋设的伏笔存入，揭示的伏笔自动闭合
   */
  private async processForeshadows(
    chapter: Chapter,
    novelId: string,
    userId: string,
    items: PipelineForeshadowItem[],
  ): Promise<void> {
    const activeForeshadows = await this.foreshadowRepo.find({
      where: { novelId, status: 'planted' },
    });

    for (const item of items) {
      if (item.status === 'planted') {
        // 新伏笔
        await this.foreshadowRepo.save(this.foreshadowRepo.create({
          novelId,
          userId,
          title: item.title,
          description: item.description,
          plantChapterId: chapter.id,
          plantChapterTitle: chapter.title,
          severity: item.severity || 'minor',
          status: 'planted',
        }));
      } else if (item.status === 'revealed') {
        // 尝试匹配已存在的伏笔
        const match = activeForeshadows.find(f =>
          f.title.toLowerCase().includes(item.title.toLowerCase()) ||
          item.title.toLowerCase().includes(f.title.toLowerCase()),
        );
        if (match) {
          match.status = 'revealed';
          match.revealChapterId = chapter.id;
          match.revealChapterTitle = chapter.title;
          await this.foreshadowRepo.save(match);
        }
      }
    }
  }

  /**
   * 更新故事线进度
   */
  private async updateStorylines(
    novelId: string,
    updates: PipelineStorylineUpdate[],
  ): Promise<void> {
    if (!updates || updates.length === 0) return;

    const storylines = await this.storylineRepo.find({ where: { novelId } });
    for (const update of updates) {
      const match = storylines.find(s =>
        s.title.toLowerCase().includes(update.storylineName?.toLowerCase() || ''),
      );
      if (match) {
        // 渐进式更新进度
        match.progress = Math.min(100, (match.progress || 0) + (update.progress || 0));
        await this.storylineRepo.save(match);
      }
    }
  }

  /**
   * 更新角色状态
   */
  private async updateCharacterStates(
    novelId: string,
    updates: PipelineCharacterUpdate[],
  ): Promise<void> {
    if (!updates || updates.length === 0) return;

    const characters = await this.characterRepo.find({ where: { novelId } });
    for (const update of updates) {
      const match = characters.find(c =>
        c.name.toLowerCase().includes(update.characterName?.toLowerCase() || ''),
      );
      if (match && update.stateChange) {
        match.status = 'active';
        // 追加状态变化到 arc 字段
        match.arc = (match.arc || '') + `\n[第${update.characterName}] ${update.stateChange}`;
        await this.characterRepo.save(match);
      }
    }
  }
}
