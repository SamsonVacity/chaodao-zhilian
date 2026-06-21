import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Chapter } from '../chapters/entities/chapter.entity';
import { Novel } from '../novels/entities/novel.entity';

// ==================== 接口定义 ====================

export interface TensionPoint {
  chapterNumber: number;
  chapterTitle: string;
  score: number;
  timestamp: Date;
}

export interface TensionAnomaly {
  chapterNumber: number;
  type: 'decline' | 'flatline' | 'volatility';
  severity: 'warning' | 'critical';
  message: string;
}

export interface TensionStats {
  average: number;
  max: number;
  min: number;
  trend: 'rising' | 'falling' | 'stable';
  chapters: TensionPoint[];
  anomalies: TensionAnomaly[];
}

const LLM_ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/llm/generate';

const TENSION_SYSTEM_PROMPT = `你是一位专业的文学评论家。请评估以下小说章节的张力水平。

张力评估维度：
1. 冲突强度：角色间的冲突有多激烈（0-100）
2. 悬念程度：未解之谜和期待感（0-100）
3. 情感冲击：情感起伏和共鸣（0-100）
4. 节奏感：叙事节奏的紧凑程度（0-100）
5. 转折/惊喜：情节转折的意外性（0-100）

只返回 JSON：
{
  "conflictIntensity": 70,
  "suspenseLevel": 65,
  "emotionalImpact": 80,
  "pacing": 60,
  "twistSurprise": 30,
  "overallScore": 65,
  "analysis": "简要分析（中文 1-2 句）"
}`;

@Injectable()
export class TensionCardiogramService {
  private readonly logger = new Logger(TensionCardiogramService.name);

  constructor(
    @InjectRepository(Chapter)
    private readonly chapterRepo: Repository<Chapter>,
    @InjectRepository(Novel)
    private readonly novelRepo: Repository<Novel>,
  ) {}

  /**
   * 获取小说的张力曲线数据
   */
  async getTensionCurve(novelId: string): Promise<TensionPoint[]> {
    const chapters = await this.chapterRepo.find({
      where: { novelId },
      order: { number: 'ASC' },
      select: ['id', 'number', 'title', 'tensionScore', 'updatedAt'],
    });

    return chapters.map(ch => ({
      chapterNumber: ch.number,
      chapterTitle: ch.title,
      score: ch.tensionScore,
      timestamp: ch.updatedAt,
    }));
  }

  /**
   * 计算当前章节的张力评分（0-100）
   * 如果章节已有 tensionScore 且 content 未变化则直接返回
   */
  async calculateTension(chapter: Chapter, novel: Novel): Promise<number> {
    if (!chapter.content || chapter.content.trim().length === 0) {
      return 50;
    }

    try {
      const userPrompt = JSON.stringify({
        novel_title: novel.title,
        chapter_title: chapter.title,
        chapter_number: chapter.number,
        content: chapter.content.substring(0, 6000),
      });

      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: TENSION_SYSTEM_PROMPT,
          userPrompt,
          temperature: 0.2,
          maxTokens: 500,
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
        const score = Math.max(0, Math.min(100, Math.round(parsed.overallScore || 50)));
        chapter.tensionScore = score;
        await this.chapterRepo.save(chapter);
        return score;
      }
    } catch (err: any) {
      this.logger.warn(`Tension calculation failed for chapter ${chapter.number}: ${err.message}`);
    }

    return chapter.tensionScore || 50;
  }

  /**
   * 检测张力异常（连续下降、波动过大等）
   */
  async detectAnomalies(novelId: string): Promise<TensionAnomaly[]> {
    const chapters = await this.chapterRepo.find({
      where: { novelId },
      order: { number: 'ASC' },
      select: ['id', 'number', 'title', 'tensionScore'],
    });

    if (chapters.length < 3) return [];

    const anomalies: TensionAnomaly[] = [];
    const scores = chapters.map(c => c.tensionScore);

    // 检测连续下降
    let consecutiveDecline = 0;
    for (let i = 1; i < scores.length; i++) {
      if (scores[i] < scores[i - 1] - 5) {
        consecutiveDecline++;
      } else {
        consecutiveDecline = 0;
      }

      if (consecutiveDecline >= 3) {
        anomalies.push({
          chapterNumber: chapters[i].number,
          type: 'decline',
          severity: consecutiveDecline >= 5 ? 'critical' : 'warning',
          message: `连续 ${consecutiveDecline} 章张力下降（${chapters[i - consecutiveDecline + 1].number}-${chapters[i].number}），建议增加冲突或转折`,
        });
      }
    }

    // 检测平坦期（连续多章张力过低）
    let flatlineCount = 0;
    for (let i = 0; i < scores.length; i++) {
      if (scores[i] < 30) {
        flatlineCount++;
      } else {
        flatlineCount = 0;
      }
      if (flatlineCount >= 3) {
        anomalies.push({
          chapterNumber: chapters[i].number,
          type: 'flatline',
          severity: 'warning',
          message: `第 ${chapters[i].number} 章开始连续 ${flatlineCount} 章张力过低（<30），建议增加戏剧冲突`,
        });
      }
    }

    // 检测剧烈波动
    for (let i = 1; i < scores.length; i++) {
      const diff = Math.abs(scores[i] - scores[i - 1]);
      if (diff > 40) {
        anomalies.push({
          chapterNumber: chapters[i].number,
          type: 'volatility',
          severity: 'warning',
          message: `第 ${chapters[i].number} 章张力波动过大（${scores[i - 1]} → ${scores[i]}），节奏可能不协调`,
        });
      }
    }

    return anomalies;
  }

  /**
   * 获取张力统计
   */
  async getTensionStats(novelId: string): Promise<TensionStats> {
    const chapters = await this.getTensionCurve(novelId);
    const anomalies = await this.detectAnomalies(novelId);

    if (chapters.length === 0) {
      return {
        average: 0,
        max: 0,
        min: 0,
        trend: 'stable',
        chapters: [],
        anomalies: [],
      };
    }

    const scores = chapters.map(c => c.score);
    const average = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    const max = Math.max(...scores);
    const min = Math.min(...scores);

    // 趋势判断（比较前 30% 和后 30% 的平均值）
    let trend: 'rising' | 'falling' | 'stable' = 'stable';
    if (scores.length >= 4) {
      const third = Math.floor(scores.length / 3);
      const firstAvg = scores.slice(0, third).reduce((a, b) => a + b, 0) / third;
      const lastAvg = scores.slice(-third).reduce((a, b) => a + b, 0) / third;
      if (lastAvg > firstAvg + 5) trend = 'rising';
      else if (lastAvg < firstAvg - 5) trend = 'falling';
    }

    return { average, max, min, trend, chapters, anomalies };
  }
}
