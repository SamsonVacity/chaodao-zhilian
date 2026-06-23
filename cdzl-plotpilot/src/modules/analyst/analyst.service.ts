import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Novel } from '../novels/entities/novel.entity';
import { SubtextLedgerEntry } from './entities/subtext-ledger-entry.entity';
import { VoiceSample } from './entities/voice-sample.entity';
import { VoiceFingerprint } from './entities/voice-fingerprint.entity';
import { StyleScore } from './entities/style-score.entity';
import {
  CreateSubtextEntryDto, UpdateSubtextEntryDto,
  CreateVoiceSampleDto, ScoreChapterStyleDto,
} from './dto/create-analyst.dto';

function fetchWithTimeout(url: string, options: RequestInit, timeoutMs = 30000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

@Injectable()
export class AnalystService {
  private readonly logger = new Logger(AnalystService.name);

  constructor(
    @InjectRepository(SubtextLedgerEntry) private entryRepo: Repository<SubtextLedgerEntry>,
    @InjectRepository(VoiceSample) private sampleRepo: Repository<VoiceSample>,
    @InjectRepository(VoiceFingerprint) private fingerprintRepo: Repository<VoiceFingerprint>,
    @InjectRepository(StyleScore) private styleScoreRepo: Repository<StyleScore>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // ---- Foreshadow Ledger ----

  async createEntry(userId: string, dto: CreateSubtextEntryDto) {
    await this.checkNovel(dto.novelId);
    const entity = this.entryRepo.create({ ...dto, userId });
    return this.entryRepo.save(entity);
  }

  async listEntries(userId: string, novelId: string, status?: string) {
    const where: any = { novelId, userId };
    if (status) where.status = status;
    return this.entryRepo.find({ where, order: { chapter: 'ASC' } });
  }

  async getEntry(userId: string, novelId: string, entryId: string) {
    const entry = await this.entryRepo.findOneBy({ id: entryId, novelId, userId });
    if (!entry) throw new NotFoundException('Entry not found');
    return entry;
  }

  async updateEntry(userId: string, novelId: string, entryId: string, dto: UpdateSubtextEntryDto) {
    const entry = await this.getEntry(userId, novelId, entryId);
    Object.assign(entry, dto);
    return this.entryRepo.save(entry);
  }

  async deleteEntry(userId: string, novelId: string, entryId: string) {
    const entry = await this.getEntry(userId, novelId, entryId);
    await this.entryRepo.remove(entry);
    return { message: 'Entry deleted' };
  }

  // ---- Voice Samples ----

  async createVoiceSample(userId: string, dto: CreateVoiceSampleDto) {
    await this.checkNovel(dto.novelId);
    const entity = this.sampleRepo.create({ ...dto, userId });
    const saved = await this.sampleRepo.save(entity);

    // Update fingerprint stats
    await this.updateFingerprint(userId, dto.novelId);

    return saved;
  }

  async getVoiceFingerprint(userId: string, novelId: string, povCharacterId?: string) {
    const where: any = { novelId, userId };
    if (povCharacterId) where.povCharacterId = povCharacterId;
    const fp = await this.fingerprintRepo.findOneBy(where);
    if (!fp) {
      return {
        adjectiveDensity: 0, avgSentenceLength: 0,
        sentenceCount: 0, sampleCount: 0, lastUpdated: new Date().toISOString(),
      };
    }
    return fp;
  }

  async scoreChapterStyle(userId: string, dto: ScoreChapterStyleDto) {
    await this.checkNovel(dto.novelId);

    // Call LLM engine for style analysis
    let similarityScore = 0;
    let driftAlert = false;
    try {
      const resp = await fetchWithTimeout('http://127.0.0.1:18006/api/v1/engine/llm/generate-raw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: '你是一位文风分析专家。分析以下章节内容与之前文风的一致性。返回JSON: {similarityScore: 0-100, driftDetected: boolean, adjectiveDensity: number, avgSentenceLength: number, sentenceCount: number}',
          userPrompt: dto.content,
          temperature: 0.2,
          maxTokens: 500,
          responseFormat: 'json_object',
        }),
      });
      const data = await resp.json();
      const parsed = JSON.parse(data.text || '{}');
      similarityScore = parsed.similarityScore || 0;
      driftAlert = parsed.driftDetected || false;
    } catch (e) {
      this.logger.warn('LLM style scoring failed, using defaults');
    }

    const score = this.styleScoreRepo.create({
      novelId: dto.novelId,
      userId,
      chapterNumber: dto.chapterNumber,
      similarityScore,
      driftAlert,
      adjectiveDensity: 0,
      avgSentenceLength: 0,
      sentenceCount: dto.content.split(/[。！？.!?]/).length,
      computedAt: new Date(),
    });
    const saved = await this.styleScoreRepo.save(score);
    return saved;
  }

  async getDriftReport(userId: string, novelId: string) {
    const scores = await this.styleScoreRepo.find({
      where: { novelId, userId },
      order: { chapterNumber: 'ASC' },
    });
    const consecutiveDrifts = scores.reduce((acc, s, i) => {
      if (s.driftAlert) {
        if (i > 0 && scores[i - 1].driftAlert) return acc + 1;
        return 1;
      }
      return acc;
    }, 0);

    return {
      novelId,
      scores: scores.map(s => ({
        chapterNumber: s.chapterNumber,
        similarityScore: s.similarityScore,
        adjectiveDensity: s.adjectiveDensity,
        avgSentenceLength: s.avgSentenceLength,
        sentenceCount: s.sentenceCount,
        computedAt: s.computedAt?.toISOString() || '',
      })),
      driftAlert: consecutiveDrifts >= 2,
      alertThreshold: 0.7,
      alertConsecutive: 2,
    };
  }

  // ---- Narrative State ----

  async getEntityState(userId: string, novelId: string, entityId: string, chapter: number) {
    await this.checkNovel(novelId);
    // Call LLM engine for narrative state analysis
    try {
      const resp = await fetchWithTimeout('http://127.0.0.1:18006/api/v1/engine/llm/generate-raw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `你是一位叙事分析师。分析实体 ${entityId} 在小说 ${novelId} 第${chapter}章的状态。通过重放叙事事件计算实体状态。返回JSON包含实体的当前属性、关系、情感状态。`,
          userPrompt: `请分析实体 ${entityId} 在第${chapter}章时的叙事状态。`,
          temperature: 0.3,
          maxTokens: 1000,
          responseFormat: 'json_object',
        }),
      });
      const data = await resp.json();
      return { entityId, ...JSON.parse(data.text || '{}') };
    } catch (e) {
      this.logger.warn('Narrative state analysis failed');
      return { entityId, chapter, state: 'unavailable' };
    }
  }

  // ---- Private helpers ----

  private async updateFingerprint(userId: string, novelId: string) {
    const samples = await this.sampleRepo.findBy({ novelId, userId });
    if (samples.length === 0) return;

    let totalAdjDensity = 0, totalSentLen = 0, totalSentCount = 0;
    for (const s of samples) {
      const text = s.authorRefined;
      const sentences = text.split(/[。！？.!?]/).filter(Boolean);
      totalSentCount += sentences.length;
      totalSentLen += sentences.reduce((sum, sent) => sum + sent.length, 0) / Math.max(sentences.length, 1);
    }

    const avgAdjDensity = totalAdjDensity / samples.length;
    const avgSentLen = totalSentLen / samples.length;

    let fp = await this.fingerprintRepo.findOneBy({ novelId, userId });
    if (!fp) {
      fp = this.fingerprintRepo.create({ novelId, userId, adjectiveDensity: 0, avgSentenceLength: 0, sentenceCount: 0, sampleCount: 0 });
    }
    fp.adjectiveDensity = avgAdjDensity;
    fp.avgSentenceLength = avgSentLen;
    fp.sentenceCount = totalSentCount;
    fp.sampleCount = samples.length;
    fp.lastUpdated = new Date();
    await this.fingerprintRepo.save(fp);
  }
}
