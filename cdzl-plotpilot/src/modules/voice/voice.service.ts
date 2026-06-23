import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Novel } from '../novels/entities/novel.entity';
import { VoiceSample } from './entities/voice-sample.entity';
import { VoiceFingerprint } from './entities/voice-fingerprint.entity';
import { StyleDrift } from './entities/style-drift.entity';
import { CreateSampleDto } from './dto/create-sample.dto';
import { GenerateFingerprintDto } from './dto/generate-fingerprint.dto';
import { ScoreDriftDto } from './dto/score-drift.dto';

/** Fingerprint metrics that the engine should compute */
const FINGERPRINT_METRICS = [
  'avg_sentence_length',
  'vocab_diversity',
  'dialogue_ratio',
  'avg_paragraph_length',
  'adverb_frequency',
  'passive_voice_ratio',
  'sentiment_variance',
];

@Injectable()
export class VoiceService {
  private readonly logger = new Logger(VoiceService.name);

  constructor(
    @InjectRepository(VoiceSample)
    private readonly sampleRepo: Repository<VoiceSample>,
    @InjectRepository(VoiceFingerprint)
    private readonly fingerprintRepo: Repository<VoiceFingerprint>,
    @InjectRepository(StyleDrift)
    private readonly driftRepo: Repository<StyleDrift>,
    @InjectRepository(Novel)
    private readonly novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string): Promise<Novel> {
    const novel = await this.novelRepo.findOneBy({ id: novelId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // ======================== Voice Samples ========================

  async listSamples(userId: string, novelId: string): Promise<VoiceSample[]> {
    await this.checkNovel(novelId);
    return this.sampleRepo.find({
      where: { novelId, userId },
      order: { createdAt: 'DESC' },
    });
  }

  async createSample(
    userId: string,
    novelId: string,
    dto: CreateSampleDto,
  ): Promise<VoiceSample> {
    await this.checkNovel(novelId);

    const sample = this.sampleRepo.create({
      novelId,
      userId,
      title: dto.title,
      content: dto.content,
      sourceType: dto.sourceType || 'manual',
      author: dto.author || null,
      tags: dto.tags || null,
    });

    return this.sampleRepo.save(sample);
  }

  async deleteSample(userId: string, novelId: string, sampleId: string): Promise<{ deleted: boolean }> {
    await this.checkNovel(novelId);

    const sample = await this.sampleRepo.findOne({
      where: { id: sampleId, novelId, userId },
    });

    if (!sample) {
      throw new NotFoundException('Voice sample not found');
    }

    await this.sampleRepo.remove(sample);
    return { deleted: true };
  }

  // ======================== Voice Fingerprint ========================

  async getLatestFingerprint(
    userId: string,
    novelId: string,
  ): Promise<VoiceFingerprint | null> {
    await this.checkNovel(novelId);
    return this.fingerprintRepo.findOne({
      where: { novelId, userId },
      order: { generatedAt: 'DESC' },
    });
  }

  async generateFingerprint(
    userId: string,
    novelId: string,
    dto: GenerateFingerprintDto,
  ): Promise<VoiceFingerprint> {
    await this.checkNovel(novelId);

    // Fetch samples to analyze
    let samples: VoiceSample[];
    if (dto.sampleIds) {
      const ids = dto.sampleIds.split(',').map((id) => id.trim());
      samples = await this.sampleRepo.findBy({ id: In(ids), novelId, userId });
    } else {
      samples = await this.sampleRepo.find({
        where: { novelId, userId },
      });
    }

    if (samples.length === 0) {
      throw new BadRequestException(
        'No voice samples available. Please add samples first.',
      );
    }

    // Combine all sample texts for analysis
    const combinedText = samples.map((s) => s.content).join('\n\n');

    // Compute fingerprint metrics locally
    const metrics = this.computeFingerprintMetrics(combinedText);

    // Try calling the Python engine for richer metrics
    try {
      const enrichedMetrics = await this.callEngineForFingerprint(
        novelId,
        combinedText,
        metrics,
      );
      Object.assign(metrics, enrichedMetrics);
    } catch (err: any) {
      this.logger.warn(
        `Engine fingerprint enrichment failed: ${err.message}. Using local metrics.`,
      );
    }

    const fingerprint = this.fingerprintRepo.create({
      novelId,
      userId,
      fingerprinterVersion: dto.fingerprinterVersion || '1.0.0',
      metricsJson: metrics,
    });

    return this.fingerprintRepo.save(fingerprint);
  }

  /**
   * Compute fingerprint metrics locally without an LLM call.
   */
  private computeFingerprintMetrics(text: string): Record<string, number> {
    if (!text || text.trim().length === 0) {
      return {
        avg_sentence_length: 0,
        vocab_diversity: 0,
        dialogue_ratio: 0,
        avg_paragraph_length: 0,
        adverb_frequency: 0,
        passive_voice_ratio: 0,
        sentiment_variance: 0,
      };
    }

    // Split into sentences (simplistic: split on .!? followed by space or newline)
    const sentences = text.split(/[.!?](?:\s+|$)/).filter((s) => s.trim().length > 0);
    const words = text.split(/\s+/).filter((w) => w.length > 0);
    const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim().length > 0);

    // 1. avg_sentence_length (words per sentence)
    const avgSentenceLength =
      sentences.length > 0 ? words.length / sentences.length : 0;

    // 2. vocab_diversity (unique words / total words)
    const uniqueWords = new Set(words.map((w) => w.toLowerCase().replace(/[^a-z\u4e00-\u9fff]/g, '')));
    const vocabDiversity = words.length > 0 ? uniqueWords.size / words.length : 0;

    // 3. dialogue_ratio (lines with quotes vs total lines)
    const lines = text.split('\n').filter((l) => l.trim().length > 0);
    const dialogueLines = lines.filter((l) =>
      /["""'']/.test(l) || /[「」『』]/.test(l) || /^[—\-–]\s*/.test(l),
    );
    const dialogueRatio = lines.length > 0 ? dialogueLines.length / lines.length : 0;

    // 4. avg_paragraph_length (words per paragraph)
    const paraWords = paragraphs.map(
      (p) => p.split(/\s+/).filter((w) => w.length > 0).length,
    );
    const avgParagraphLength =
      paragraphs.length > 0
        ? paraWords.reduce((a, b) => a + b, 0) / paragraphs.length
        : 0;

    // 5. adverb_frequency (words ending in -ly / 地 as adverbs)
    const adverbCount = words.filter((w) =>
      /ly$/i.test(w) || /地$/.test(w),
    ).length;
    const adverbFrequency = words.length > 0 ? adverbCount / words.length : 0;

    // 6. passive_voice_ratio (被字句 / passive constructions)
    const passiveCount = (text.match(/被/g) || []).length;
    const passiveVoiceRatio =
      sentences.length > 0 ? passiveCount / sentences.length : 0;

    // 7. sentiment_variance (simple heuristic: variance of sentence polarity)
    const positiveWords = /(?:好|美|爱|喜|乐|赞|棒|佳|妙|优|良|甜|暖|光|希望|幸福|快乐|美好)/g;
    const negativeWords = /(?:坏|恶|恨|悲|苦|怒|哀|怨|愁|忧|黑暗|绝望|痛苦|悲伤|愤怒)/g;
    const sentenceScores = sentences.map((s) => {
      const pos = (s.match(positiveWords) || []).length;
      const neg = (s.match(negativeWords) || []).length;
      return (pos - neg) / Math.max(1, s.length / 10);
    });
    const mean =
      sentenceScores.length > 0
        ? sentenceScores.reduce((a, b) => a + b, 0) / sentenceScores.length
        : 0;
    const variance =
      sentenceScores.length > 1
        ? sentenceScores.reduce((sum, v) => sum + (v - mean) ** 2, 0) /
          sentenceScores.length
        : 0;
    const sentimentVariance = variance;

    return {
      avg_sentence_length: Math.round(avgSentenceLength * 100) / 100,
      vocab_diversity: Math.round(vocabDiversity * 10000) / 10000,
      dialogue_ratio: Math.round(dialogueRatio * 10000) / 10000,
      avg_paragraph_length: Math.round(avgParagraphLength * 100) / 100,
      adverb_frequency: Math.round(adverbFrequency * 10000) / 10000,
      passive_voice_ratio: Math.round(passiveVoiceRatio * 10000) / 10000,
      sentiment_variance: Math.round(sentimentVariance * 10000) / 10000,
    };
  }

  /**
   * Attempt to call the Python engine to enrich fingerprint metrics.
   */
  private async callEngineForFingerprint(
    novelId: string,
    text: string,
    fallbackMetrics: Record<string, number>,
  ): Promise<Record<string, number>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);

    try {
      const resp = await fetch(
        'http://127.0.0.1:18006/api/v1/engine/voice/fingerprint',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            novel_id: novelId,
            text,
            fallback_metrics: fallbackMetrics,
          }),
          signal: controller.signal,
        },
      );

      if (!resp.ok) throw new Error(`Engine returned ${resp.status}`);
      const data = await resp.json();
      return data.metrics || {};
    } finally {
      clearTimeout(timer);
    }
  }

  // ======================== Style Drift ========================

  async scoreDrift(
    userId: string,
    novelId: string,
    dto: ScoreDriftDto,
  ): Promise<StyleDrift> {
    await this.checkNovel(novelId);

    // Get the latest fingerprint as baseline
    let fingerprint: VoiceFingerprint | null = null;

    if (dto.fingerprintId) {
      fingerprint = await this.fingerprintRepo.findOne({
        where: { id: dto.fingerprintId, novelId, userId },
      });
    } else {
      fingerprint = await this.fingerprintRepo.findOne({
        where: { novelId, userId },
        order: { generatedAt: 'DESC' },
      });
    }

    if (!fingerprint) {
      throw new BadRequestException(
        'No fingerprint available. Please generate a fingerprint first.',
      );
    }

    const baselineMetrics = fingerprint.metricsJson;

    // Compute metrics for the target chapter
    let chapterMetrics: Record<string, number>;
    if (dto.content) {
      chapterMetrics = this.computeFingerprintMetrics(dto.content);
    } else {
      // Without content, we try to fetch the chapter text from the engine
      try {
        chapterMetrics = await this.callEngineForChapterMetrics(
          novelId,
          dto.chapterNumber,
        );
      } catch (err: any) {
        this.logger.warn(
          `Engine chapter metrics failed: ${err.message}. Cannot score drift without content.`,
        );
        throw new BadRequestException(
          'Chapter content not provided and engine is unavailable. Please provide chapter content.',
        );
      }
    }

    // Calculate drift per metric
    const details: Record<string, { baseline: number; current: number; delta: number }> = {};
    let totalDrift = 0;
    let metricCount = 0;

    for (const key of FINGERPRINT_METRICS) {
      const baseline = baselineMetrics[key];
      const current = chapterMetrics[key];

      if (baseline !== undefined && current !== undefined && baseline !== 0) {
        const delta = Math.abs(current - baseline) / Math.abs(baseline);
        details[key] = {
          baseline: Math.round(baseline * 10000) / 10000,
          current: Math.round(current * 10000) / 10000,
          delta: Math.round(delta * 10000) / 10000,
        };
        totalDrift += delta;
        metricCount++;
      }
    }

    // Normalize drift score to 0-1 range
    const driftScore =
      metricCount > 0
        ? Math.min(1, Math.round((totalDrift / metricCount) * 10000) / 10000)
        : 0;

    const driftRecord = this.driftRepo.create({
      novelId,
      userId,
      chapterNumber: dto.chapterNumber,
      driftScore,
      detailsJson: details,
      comparedToFingerprintId: fingerprint.id,
    });

    return this.driftRepo.save(driftRecord);
  }

  /**
   * Try to get chapter metrics from the Python engine.
   */
  private async callEngineForChapterMetrics(
    novelId: string,
    chapterNumber: number,
  ): Promise<Record<string, number>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);

    try {
      const resp = await fetch(
        'http://127.0.0.1:18006/api/v1/engine/voice/chapter-metrics',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ novel_id: novelId, chapter_number: chapterNumber }),
          signal: controller.signal,
        },
      );

      if (!resp.ok) throw new Error(`Engine returned ${resp.status}`);
      const data = await resp.json();
      return data.metrics || {};
    } finally {
      clearTimeout(timer);
    }
  }

  async getDriftReport(
    userId: string,
    novelId: string,
    chapterNumber?: number,
  ): Promise<StyleDrift[]> {
    await this.checkNovel(novelId);

    const where: Record<string, any> = { novelId, userId };
    if (chapterNumber !== undefined) {
      where.chapterNumber = chapterNumber;
    }

    return this.driftRepo.find({
      where,
      order: { chapterNumber: 'ASC', createdAt: 'DESC' },
    });
  }
}
