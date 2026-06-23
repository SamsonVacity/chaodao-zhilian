import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Novel } from '../novels/entities/novel.entity';
import { ReaderFeedback } from './entities/reader-feedback.entity';
import { CreateReaderFeedbackDto } from './dto/create-reader-feedback.dto';

function fetchWithTimeout(url: string, options: RequestInit, timeoutMs = 30000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

const PERSONAS = ['hardcore', 'casual', 'nitpicker'];
const PERSONA_LABELS: Record<string, string> = {
  hardcore: '硬核粉丝', casual: '休闲读者', nitpicker: '挑刺党',
};

@Injectable()
export class ReaderService {
  private readonly logger = new Logger(ReaderService.name);

  constructor(
    @InjectRepository(ReaderFeedback) private feedbackRepo: Repository<ReaderFeedback>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  async simulateReaders(userId: string, dto: CreateReaderFeedbackDto) {
    await this.checkNovel(dto.novelId);
    const feedbacks: ReaderFeedback[] = [];

    for (const persona of PERSONAS) {
      try {
        const resp = await fetchWithTimeout('http://127.0.0.1:18006/api/v1/engine/llm/generate-raw', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemPrompt: `你是一位${PERSONA_LABELS[persona]}读者。阅读以下小说章节，给出四维度评分和反馈。
返回JSON: {
  "suspenseRetention": 0-100, "thrillScore": 0-100, "churnRisk": 0-100, "emotionalResonance": 0-100,
  "oneLineVerdict": "一句话总评", "highlights": ["亮点1","亮点2"], "painPoints": ["痛点1"],
  "suggestions": ["建议1"], "overallReadability": 0-100, "chapterHookStrength": "weak|medium|strong",
  "pacingVerdict": "节奏总评"
}`,
            userPrompt: `章节内容：\n${dto.chapterContent}\n\n${dto.chapterSummary ? `章节摘要：${dto.chapterSummary}` : ''}`,
            temperature: 0.7,
            maxTokens: 1000,
            responseFormat: 'json_object',
          }),
        });
        const data = await resp.json();
        const parsed = JSON.parse(data.text || '{}');

        const feedback = this.feedbackRepo.create({
          novelId: dto.novelId,
          userId,
          chapterNumber: dto.chapterNumber,
          persona,
          suspenseRetention: Math.min(100, Math.max(0, parsed.suspenseRetention || 50)),
          thrillScore: Math.min(100, Math.max(0, parsed.thrillScore || 50)),
          churnRisk: Math.min(100, Math.max(0, parsed.churnRisk || 30)),
          emotionalResonance: Math.min(100, Math.max(0, parsed.emotionalResonance || 50)),
          oneLineVerdict: parsed.oneLineVerdict || '',
          highlights: parsed.highlights || [],
          painPoints: parsed.painPoints || [],
          suggestions: parsed.suggestions || [],
          overallReadability: Math.min(100, Math.max(0, parsed.overallReadability || 50)),
          chapterHookStrength: parsed.chapterHookStrength || 'medium',
          pacingVerdict: parsed.pacingVerdict || '',
        });
        const saved = await this.feedbackRepo.save(feedback);
        feedbacks.push(saved);
      } catch (e) {
        this.logger.warn(`Reader simulation failed for persona ${persona}`);
      }
    }

    return feedbacks;
  }

  async listFeedbacks(userId: string, novelId: string, chapterNumber?: number) {
    const where: any = { userId, novelId };
    if (chapterNumber) where.chapterNumber = chapterNumber;
    return this.feedbackRepo.find({ where, order: { chapterNumber: 'DESC', createdAt: 'DESC' } });
  }
}
