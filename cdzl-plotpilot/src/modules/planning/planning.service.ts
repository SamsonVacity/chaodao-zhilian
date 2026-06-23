import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { StoryNode } from './entities/story-node.entity';
import { Storyline } from './entities/storyline.entity';
import { PlotArc } from './entities/plot-arc.entity';
import { PlotPoint } from './entities/plot-point.entity';
import { Foreshadow } from './entities/foreshadow.entity';
import { Novel } from '../novels/entities/novel.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { CreateStoryNodeDto, UpdateStoryNodeDto } from './dto/create-story-node.dto';
import { CreateStorylineDto, UpdateStorylineDto } from './dto/create-storyline.dto';
import { CreatePlotArcDto, UpdatePlotArcDto } from './dto/create-plot-arc.dto';
import { CreatePlotPointDto, UpdatePlotPointDto } from './dto/create-plot-point.dto';
import { CreateForeshadowDto, UpdateForeshadowDto } from './dto/create-foreshadow.dto';

// ========== 数据接口 ==========

export interface ForeshadowReveal {
  foreshadowId: string;
  foreshadowTitle: string;
  confidence: number;
  evidence: string;
}

export interface ForeshadowHealth {
  total: number;
  active: number;
  revealed: number;
  abandoned: number;
  staleCount: number;
  warnings: string[];
}

export interface ForeshadowStats {
  bySeverity: { minor: number; major: number; critical: number };
  byStatus: { planted: number; revealed: number; abandoned: number };
  avgChaptersToReveal: number;
  closureRate: number;
}

const LLM_ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/llm/generate';
const STALE_CHAPTER_THRESHOLD = 10;

@Injectable()
export class PlanningService {
  private readonly logger = new Logger(PlanningService.name);

  constructor(
    @InjectRepository(StoryNode) private storyNodeRepo: Repository<StoryNode>,
    @InjectRepository(Storyline) private storylineRepo: Repository<Storyline>,
    @InjectRepository(PlotArc) private plotArcRepo: Repository<PlotArc>,
    @InjectRepository(PlotPoint) private plotPointRepo: Repository<PlotPoint>,
    @InjectRepository(Foreshadow) private foreshadowRepo: Repository<Foreshadow>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
    @InjectRepository(Chapter) private chapterRepo: Repository<Chapter>,
  ) {}

