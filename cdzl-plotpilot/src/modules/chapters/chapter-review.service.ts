import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Chapter } from './entities/chapter.entity';
import { Novel } from '../novels/entities/novel.entity';
import { Foreshadow } from '../planning/entities/foreshadow.entity';
import { Character } from '../bible/entities/character.entity';
import { WorldSetting } from '../bible/entities/world-setting.entity';

// ==================== 接口定义 ====================

export interface ChapterReview {
  overallScore: number;
  dimensions: {
    plot: number;
    character: number;
    pacing: number;
    dialogue: number;
    description: number;
    consistency: number;
    engagement: number;
  };
  strengths: string[];
  weaknesses: string[];
  suggestions: string[];
  passed: boolean;
}

export interface ConsistencyCheck {
  consistent: boolean;
  issues: Array<{
    type: 'character' | 'world' | 'timeline' | 'plot';
    description: string;
    severity: 'minor' | 'major' | 'critical';
  }>;
}

export interface RevisionSuggestion {
  type: 'rewrite' | 'expand' | 'condense' | 'restructure';
  target: string;
  suggestion: string;
  priority: 'low' | 'medium' | 'high';
}

const LLM_ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/llm/generate';

const REVIEW_SYSTEM_PROMPT = `你是一位资深的小说编辑。请评审以下章节，从多个维度打分并提供改进建议。

评审维度（每项 0-100）：
1. plot: 情节推进是否有力
2. character: 角色塑造是否鲜明
3. pacing: 节奏把控是否得当
4. dialogue: 对话是否自然
5. description: 描写是否生动
6. consistency: 与前文设定是否一致
7. engagement: 阅读吸引力

只返回 JSON：
{
  "overallScore": 75,
  "dimensions": {
    "plot": 70, "character": 80, "pacing": 65, "dialogue": 75, "description": 80, "consistency": 85, "engagement": 70
  },
  "strengths": ["优点1", "优点2"],
  "weaknesses": ["缺点1", "缺点2"],
  "suggestions": ["改进建议1", "改进建议2"]
}`;

const CONSISTENCY_SYSTEM_PROMPT = `你是一位小说一致性检查专家。请检查本章节是否与前文设定存在矛盾。

检查项：
1. 角色行为是否与其性格设定一致
2. 世界观设定是否前后一致
3. 时间线是否有矛盾
4. 情节是否与已建立的事实冲突

只返回 JSON：
{
  "consistent": true,
  "issues": [
    { "type": "character|world|timeline|plot", "description": "问题描述", "severity": "minor|major|critical" }
  ]
}`;

@Injectable()
export class ChapterReviewService {
  private readonly logger = new Logger(ChapterReviewService.name);

  constructor(
    @InjectRepository(Chapter)
    private readonly chapterRepo: Repository<Chapter>,
    @InjectRepository(Foreshadow)
    private readonly foreshadowRepo: Repository<Foreshadow>,
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
    @InjectRepository(WorldSetting)
    private readonly worldSettingRepo: Repository<WorldSetting>,
  ) {}

