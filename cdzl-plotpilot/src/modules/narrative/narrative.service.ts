import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Novel } from '../novels/entities/novel.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { NarrativeAnalysis } from './entities/narrative-analysis.entity';
import { NarrativeBeat } from './entities/narrative-beat.entity';
import { NarrativeFact } from './entities/narrative-fact.entity';
import { NarrativeDebt } from './entities/narrative-debt.entity';
import { NarrativeStateLock } from './entities/narrative-state-lock.entity';
import {
  CreateNarrativeAnalysisDto,
  CreateBeatDto,
  UpdateBeatDto,
  GenerateBeatsDto,
  ReorderBeatsDto,
} from './dto/narrative.dto';

function fetchWithTimeout(url: string, options: RequestInit, timeoutMs = 30000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

@Injectable()
export class NarrativeService {
  private readonly logger = new Logger(NarrativeService.name);

  constructor(
    @InjectRepository(NarrativeAnalysis) private analysisRepo: Repository<NarrativeAnalysis>,
    @InjectRepository(NarrativeBeat) private beatRepo: Repository<NarrativeBeat>,
    @InjectRepository(NarrativeFact) private factRepo: Repository<NarrativeFact>,
    @InjectRepository(NarrativeDebt) private debtRepo: Repository<NarrativeDebt>,
    @InjectRepository(NarrativeStateLock) private stateLockRepo: Repository<NarrativeStateLock>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
    @InjectRepository(Chapter) private chapterRepo: Repository<Chapter>,
  ) {}

  private async checkNovel(novelId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // ======================== Narrative Analysis (Existing) ========================

  async analyze(userId: string, dto: CreateNarrativeAnalysisDto): Promise<NarrativeAnalysis> {
    await this.checkNovel(dto.novelId);
    if (dto.chapterId) {
      const chapter = await this.chapterRepo.findOneBy({ id: dto.chapterId });
      if (!chapter) throw new NotFoundException('Chapter not found');
    }

    let analysisData: Record<string, any> = {};
    let score = 0;
    let summary = '';
    let suggestions: string[] = [];

    switch (dto.analysisType) {
      case 'pacing':
        analysisData = { speed: 'medium', fast_scenes: 2, slow_scenes: 3, overall_rating: 'balanced' };
        score = 75;
        summary = '叙事节奏整体平衡，快慢场景交替合理。';
        suggestions = ['建议在关键转折点适当加快节奏', '可以考虑增加一段内心独白来调节节奏'];
        break;
      case 'emotion_arc':
        analysisData = { emotions: ['紧张', '希望', '悲伤', '释然'], arc_shape: 'valley-peak', intensity_curve: [3, 5, 8, 6, 4] };
        score = 68;
        summary = '情感曲线呈低谷-高峰形态，读者情绪体验丰富。';
        suggestions = ['高潮部分情感冲击力可以进一步加强'];
        break;
      case 'tension_curve':
        analysisData = { curve: [2, 3, 5, 7, 6, 8, 4], peak_position: 0.75, average_tension: 5.0 };
        score = 72;
        summary = '张力曲线整体上升趋势良好，在75%处达到峰值。';
        suggestions = ['开头可以适当提高张力吸引读者'];
        break;
      case 'dialogue_ratio':
        analysisData = { dialogue_percentage: 35, narration_percentage: 45, action_percentage: 20 };
        score = 80;
        summary = '对话与叙述比例适中，动作描写略显不足。';
        suggestions = ['适当增加动作场景的描写'];
        break;
      case 'pov_analysis':
        analysisData = { pov_characters: ['主角', '配角A'], pov_distribution: { '主角': 80, '配角A': 20 } };
        score = 85;
        summary = '视角分配合理，主角视角占主导。';
        break;
      case 'theme_tracking':
        analysisData = { themes: ['成长', '牺牲', '友谊'], theme_density: { '成长': 5, '牺牲': 3, '友谊': 2 } };
        score = 70;
        summary = '核心主题"成长"贯穿全文，"牺牲"主题在结尾处强化。';
        suggestions = ['"友谊"主题可以进一步深化'];
        break;
      default:
        analysisData = { message: 'Unknown analysis type' };
        score = 50;
        summary = '未知分析类型';
    }

    const analysis = this.analysisRepo.create({
      userId,
      novelId: dto.novelId,
      chapterId: dto.chapterId,
      analysisType: dto.analysisType,
      analysisData,
      score,
      summary,
      suggestions,
    });

    return this.analysisRepo.save(analysis);
  }

  async findAnalyses(userId: string, novelId?: string, chapterId?: string): Promise<NarrativeAnalysis[]> {
    const where: any = { userId };
    if (novelId) where.novelId = novelId;
    if (chapterId) where.chapterId = chapterId;
    return this.analysisRepo.find({ where, order: { createdAt: 'DESC' } });
  }

  async findOneAnalysis(userId: string, id: string): Promise<NarrativeAnalysis> {
    const analysis = await this.analysisRepo.findOneBy({ id, userId });
    if (!analysis) throw new NotFoundException('Narrative analysis not found');
    return analysis;
  }

  // ======================== Narrative Beats (Existing) ========================

  async createBeat(userId: string, dto: CreateBeatDto): Promise<NarrativeBeat> {
    await this.checkNovel(dto.novelId);
    if (dto.chapterId) {
      const chapter = await this.chapterRepo.findOneBy({ id: dto.chapterId });
      if (!chapter) throw new NotFoundException('Chapter not found');
    }
    const beat = this.beatRepo.create({ ...dto, userId });
    return this.beatRepo.save(beat);
  }

  async findBeats(userId: string, novelId?: string, chapterId?: string): Promise<NarrativeBeat[]> {
    const where: any = { userId };
    if (novelId) where.novelId = novelId;
    if (chapterId) where.chapterId = chapterId;
    return this.beatRepo.find({ where, order: { orderIndex: 'ASC' } });
  }

  async updateBeat(userId: string, id: string, dto: UpdateBeatDto): Promise<NarrativeBeat> {
    const beat = await this.beatRepo.findOneBy({ id, userId });
    if (!beat) throw new NotFoundException('Narrative beat not found');
    Object.assign(beat, dto);
    return this.beatRepo.save(beat);
  }

  async deleteBeat(userId: string, id: string): Promise<void> {
    const beat = await this.beatRepo.findOneBy({ id, userId });
    if (!beat) throw new NotFoundException('Narrative beat not found');
    await this.beatRepo.remove(beat);
  }

  async generateBeats(userId: string, dto: GenerateBeatsDto): Promise<NarrativeBeat[]> {
    await this.checkNovel(dto.novelId);
    const chapter = await this.chapterRepo.findOneBy({ id: dto.chapterId });
    if (!chapter) throw new NotFoundException('Chapter not found');

    await this.beatRepo.delete({ chapterId: dto.chapterId, isGenerated: true, userId });

    const beatTemplates = [
      { beatType: 'hook', title: '开篇钩子', description: '吸引读者注意力的开场', orderIndex: 0, emotionalTone: 'mysterious', intensity: 7 },
      { beatType: 'setup', title: '场景铺垫', description: '建立场景和背景', orderIndex: 1, emotionalTone: 'calm', intensity: 3 },
      { beatType: 'conflict', title: '冲突引入', description: '引入主要冲突或矛盾', orderIndex: 2, emotionalTone: 'tense', intensity: 6 },
      { beatType: 'rising_action', title: '情节推进', description: '推进故事情节发展', orderIndex: 3, emotionalTone: 'exciting', intensity: 7 },
      { beatType: 'climax', title: '章节高潮', description: '本章的核心高潮部分', orderIndex: 4, emotionalTone: 'tense', intensity: 9 },
      { beatType: 'resolution', title: '阶段收束', description: '本章冲突的解决或转折', orderIndex: 5, emotionalTone: 'sad', intensity: 5 },
    ];

    const beats: NarrativeBeat[] = [];
    for (const template of beatTemplates) {
      const beat = this.beatRepo.create({
        userId,
        novelId: dto.novelId,
        chapterId: dto.chapterId,
        ...template,
        isGenerated: true,
      });
      const saved = await this.beatRepo.save(beat);
      beats.push(saved);
    }

    return beats;
  }

  async reorderBeats(userId: string, dto: ReorderBeatsDto): Promise<NarrativeBeat[]> {
    const beats = await this.beatRepo.find({ where: { chapterId: dto.chapterId, userId }, order: { orderIndex: 'ASC' } });
    const beatMap = new Map(beats.map(b => [b.id, b]));
    const updated: NarrativeBeat[] = [];

    for (let i = 0; i < dto.beatOrder.length; i++) {
      const beat = beatMap.get(dto.beatOrder[i]);
      if (beat) {
        beat.orderIndex = i;
        updated.push(beat);
      }
    }

    return this.beatRepo.save(updated);
  }

  async getTensionCurve(userId: string, novelId: string): Promise<{
    novelId: string;
    beats: Array<{ chapterId: string; chapterTitle: string; chapterNumber: number; tension: number; emotionalTone: string }>;
    overallCurve: number[];
  }> {
    await this.checkNovel(novelId);
    const chapters = await this.chapterRepo.find({ where: { novelId }, order: { number: 'ASC' } });
    const beats = await this.beatRepo.find({ where: { novelId, userId }, order: { orderIndex: 'ASC' } });

    const chapterBeats = new Map<string, NarrativeBeat[]>();
    for (const beat of beats) {
      if (beat.chapterId) {
        const list = chapterBeats.get(beat.chapterId) || [];
        list.push(beat);
        chapterBeats.set(beat.chapterId, list);
      }
    }

    const chapterData = chapters.map(ch => {
      const chBeats = chapterBeats.get(ch.id) || [];
      const avgIntensity = chBeats.length > 0
        ? chBeats.reduce((sum, b) => sum + b.intensity, 0) / chBeats.length
        : ch.tensionScore || 50;
      const dominantTone = this.getDominantTone(chBeats);
      return {
        chapterId: ch.id,
        chapterTitle: ch.title,
        chapterNumber: ch.number,
        tension: Math.round(avgIntensity),
        emotionalTone: dominantTone,
      };
    });

    return { novelId, beats: chapterData, overallCurve: chapterData.map(c => c.tension) };
  }

  private getDominantTone(beats: NarrativeBeat[]): string {
    if (beats.length === 0) return 'calm';
    const tones = beats.filter(b => b.emotionalTone).map(b => b.emotionalTone!);
    if (tones.length === 0) return 'calm';
    const count: Record<string, number> = {};
    for (const t of tones) count[t] = (count[t] || 0) + 1;
    return Object.entries(count).sort((a, b) => b[1] - a[1])[0][0];
  }

  // ======================== Narrative Facts (New) ========================

  async extractFacts(userId: string, novelId: string, chapterNumber: number, content: string) {
    await this.checkNovel(novelId);

    try {
      const resp = await fetchWithTimeout('http://127.0.0.1:18006/api/v1/engine/narrative/extract-facts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          novel_id: novelId,
          chapter_number: chapterNumber,
          chapter_content: content,
        }),
      });
      const data = await resp.json();

      // Save facts to DB
      const facts = data.facts || [];
      const saved: NarrativeFact[] = [];
      for (const fact of facts) {
        const entity = this.factRepo.create({
          userId,
          novelId,
          chapterNumber,
          factType: fact.fact_type || 'event',
          subject: fact.subject || '',
          predicate: fact.predicate || '',
          object: fact.object || '',
          confidence: fact.confidence || 0.5,
        });
        saved.push(await this.factRepo.save(entity));
      }

      return { facts: saved, totalFacts: saved.length };
    } catch (err: any) {
      this.logger.warn(`Engine fact extraction failed: ${err.message}`);
      return { facts: [], totalFacts: 0 };
    }
  }

  async getFacts(userId: string, novelId: string, chapterNumber?: number) {
    await this.checkNovel(novelId);
    const where: any = { novelId, userId };
    if (chapterNumber) where.chapterNumber = chapterNumber;
    return this.factRepo.find({
      where,
      order: { confidence: 'DESC', createdAt: 'DESC' },
    });
  }

  // ======================== Narrative Debts (New) ========================

  async getDebts(userId: string, novelId: string) {
    await this.checkNovel(novelId);
    return this.debtRepo.find({
      where: { novelId, userId },
      order: { priority: 'ASC', deadline: 'ASC' },
    });
  }

  async getOpenDebts(userId: string, novelId: string) {
    await this.checkNovel(novelId);
    return this.debtRepo.find({
      where: { novelId, userId, status: 'open' },
      order: { priority: 'ASC', deadline: 'ASC' },
    });
  }

  async closeDebt(userId: string, novelId: string, debtId: string) {
    await this.checkNovel(novelId);
    const debt = await this.debtRepo.findOneBy({ id: debtId, novelId, userId });
    if (!debt) throw new NotFoundException('Narrative debt not found');

    debt.status = 'closed';
    return this.debtRepo.save(debt);
  }

  async createDebt(userId: string, novelId: string, chapterNumber: number, description: string, deadline?: number, priority?: string) {
    await this.checkNovel(novelId);
    const debt = this.debtRepo.create({
      userId,
      novelId,
      chapterNumber,
      description,
      deadline: deadline || null,
      priority: priority || 'medium',
      status: 'open',
    });
    return this.debtRepo.save(debt);
  }

  // ======================== Narrative State Lock (New) ========================

  async getStateLock(userId: string, novelId: string, chapterNumber: number) {
    await this.checkNovel(novelId);
    const lock = await this.stateLockRepo.findOne({
      where: { novelId, chapterNumber, userId },
    });
    if (!lock) {
      return {
        novelId,
        chapterNumber,
        lockedFacts: [],
        activeDebts: [],
        sceneState: {},
      };
    }
    return lock;
  }

  async buildStateLock(userId: string, novelId: string, chapterNumber: number) {
    await this.checkNovel(novelId);

    // Gather all facts up to this chapter
    const facts = await this.factRepo.find({
      where: { novelId, userId },
      order: { chapterNumber: 'ASC' },
    });

    // Gather all open debts up to this chapter
    const debts = await this.debtRepo.find({
      where: { novelId, userId, status: 'open' },
      order: { deadline: 'ASC' },
    });

    const factsJson = JSON.stringify(facts.map(f => ({
      id: f.id,
      fact_type: f.factType,
      subject: f.subject,
      predicate: f.predicate,
      object: f.object,
      confidence: f.confidence,
      chapter: f.chapterNumber,
    })));

    const debtsJson = JSON.stringify(debts.map(d => ({
      id: d.id,
      description: d.description,
      deadline: d.deadline,
      priority: d.priority,
      status: d.status,
      chapter: d.chapterNumber,
    })));

    try {
      const resp = await fetchWithTimeout('http://127.0.0.1:18006/api/v1/engine/narrative/build-state-lock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          novel_id: novelId,
          chapter_number: chapterNumber,
          facts_json: factsJson,
          debts_json: debtsJson,
        }),
      });
      const data = await resp.json();

      // Save or update state lock
      let lock = await this.stateLockRepo.findOne({
        where: { novelId, chapterNumber, userId },
      });

      if (!lock) {
        lock = this.stateLockRepo.create({
          userId,
          novelId,
          chapterNumber,
          lockedFacts: data.locked_facts || [],
          activeDebts: data.active_debts || [],
          sceneState: data.scene_state || {},
        });
      } else {
        lock.lockedFacts = data.locked_facts || [];
        lock.activeDebts = data.active_debts || [];
        lock.sceneState = data.scene_state || {};
      }

      return this.stateLockRepo.save(lock);
    } catch (err: any) {
      this.logger.warn(`Engine state lock build failed: ${err.message}`);

      // Fallback: build basic state lock from DB data
      const lock = this.stateLockRepo.create({
        userId,
        novelId,
        chapterNumber,
        lockedFacts: facts.map(f => ({
          id: f.id, type: f.factType, subject: f.subject,
          predicate: f.predicate, object: f.object,
        })),
        activeDebts: debts.map(d => ({
          id: d.id, description: d.description, deadline: d.deadline,
          priority: d.priority, status: d.status,
        })),
        sceneState: {},
      });
      return this.stateLockRepo.save(lock);
    }
  }

  // ---- Fact Stats ----

  async getFactStats(userId: string, novelId: string) {
    await this.checkNovel(novelId);
    const facts = await this.factRepo.find({ where: { novelId, userId } });

    const byType: Record<string, number> = {};
    const byChapter: Record<string, number> = {};
    let totalConfidence = 0;

    for (const f of facts) {
      byType[f.factType] = (byType[f.factType] || 0) + 1;
      const ch = String(f.chapterNumber);
      byChapter[ch] = (byChapter[ch] || 0) + 1;
      totalConfidence += f.confidence;
    }

    return {
      novelId,
      totalFacts: facts.length,
      byType,
      byChapter,
      avgConfidence: facts.length > 0 ? totalConfidence / facts.length : 0,
    };
  }

  async getDebtStats(userId: string, novelId: string) {
    await this.checkNovel(novelId);
    const debts = await this.debtRepo.find({ where: { novelId, userId } });

    const open = debts.filter(d => d.status === 'open');
    const closed = debts.filter(d => d.status === 'closed');
    const overdue = open.filter(d => d.deadline && d.deadline < debts.length); // Simplified check

    return {
      novelId,
      totalDebts: debts.length,
      openDebts: open.length,
      closedDebts: closed.length,
      overdueDebts: overdue.length,
      closureRate: debts.length > 0 ? closed.length / debts.length : 0,
    };
  }
}
