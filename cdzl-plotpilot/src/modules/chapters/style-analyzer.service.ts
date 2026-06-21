import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Chapter } from './entities/chapter.entity';
import { Novel } from '../novels/entities/novel.entity';

// ==================== 接口定义 ====================

export interface StyleProfile {
  avgSentenceLength: number;
  avgParagraphLength: number;
  vocabularyRichness: number;
  dialogueRatio: number;
  descriptionRatio: number;
  sentimentTone: string;
  pacing: string;
  commonPhrases: string[];
}

export interface StyleDriftResult {
  driftDetected: boolean;
  driftScore: number;
  driftedDimensions: string[];
  suggestions: string[];
}

export interface StyleReport {
  baseline: StyleProfile;
  chapters: Array<{
    chapterNumber: number;
    driftScore: number;
    hasDrift: boolean;
  }>;
  overallDrift: number;
  trend: 'stable' | 'diverging' | 'converging';
}

const LLM_ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/llm/generate';

const STYLE_ANALYSIS_PROMPT = `你是一位文学风格分析师。请分析以下小说章节的风格特征。

只返回 JSON：
{
  "avgSentenceLength": 25,
  "avgParagraphLength": 120,
  "vocabularyRichness": 75,
  "dialogueRatio": 35,
  "descriptionRatio": 40,
  "sentimentTone": "dark|light|neutral|melancholic|humorous|tense",
  "pacing": "slow|moderate|fast|varied",
  "commonPhrases": ["短语1", "短语2"],
  "writingStyle": "简洁|华丽|口语化|文学性|混合"
}`;

const STYLE_DRIFT_PROMPT = `你是一位文学风格分析师。请比较新章节的风格与基线风格。

只返回 JSON：
{
  "driftDetected": true,
  "driftScore": 35,
  "driftedDimensions": ["sentenceLength", "dialogueRatio"],
  "suggestions": ["建议增加对话比例", "建议缩短句子长度"]
}`;

@Injectable()
export class StyleAnalyzerService {
  private readonly logger = new Logger(StyleAnalyzerService.name);

  constructor(
    @InjectRepository(Chapter)
    private readonly chapterRepo: Repository<Chapter>,
    @InjectRepository(Novel)
    private readonly novelRepo: Repository<Novel>,
  ) {}

  /**
   * 建立小说的风格基线（从前 3 章提取）
   */
  async buildStyleBaseline(novelId: string): Promise<StyleProfile> {
    const chapters = await this.chapterRepo.find({
      where: { novelId },
      order: { number: 'ASC' },
      take: 3,
      select: ['id', 'number', 'title', 'content'],
    });

    if (chapters.length === 0) {
      return this.getDefaultProfile();
    }

    const combinedContent = chapters
      .map(c => c.content || '')
      .join('\n\n')
      .substring(0, 8000);

    return this.analyzeStyleInternal(combinedContent);
  }

  /**
   * 分析章节风格
   */
  async analyzeChapterStyle(chapter: Chapter): Promise<StyleProfile> {
    if (!chapter.content || chapter.content.trim().length === 0) {
      return this.getDefaultProfile();
    }
    return this.analyzeStyleInternal(chapter.content.substring(0, 6000));
  }