  /**
   * 综合评审章节
   */
  async reviewChapter(chapter: Chapter, novel: Novel): Promise<ChapterReview> {
    if (!chapter.content || chapter.content.trim().length === 0) {
      return this.getDefaultReview();
    }

    try {
      const context = await this.buildReviewContext(novel.id);
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: REVIEW_SYSTEM_PROMPT,
          userPrompt: JSON.stringify({
            chapter_title: chapter.title,
            chapter_number: chapter.number,
            content: chapter.content.substring(0, 6000),
            novel_context: context,
          }),
          temperature: 0.3,
          maxTokens: 1500,
        }),
      });

      if (!response.ok) throw new Error(`LLM responded ${response.status}`);

      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          overallScore: parsed.overallScore || 50,
          dimensions: {
            plot: parsed.dimensions?.plot || 50,
            character: parsed.dimensions?.character || 50,
            pacing: parsed.dimensions?.pacing || 50,
            dialogue: parsed.dimensions?.dialogue || 50,
            description: parsed.dimensions?.description || 50,
            consistency: parsed.dimensions?.consistency || 50,
            engagement: parsed.dimensions?.engagement || 50,
          },
          strengths: parsed.strengths || [],
          weaknesses: parsed.weaknesses || [],
          suggestions: parsed.suggestions || [],
          passed: (parsed.overallScore || 50) >= 60,
        };
      }
    } catch (err: any) {
      this.logger.warn(`Chapter review failed: ${err.message}`);
    }

    return this.getDefaultReview();
  }

  /**
   * 检查叙事一致性
   */
  async checkNarrativeConsistency(chapter: Chapter, novel: Novel): Promise<ConsistencyCheck> {
    if (!chapter.content || chapter.content.trim().length === 0) {
      return { consistent: true, issues: [] };
    }

    try {
      const context = await this.buildConsistencyContext(novel.id);
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: CONSISTENCY_SYSTEM_PROMPT,
          userPrompt: JSON.stringify({
            chapter_content: chapter.content.substring(0, 5000),
            context,
          }),
          temperature: 0.2,
          maxTokens: 1000,
        }),
      });

      if (!response.ok) throw new Error(`LLM responded ${response.status}`);

      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          consistent: parsed.consistent !== false,
          issues: parsed.issues || [],
        };
      }
    } catch (err: any) {
      this.logger.warn(`Consistency check failed: ${err.message}`);
    }

    return { consistent: true, issues: [] };
  }

  /**
   * 建议修改
   */
  async suggestRevisions(chapter: Chapter, review: ChapterReview): Promise<RevisionSuggestion[]> {
    const suggestions: RevisionSuggestion[] = [];

    if (review.dimensions.plot < 50) {
      suggestions.push({
        type: 'expand',
        target: `第${chapter.number}章 情节`,
        suggestion: '情节推进不足，建议增加关键事件或转折点',
        priority: 'high',
      });
    }

    if (review.dimensions.pacing < 50) {
      suggestions.push({
        type: 'restructure',
        target: `第${chapter.number}章 节奏`,
        suggestion: '节奏偏慢，建议压缩冗余段落或增加场景切换',
        priority: 'medium',
      });
    }

    if (review.dimensions.dialogue < 50) {
      suggestions.push({
        type: 'rewrite',
        target: `第${chapter.number}章 对话`,
        suggestion: '对话不够自然，建议加入更多口语化表达和潜台词',
        priority: 'medium',
      });
    }

    if (review.dimensions.consistency < 60) {
      suggestions.push({
        type: 'rewrite',
        target: `第${chapter.number}章 一致性`,
        suggestion: '存在与前文设定的矛盾，请检查角色行为和世界观一致性',
        priority: 'high',
      });
    }

    return suggestions;
  }

  // ==================== 私有方法 ====================

  private async buildReviewContext(novelId: string): Promise<string> {
    const characters = await this.characterRepo.find({
      where: { novelId },
      select: ['name', 'personality', 'status', 'role'],
    });
    const worldSettings = await this.worldSettingRepo.find({
      where: { novelId },
      take: 10,
      select: ['name', 'description'],
    });
    const activeForeshadows = await this.foreshadowRepo.find({
      where: { novelId, status: 'planted' },
      select: ['title', 'description'],
    });

    return JSON.stringify({
      characters: characters.map(c => ({ name: c.name, role: c.role, personality: c.personality })),
      worldSettings: worldSettings.map(w => ({ name: w.name, description: w.description })),
      activeForeshadows: activeForeshadows.map(f => ({ title: f.title, description: f.description })),
    });
  }

  private async buildConsistencyContext(novelId: string): Promise<string> {
    const characters = await this.characterRepo.find({
      where: { novelId },
      select: ['name', 'personality', 'background', 'role'],
    });
    const worldSettings = await this.worldSettingRepo.find({
      where: { novelId },
      select: ['name', 'description', 'rules'],
    });

    return JSON.stringify({
      characters: characters.map(c => ({
        name: c.name,
        personality: c.personality,
        background: c.background,
        role: c.role,
      })),
      worldSettings: worldSettings.map(w => ({
        name: w.name,
        description: w.description,
        rules: w.rules,
      })),
    });
  }

  private getDefaultReview(): ChapterReview {
    return {
      overallScore: 50,
      dimensions: { plot: 50, character: 50, pacing: 50, dialogue: 50, description: 50, consistency: 50, engagement: 50 },
      strengths: [],
      weaknesses: ['无法评审（内容为空或分析失败）'],
      suggestions: [],
      passed: false,
    };
  }
}