  private async checkNovel(novelId: string, userId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId, userId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // ========================================================================
  // Story Nodes (保留现有 CRUD)
  // ========================================================================
  async findAllStoryNodes(novelId: string, userId: string) { return this.storyNodeRepo.find({ where: { novelId, userId }, order: { sortOrder: 'ASC' } }); }
  async findOneStoryNode(id: string, userId: string) { const e = await this.storyNodeRepo.findOneBy({ id, userId }); if (!e) throw new NotFoundException(); return e; }
  async createStoryNode(userId: string, dto: CreateStoryNodeDto) { await this.checkNovel(dto.novelId, userId); return this.storyNodeRepo.save(this.storyNodeRepo.create({ ...dto, userId })); }
  async updateStoryNode(id: string, userId: string, dto: UpdateStoryNodeDto) { const e = await this.findOneStoryNode(id, userId); Object.assign(e, dto); return this.storyNodeRepo.save(e); }
  async removeStoryNode(id: string, userId: string) { return this.storyNodeRepo.remove(await this.findOneStoryNode(id, userId)); }

  // ========================================================================
  // Storylines (保留现有 CRUD)
  // ========================================================================
  async findAllStorylines(novelId: string, userId: string) { return this.storylineRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } }); }
  async findOneStoryline(id: string, userId: string) { const e = await this.storylineRepo.findOneBy({ id, userId }); if (!e) throw new NotFoundException(); return e; }
  async createStoryline(userId: string, dto: CreateStorylineDto) { await this.checkNovel(dto.novelId, userId); return this.storylineRepo.save(this.storylineRepo.create({ ...dto, userId })); }
  async updateStoryline(id: string, userId: string, dto: UpdateStorylineDto) { const e = await this.findOneStoryline(id, userId); Object.assign(e, dto); return this.storylineRepo.save(e); }
  async removeStoryline(id: string, userId: string) { return this.storylineRepo.remove(await this.findOneStoryline(id, userId)); }

  // ========================================================================
  // Plot Arcs (保留现有 CRUD)
  // ========================================================================
  async findAllPlotArcs(novelId: string, userId: string) { return this.plotArcRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } }); }
  async findOnePlotArc(id: string, userId: string) { const e = await this.plotArcRepo.findOneBy({ id, userId }); if (!e) throw new NotFoundException(); return e; }
  async createPlotArc(userId: string, dto: CreatePlotArcDto) { await this.checkNovel(dto.novelId, userId); return this.plotArcRepo.save(this.plotArcRepo.create({ ...dto, userId })); }
  async updatePlotArc(id: string, userId: string, dto: UpdatePlotArcDto) { const e = await this.findOnePlotArc(id, userId); Object.assign(e, dto); return this.plotArcRepo.save(e); }
  async removePlotArc(id: string, userId: string) { return this.plotArcRepo.remove(await this.findOnePlotArc(id, userId)); }

  // ========================================================================
  // Plot Points (保留现有 CRUD)
  // ========================================================================
  async findAllPlotPoints(novelId: string, userId: string) { return this.plotPointRepo.find({ where: { novelId, userId }, order: { sortOrder: 'ASC' } }); }
  async findOnePlotPoint(id: string, userId: string) { const e = await this.plotPointRepo.findOneBy({ id, userId }); if (!e) throw new NotFoundException(); return e; }
  async createPlotPoint(userId: string, dto: CreatePlotPointDto) { await this.checkNovel(dto.novelId, userId); return this.plotPointRepo.save(this.plotPointRepo.create({ ...dto, userId })); }
  async updatePlotPoint(id: string, userId: string, dto: UpdatePlotPointDto) { const e = await this.findOnePlotPoint(id, userId); Object.assign(e, dto); return this.plotPointRepo.save(e); }
  async removePlotPoint(id: string, userId: string) { return this.plotPointRepo.remove(await this.findOnePlotPoint(id, userId)); }

  // ========================================================================
  // Foreshadows (保留现有 CRUD)
  // ========================================================================
  async findAllForeshadows(novelId: string, userId: string) { return this.foreshadowRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } }); }
  async findOneForeshadow(id: string, userId: string) { const e = await this.foreshadowRepo.findOneBy({ id, userId }); if (!e) throw new NotFoundException(); return e; }
  async createForeshadow(userId: string, dto: CreateForeshadowDto) { await this.checkNovel(dto.novelId, userId); return this.foreshadowRepo.save(this.foreshadowRepo.create({ ...dto, userId })); }
  async updateForeshadow(id: string, userId: string, dto: UpdateForeshadowDto) { const e = await this.findOneForeshadow(id, userId); Object.assign(e, dto); return this.foreshadowRepo.save(e); }
  async removeForeshadow(id: string, userId: string) { return this.foreshadowRepo.remove(await this.findOneForeshadow(id, userId)); }

  // ========================================================================
  // 伏笔注册表 + 自动闭合（新增）
  // ========================================================================

  /**
   * 获取所有未闭合的活跃伏笔
   */
  async getActiveForeshadows(novelId: string, userId: string): Promise<Foreshadow[]> {
    return this.foreshadowRepo.find({
      where: { novelId, userId, status: 'planted' },
      order: { createdAt: 'ASC' },
    });
  }

  /**
   * 检测新章节中是否有伏笔揭示
   * 通过 LLM 分析章节内容，匹配活跃伏笔
   */
  async detectForeshadowReveals(chapter: Chapter, novelId: string, userId: string): Promise<ForeshadowReveal[]> {
    if (!chapter.content || chapter.content.trim().length === 0) return [];

    const activeForeshadows = await this.getActiveForeshadows(novelId, userId);
    if (activeForeshadows.length === 0) return [];

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `你是一位伏笔分析专家。请检查章节中是否揭示了以下活跃伏笔。只返回 JSON 数组：\n[\n  { "foreshadowTitle": "伏笔标题", "revealed": true, "confidence": 0.9, "evidence": "揭示证据" }\n]`,
          userPrompt: JSON.stringify({
            chapter_content: chapter.content.substring(0, 5000),
            active_foreshadows: activeForeshadows.map(f => ({ id: f.id, title: f.title, description: f.description })),
          }),
          temperature: 0.2,
          maxTokens: 1000,
        }),
      });

      if (!response.ok) return [];

      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      if (!jsonMatch) return [];

      const parsed = JSON.parse(jsonMatch[0]);
      const reveals: ForeshadowReveal[] = [];

      for (const item of parsed) {
        if (!item.revealed) continue;
        const match = activeForeshadows.find(f =>
          f.title.toLowerCase().includes(item.foreshadowTitle?.toLowerCase() || ''),
        );
        if (match) {
          reveals.push({
            foreshadowId: match.id,
            foreshadowTitle: match.title,
            confidence: item.confidence || 0.5,
            evidence: item.evidence || '',
          });
        }
      }

      return reveals;
    } catch (err: any) {
      this.logger.warn(`Foreshadow reveal detection failed: ${err.message}`);
      return [];
    }
  }

  /**
   * 自动闭合伏笔
   */
  async autoCloseForeshadow(
    foreshadowId: string,
    revealChapterId: string,
    revealChapterTitle: string,
    userId: string,
  ): Promise<Foreshadow> {
    const foreshadow = await this.findOneForeshadow(foreshadowId, userId);
    if (foreshadow.status !== 'planted') {
      throw new Error('Foreshadow is not in planted status');
    }

    foreshadow.status = 'revealed';
    foreshadow.revealChapterId = revealChapterId;
    foreshadow.revealChapterTitle = revealChapterTitle;
    this.logger.log(`Foreshadow "${foreshadow.title}" auto-closed in chapter ${revealChapterTitle}`);

    return this.foreshadowRepo.save(foreshadow);
  }

  /**
   * 从新章节内容中检测新伏笔
   */
  async detectNewForeshadows(chapter: Chapter, novelId: string, userId: string): Promise<Foreshadow[]> {
    if (!chapter.content || chapter.content.trim().length === 0) return [];

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `检测小说章节中是否埋设了新伏笔。只返回 JSON 数组：\n[\n  { "title": "伏笔名称", "description": "伏笔描述", "severity": "minor|moderate|major|critical" }\n]`,
          userPrompt: chapter.content.substring(0, 5000),
          temperature: 0.3,
          maxTokens: 1000,
        }),
      });

      if (!response.ok) return [];

      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      if (!jsonMatch) return [];

      const parsed = JSON.parse(jsonMatch[0]);
      const newForeshadows: Foreshadow[] = [];

      for (const item of parsed) {
        if (!item.title) continue;
        const foreshadow = await this.foreshadowRepo.save(this.foreshadowRepo.create({
          novelId,
          userId,
          title: item.title,
          description: item.description || '',
          plantChapterId: chapter.id,
          plantChapterTitle: chapter.title,
          severity: item.severity || 'minor',
          status: 'planted',
        }));
        newForeshadows.push(foreshadow);
      }

      this.logger.log(`Detected ${newForeshadows.length} new foreshadows in chapter ${chapter.number}`);
      return newForeshadows;
    } catch (err: any) {
      this.logger.warn(`New foreshadow detection failed: ${err.message}`);
      return [];
    }
  }

  /**
   * 伏笔健康检查
   */
  async foreshadowHealthCheck(novelId: string, userId: string): Promise<ForeshadowHealth> {
    const all = await this.foreshadowRepo.find({ where: { novelId, userId } });
    const chapters = await this.chapterRepo.find({
      where: { novelId },
      order: { number: 'DESC' },
      select: ['number'],
    });

    const currentChapter = chapters.length > 0 ? chapters[0].number : 0;
    const active = all.filter(f => f.status === 'planted');
    const revealed = all.filter(f => f.status === 'revealed');
    const abandoned = all.filter(f => f.status === 'abandoned');

    const warnings: string[] = [];
    const staleForeshadows: Foreshadow[] = [];

    for (const f of active) {
      const plantChapterNum = parseInt(f.plantChapterId) || 0;
      const chaptersAgo = currentChapter - plantChapterNum;
      if (chaptersAgo > STALE_CHAPTER_THRESHOLD) {
        staleForeshadows.push(f);
        warnings.push(`伏笔"${f.title}"已埋设 ${chaptersAgo} 章未闭合，考虑安排揭示`);
      }
    }

    return {
      total: all.length,
      active: active.length,
      revealed: revealed.length,
      abandoned: abandoned.length,
      staleCount: staleForeshadows.length,
      warnings,
    };
  }

  /**
   * 获取伏笔统计
   */
  async getForeshadowStats(novelId: string, userId: string): Promise<ForeshadowStats> {
    const all = await this.foreshadowRepo.find({ where: { novelId, userId } });

    const bySeverity = { minor: 0, major: 0, critical: 0 };
    const byStatus = { planted: 0, revealed: 0, abandoned: 0 };

    for (const f of all) {
      if (f.severity in bySeverity) bySeverity[f.severity]++;
      if (f.status in byStatus) byStatus[f.status]++;
    }

    // 计算平均闭合章节数
    const revealedForeshadows = all.filter(f => f.status === 'revealed' && f.revealChapterId);
    let avgChaptersToReveal = 0;
    if (revealedForeshadows.length > 0) {
      const chapters = await this.chapterRepo.find({
        where: { novelId },
        order: { number: 'ASC' },
        select: ['id', 'number'],
      });
      const chapterMap = new Map(chapters.map(c => [c.id, c.number]));

      let totalChapters = 0;
      for (const f of revealedForeshadows) {
        const plantNum = chapterMap.get(f.plantChapterId) || 0;
        const revealNum = chapterMap.get(f.revealChapterId) || 0;
        if (plantNum > 0 && revealNum > 0) {
          totalChapters += revealNum - plantNum;
        }
      }
      avgChaptersToReveal = Math.round((totalChapters / revealedForeshadows.length) * 10) / 10;
    }

    const planted = byStatus.planted;
    const closed = byStatus.revealed;
    const closureRate = planted + closed > 0 ? Math.round((closed / (planted + closed)) * 100) : 0;

    return { bySeverity, byStatus, avgChaptersToReveal, closureRate };
  }

  // ========================================================================
  // 持续规划引擎 (P0 — 补强 continuous planning)
  // ========================================================================

  /**
   * 规划下一章：基于当前小说状态生成章节蓝图
   */
  async planNextChapter(novelId: string, userId: string) {
    await this.checkNovel(novelId, userId);

    // 获取已有章节信息
    const chapters = await this.chapterRepo.find({
      where: { novelId },
      order: { number: 'DESC' },
      take: 5,
    });
    const nextChapterNumber = chapters.length > 0 ? chapters[0].number + 1 : 1;

    // 获取活跃的情节节点和故事线
    const plotPoints = await this.findAllPlotPoints(novelId, userId);
    const storylines = await this.findAllStorylines(novelId, userId);
    const activeArcs = await this.plotArcRepo.find({ where: { novelId, userId, status: 'active' } });
    const activeForeshadows = await this.getActiveForeshadows(novelId, userId);

    // 构建 LLM 上下文
    const recentChapterSummaries = chapters.map(c => ({
      number: c.number,
      title: c.title,
      content: (c.content || '').substring(0, 500),
      tension: c.tensionScore,
    }));

    const unresolvedPlotPoints = plotPoints.filter(p => p.status !== 'resolved');
    const storylineStatus = storylines.map(s => ({
      name: s.name,
      status: s.status,
      description: (s.description || '').substring(0, 200),
    }));

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `你是一位专业的小说规划师。根据当前小说状态，为下一章生成详细的情节规划。返回 JSON：
{
  "chapterTitle": "章节标题",
  "chapterOutline": "章节大纲（200字）",
  "keyBeats": ["节拍1", "节拍2", ...],
  "plotPointsToAdvance": ["需要推进的情节节点ID"],
  "foreshadowsToPlant": [{ "title": "新伏笔", "description": "描述" }],
  "foreshadowsToReveal": ["需要揭示的伏笔ID"],
  "characterFocus": ["需要聚焦的角色"],
  "tensionTarget": 50,
  "wordBudget": 3000,
  "pacingNote": "节奏建议"
}`,
          userPrompt: JSON.stringify({
            next_chapter_number: nextChapterNumber,
            recent_chapters: recentChapterSummaries,
            active_plot_points: unresolvedPlotPoints.map(p => ({ id: p.id, title: p.title, type: p.type })),
            active_storylines: storylineStatus,
            active_arcs: activeArcs.map(a => ({ name: a.name, progress: a.progress || 0 })),
            active_foreshadows_count: activeForeshadows.length,
          }),
          temperature: 0.5,
          maxTokens: 2000,
        }),
      });

      if (!response.ok) {
        this.logger.warn('LLM planNextChapter failed, returning fallback');
        return this.fallbackChapterPlan(novelId, nextChapterNumber);
      }

      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return this.fallbackChapterPlan(novelId, nextChapterNumber);

      const plan = JSON.parse(jsonMatch[0]);
      return {
        novelId,
        chapterNumber: nextChapterNumber,
        ...plan,
        plannedAt: new Date().toISOString(),
      };
    } catch (err: any) {
      this.logger.warn(`planNextChapter failed: ${err.message}`);
      return this.fallbackChapterPlan(novelId, nextChapterNumber);
    }
  }

  private fallbackChapterPlan(novelId: string, chapterNumber: number) {
    return {
      novelId,
      chapterNumber,
      chapterTitle: `第 ${chapterNumber} 章`,
      chapterOutline: '继续推进主线情节，深化角色发展',
      keyBeats: ['开场', '发展', '转折', '收尾'],
      plotPointsToAdvance: [],
      foreshadowsToPlant: [],
      foreshadowsToReveal: [],
      characterFocus: [],
      tensionTarget: 50,
      wordBudget: 3000,
      pacingNote: '标准节奏',
      plannedAt: new Date().toISOString(),
    };
  }

  /**
   * 计划-执行对比：检测实际章节是否偏离了计划
   */
  async reconcilePlanVsExecution(
    novelId: string,
    chapterId: string,
    chapterContent: string,
    planJson: string,
    userId: string,
  ) {
    await this.checkNovel(novelId, userId);
    const chapter = await this.chapterRepo.findOneBy({ id: chapterId, novelId });
    if (!chapter) throw new NotFoundException('Chapter not found');

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `你是一位质量控制专家。对比章节计划与实际执行，分析偏离程度。返回 JSON：
{
  "adherenceScore": 85,
  "deviations": ["偏离1", "偏离2"],
  "unplannedElements": ["意外元素1"],
  "missedElements": ["遗漏元素1"],
  "suggestions": ["建议1"],
  "needsReplan": false
}`,
          userPrompt: JSON.stringify({
            chapter_title: chapter.title,
            chapter_content: (chapterContent || chapter.content || '').substring(0, 5000),
            plan: planJson,
          }),
          temperature: 0.3,
          maxTokens: 1500,
        }),
      });

      if (!response.ok) {
        return { adherenceScore: 50, deviations: [], unplannedElements: [], missedElements: [], suggestions: ['无法自动分析'], needsReplan: false };
      }

      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        return { adherenceScore: 50, deviations: [], unplannedElements: [], missedElements: [], suggestions: ['分析结果解析失败'], needsReplan: false };
      }

      return JSON.parse(jsonMatch[0]);
    } catch (err: any) {
      this.logger.warn(`reconcilePlanVsExecution failed: ${err.message}`);
      return { adherenceScore: 50, deviations: [], unplannedElements: [], missedElements: [], suggestions: ['分析服务不可用'], needsReplan: false };
    }
  }

  /**
   * 多故事线编织建议：分析如何在下一章中同时推进多条故事线
   */
  async weaveStorylines(novelId: string, targetChapterNumber: number, userId: string) {
    await this.checkNovel(novelId, userId);
    const storylines = await this.findAllStorylines(novelId, userId);
    const activeStorylines = storylines.filter(s => s.status === 'active' || s.status === 'ongoing');

    if (activeStorylines.length <= 1) {
      return { novelId, chapterNumber: targetChapterNumber, weavePlan: '只有一条故事线，无需编织', assignments: [] };
    }

    try {
      const response = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `你是多线程叙事专家。为下一章规划多条故事线的编织方案。返回 JSON：
{
  "weavePlan": "编织策略描述",
  "assignments": [
    { "storylineId": "ID", "storylineName": "名称", "sceneCount": 2, "focusDescription": "本章聚焦描述", "wordAllocation": 800 }
  ],
  "transitionNotes": ["过渡建议1"],
  "conflictWarnings": ["潜在冲突"]
}`,
          userPrompt: JSON.stringify({
            chapter_number: targetChapterNumber,
            storylines: activeStorylines.map(s => ({
              id: s.id,
              name: s.name,
              description: (s.description || '').substring(0, 300),
              status: s.status,
            })),
          }),
          temperature: 0.5,
          maxTokens: 1500,
        }),
      });

      if (!response.ok) {
        return { novelId, chapterNumber: targetChapterNumber, weavePlan: '引擎不可用', assignments: this.evenSplitWeave(activeStorylines) };
      }

      const data = await response.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        return { novelId, chapterNumber: targetChapterNumber, weavePlan: '解析失败', assignments: this.evenSplitWeave(activeStorylines) };
      }

      return JSON.parse(jsonMatch[0]);
    } catch (err: any) {
      this.logger.warn(`weaveStorylines failed: ${err.message}`);
      return { novelId, chapterNumber: targetChapterNumber, weavePlan: '编织分析不可用', assignments: this.evenSplitWeave(activeStorylines) };
    }
  }

  private evenSplitWeave(storylines: any[]) {
    const perStoryline = Math.floor(2000 / storylines.length);
    return storylines.map(s => ({
      storylineId: s.id,
      storylineName: s.name,
      sceneCount: 1,
      focusDescription: '均匀分配',
      wordAllocation: perStoryline,
    }));
  }

  /**
   * 情节弧进度跟踪
   */
  async arcProgressTracking(novelId: string, userId: string) {
    await this.checkNovel(novelId, userId);
    const arcs = await this.plotArcRepo.find({ where: { novelId, userId } });
    const chapters = await this.chapterRepo.find({
      where: { novelId },
      order: { number: 'ASC' },
      select: ['number'],
    });
    const totalChapters = chapters.length;

    const arcReports = arcs.map(arc => {
      const totalBeats = arc.totalBeats || 10;
      const completedBeats = arc.completedBeats || 0;
      const progress = totalBeats > 0 ? Math.round((completedBeats / totalBeats) * 100) : 0;
      const expectedProgress = totalChapters > 0
        ? Math.round(Math.min(100, (totalChapters / (arc.targetChapters || 20)) * 100))
        : 0;

      return {
        arcId: arc.id,
        arcName: arc.name,
        progress,
        expectedProgress,
        onTrack: progress >= expectedProgress - 10,
        completedBeats,
        totalBeats,
        status: arc.status,
        suggestion: progress < expectedProgress - 20
          ? `情节弧"${arc.name}"进度落后，建议加速推进`
          : progress > expectedProgress + 20
            ? `情节弧"${arc.name}"进度超前，检查是否过于仓促`
            : `情节弧"${arc.name}"进度正常`,
      };
    });

    return { novelId, totalChapters, arcReports };
  }

  /**
   * 伏笔揭示时机规划
   */
  async foreshadowPayoffScheduling(novelId: string, userId: string) {
    await this.checkNovel(novelId, userId);
    const activeForeshadows = await this.getActiveForeshadows(novelId, userId);
    const chapters = await this.chapterRepo.find({
      where: { novelId },
      order: { number: 'ASC' },
      select: ['number', 'title', 'tensionScore'],
    });
    const currentChapter = chapters.length > 0 ? chapters[chapters.length - 1].number : 0;

    const schedule = activeForeshadows.map(f => {
      const plantChapterNum = f.plantChapterId ? parseInt(f.plantChapterId) || currentChapter : currentChapter;
      const idealRevealChapter = plantChapterNum + (f.expectedRevealAfter || 5);

      const urgency = idealRevealChapter <= currentChapter ? 'overdue'
        : idealRevealChapter <= currentChapter + 2 ? 'urgent'
          : idealRevealChapter <= currentChapter + 5 ? 'planned'
            : 'distant';

      return {
        foreshadowId: f.id,
        foreshadowTitle: f.title,
        severity: f.severity,
        plantedChapter: plantChapterNum,
        idealRevealChapter,
        urgency,
        suggestedApproach: urgency === 'overdue' ? '立即安排揭示'
          : urgency === 'urgent' ? '在接下来2章内揭示'
            : urgency === 'planned' ? `在第${idealRevealChapter}章左右揭示`
              : '可适当延后',
      };
    });

    return {
      novelId,
      currentChapter,
      activeForeshadowsCount: activeForeshadows.length,
      schedule: schedule.sort((a, b) => {
        const order = { overdue: 0, urgent: 1, planned: 2, distant: 3 };
        return (order[a.urgency] || 4) - (order[b.urgency] || 4);
      }),
    };
  }
}