  /**
   * 检测风格漂移
   */
  async detectStyleDrift(chapter: Chapter, baseline: StyleProfile): Promise<StyleDriftResult> {
    if (!chapter.content || chapter.content.trim().length === 0) {
      return { driftDetected: false, driftScore: 0, driftedDimensions: [], suggestions: [] };
    }

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: STYLE_DRIFT_PROMPT,
          userPrompt: JSON.stringify({
            baseline,
            chapter_content: chapter.content.substring(0, 5000),
          }),
          temperature: 0.2,
          maxTokens: 800,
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
        return {
          driftDetected: parsed.driftDetected || false,
          driftScore: parsed.driftScore || 0,
          driftedDimensions: parsed.driftedDimensions || [],
          suggestions: parsed.suggestions || [],
        };
      }
    } catch (err: any) {
      this.logger.warn(`Style drift detection failed: ${err.message}`);
    }

    // 降级：基于简单统计的漂移检测
    return this.simpleDriftDetection(chapter, baseline);
  }

  /**
   * 获取风格一致性报告
   */
  async getStyleReport(novelId: string): Promise<StyleReport> {
    const baseline = await this.buildStyleBaseline(novelId);
    const chapters = await this.chapterRepo.find({
      where: { novelId },
      order: { number: 'ASC' },
      select: ['id', 'number', 'content'],
    });

    const chapterResults = await Promise.all(
      chapters.map(async (ch) => {
        const drift = await this.detectStyleDrift(ch as Chapter, baseline);
        return {
          chapterNumber: ch.number,
          driftScore: drift.driftScore,
          hasDrift: drift.driftDetected,
        };
      }),
    );

    const overallDrift = chapterResults.length > 0
      ? Math.round(chapterResults.reduce((sum, c) => sum + c.driftScore, 0) / chapterResults.length)
      : 0;

    let trend: 'stable' | 'diverging' | 'converging' = 'stable';
    if (chapterResults.length >= 4) {
      const half = Math.floor(chapterResults.length / 2);
      const firstHalfAvg = chapterResults.slice(0, half).reduce((s, c) => s + c.driftScore, 0) / half;
      const secondHalfAvg = chapterResults.slice(half).reduce((s, c) => s + c.driftScore, 0) / (chapterResults.length - half);
      if (secondHalfAvg > firstHalfAvg + 5) trend = 'diverging';
      else if (secondHalfAvg < firstHalfAvg - 5) trend = 'converging';
    }

    return { baseline, chapters: chapterResults, overallDrift, trend };
  }

  // ==================== 私有方法 ====================

  private async analyzeStyleInternal(content: string): Promise<StyleProfile> {
    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: STYLE_ANALYSIS_PROMPT,
          userPrompt: content,
          temperature: 0.2,
          maxTokens: 800,
        }),
      });

      if (!response.ok) throw new Error(`LLM responded ${response.status}`);

      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          avgSentenceLength: parsed.avgSentenceLength || 20,
          avgParagraphLength: parsed.avgParagraphLength || 100,
          vocabularyRichness: parsed.vocabularyRichness || 60,
          dialogueRatio: parsed.dialogueRatio || 30,
          descriptionRatio: parsed.descriptionRatio || 40,
          sentimentTone: parsed.sentimentTone || 'neutral',
          pacing: parsed.pacing || 'moderate',
          commonPhrases: parsed.commonPhrases || [],
        };
      }
    } catch (err: any) {
      this.logger.warn(`Style analysis failed: ${err.message}`);
    }

    // 降级：本地统计
    return this.localStyleAnalysis(content);
  }

  /**
   * 简单漂移检测（不依赖 LLM）
   */
  private simpleDriftDetection(chapter: Chapter, baseline: StyleProfile): StyleDriftResult {
    if (!chapter.content) {
      return { driftDetected: false, driftScore: 0, driftedDimensions: [], suggestions: [] };
    }

    const content = chapter.content;
    const sentences = content.split(/[。！？.!?]/).filter(Boolean);
    const avgSentenceLen = sentences.length > 0
      ? sentences.reduce((s, sent) => s + sent.length, 0) / sentences.length
      : 0;

    const driftDimensions: string[] = [];
    let driftScore = 0;

    if (Math.abs(avgSentenceLen - baseline.avgSentenceLength) > 15) {
      driftDimensions.push('sentenceLength');
      driftScore += 30;
    }

    const dialogueLines = content.match(/["""].*?["""]|「.*?」|'.*?'/g) || [];
    const dialogueRatio = content.length > 0
      ? (dialogueLines.join('').length / content.length) * 100
      : 0;

    if (Math.abs(dialogueRatio - baseline.dialogueRatio) > 20) {
      driftDimensions.push('dialogueRatio');
      driftScore += 25;
    }

    const paragraphs = content.split(/\n\n+/).filter(Boolean);
    const avgParagraphLen = paragraphs.length > 0
      ? paragraphs.reduce((s, p) => s + p.length, 0) / paragraphs.length
      : 0;

    if (Math.abs(avgParagraphLen - baseline.avgParagraphLength) > 50) {
      driftDimensions.push('paragraphLength');
      driftScore += 20;
    }

    const suggestions: string[] = [];
    if (driftDimensions.includes('sentenceLength')) {
      suggestions.push(avgSentenceLen > baseline.avgSentenceLength
        ? '句子偏长，建议适当缩短以保持节奏一致'
        : '句子偏短，建议增加细节描写');
    }
    if (driftDimensions.includes('dialogueRatio')) {
      suggestions.push(dialogueRatio > baseline.dialogueRatio
        ? '对话占比偏高，建议增加叙述性描写'
        : '对话占比偏低，建议增加人物互动');
    }

    return {
      driftDetected: driftScore > 30,
      driftScore,
      driftedDimensions: driftDimensions,
      suggestions,
    };
  }

  /**
   * 本地风格分析（不依赖 LLM 的纯统计方法）
   */
  private localStyleAnalysis(content: string): StyleProfile {
    const sentences = content.split(/[。！？.!?]/).filter(Boolean);
    const avgSentenceLen = sentences.length > 0
      ? Math.round(sentences.reduce((s, sent) => s + sent.length, 0) / sentences.length)
      : 20;

    const paragraphs = content.split(/\n\n+/).filter(Boolean);
    const avgParagraphLen = paragraphs.length > 0
      ? Math.round(paragraphs.reduce((s, p) => s + p.length, 0) / paragraphs.length)
      : 100;

    const words = content.replace(/[^\u4e00-\u9fa5a-zA-Z]/g, ' ').split(/\s+/).filter(Boolean);
    const uniqueWords = new Set(words);
    const vocabRichness = words.length > 0
      ? Math.round((uniqueWords.size / words.length) * 100)
      : 60;

    const dialogueMatches = content.match(/["""].*?["""]|「.*?」|'.*?'/g) || [];
    const dialogueRatio = content.length > 0
      ? Math.round((dialogueMatches.join('').length / content.length) * 100)
      : 30;

    return {
      avgSentenceLength: avgSentenceLen,
      avgParagraphLength: avgParagraphLen,
      vocabularyRichness: vocabRichness,
      dialogueRatio,
      descriptionRatio: 100 - dialogueRatio - 20,
      sentimentTone: 'neutral',
      pacing: 'moderate',
      commonPhrases: [],
    };
  }

  private getDefaultProfile(): StyleProfile {
    return {
      avgSentenceLength: 25,
      avgParagraphLength: 120,
      vocabularyRichness: 65,
      dialogueRatio: 35,
      descriptionRatio: 40,
      sentimentTone: 'neutral',
      pacing: 'moderate',
      commonPhrases: [],
    };
  }
}
