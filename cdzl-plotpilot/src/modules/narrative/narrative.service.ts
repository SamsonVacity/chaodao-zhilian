import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NarrativeAnalysis } from './entities/narrative-analysis.entity';
import { NarrativeBeat } from './entities/narrative-beat.entity';
import { Novel } from '../novels/entities/novel.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import {
  CreateNarrativeAnalysisDto,
  CreateBeatDto,
  UpdateBeatDto,
  GenerateBeatsDto,
  ReorderBeatsDto,
} from './dto/narrative.dto';

@Injectable()
export class NarrativeService {
  constructor(
    @InjectRepository(NarrativeAnalysis) private analysisRepo: Repository<NarrativeAnalysis>,
    @InjectRepository(NarrativeBeat) private beatRepo: Repository<NarrativeBeat>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
    @InjectRepository(Chapter) private chapterRepo: Repository<Chapter>,
  ) {}

  private async checkNovel(novelId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // ======================== Narrative Analysis ========================

  /** Run a narrative analysis on a chapter */
  async analyze(dto: CreateNarrativeAnalysisDto): Promise<NarrativeAnalysis> {
    await this.checkNovel(dto.novelId);
    if (dto.chapterId) {
      const chapter = await this.chapterRepo.findOneBy({ id: dto.chapterId });
      if (!chapter) throw new NotFoundException('Chapter not found');
    }

    // Generate analysis data (placeholder — would call LLM in production)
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

  /** List analyses */
  async findAnalyses(novelId?: string, chapterId?: string): Promise<NarrativeAnalysis[]> {
    const where: any = {};
    if (novelId) where.novelId = novelId;
    if (chapterId) where.chapterId = chapterId;
    return this.analysisRepo.find({ where, order: { createdAt: 'DESC' } });
  }

  /** Get analysis detail */
  async findOneAnalysis(id: string): Promise<NarrativeAnalysis> {
    const analysis = await this.analysisRepo.findOneBy({ id });
    if (!analysis) throw new NotFoundException('Narrative analysis not found');
    return analysis;
  }

  // ======================== Narrative Beats ========================

  /** Create a beat */
  async createBeat(dto: CreateBeatDto): Promise<NarrativeBeat> {
    await this.checkNovel(dto.novelId);
    if (dto.chapterId) {
      const chapter = await this.chapterRepo.findOneBy({ id: dto.chapterId });
      if (!chapter) throw new NotFoundException('Chapter not found');
    }
    const beat = this.beatRepo.create(dto);
    return this.beatRepo.save(beat);
  }

  /** List beats */
  async findBeats(novelId?: string, chapterId?: string): Promise<NarrativeBeat[]> {
    const where: any = {};
    if (novelId) where.novelId = novelId;
    if (chapterId) where.chapterId = chapterId;
    return this.beatRepo.find({ where, order: { orderIndex: 'ASC' } });
  }

  /** Update a beat */
  async updateBeat(id: string, dto: UpdateBeatDto): Promise<NarrativeBeat> {
    const beat = await this.beatRepo.findOneBy({ id });
    if (!beat) throw new NotFoundException('Narrative beat not found');
    Object.assign(beat, dto);
    return this.beatRepo.save(beat);
  }

  /** Delete a beat */
  async deleteBeat(id: string): Promise<void> {
    const beat = await this.beatRepo.findOneBy({ id });
    if (!beat) throw new NotFoundException('Narrative beat not found');
    await this.beatRepo.remove(beat);
  }

  /** Auto-generate beats for a chapter */
  async generateBeats(dto: GenerateBeatsDto): Promise<NarrativeBeat[]> {
    await this.checkNovel(dto.novelId);
    const chapter = await this.chapterRepo.findOneBy({ id: dto.chapterId });
    if (!chapter) throw new NotFoundException('Chapter not found');

    // Remove existing generated beats for this chapter
    await this.beatRepo.delete({ chapterId: dto.chapterId, isGenerated: true });

    // Generate standard beat structure (placeholder — would call LLM in production)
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

  /** Reorder beats */
  async reorderBeats(dto: ReorderBeatsDto): Promise<NarrativeBeat[]> {
    const beats = await this.beatRepo.find({ where: { chapterId: dto.chapterId }, order: { orderIndex: 'ASC' } });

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

  /** Get tension curve data for a novel */
  async getTensionCurve(novelId: string): Promise<{
    novelId: string;
    beats: Array<{ chapterId: string; chapterTitle: string; chapterNumber: number; tension: number; emotionalTone: string }>;
    overallCurve: number[];
  }> {
    await this.checkNovel(novelId);
    const chapters = await this.chapterRepo.find({ where: { novelId }, order: { number: 'ASC' } });
    const beats = await this.beatRepo.find({ where: { novelId }, order: { orderIndex: 'ASC' } });

    // Group beats by chapter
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

    return {
      novelId,
      beats: chapterData,
      overallCurve: chapterData.map(c => c.tension),
    };
  }

  private getDominantTone(beats: NarrativeBeat[]): string {
    if (beats.length === 0) return 'calm';
    const tones = beats.filter(b => b.emotionalTone).map(b => b.emotionalTone!);
    if (tones.length === 0) return 'calm';

    const count: Record<string, number> = {};
    for (const t of tones) {
      count[t] = (count[t] || 0) + 1;
    }
    return Object.entries(count).sort((a, b) => b[1] - a[1])[0][0];
  }
}
