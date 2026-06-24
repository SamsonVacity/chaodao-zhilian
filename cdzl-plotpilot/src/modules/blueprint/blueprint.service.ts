import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StoryStructure } from './entities/story-structure.entity';
import { ChapterBlueprint } from './entities/chapter-blueprint.entity';
import { ActPlan } from './entities/act-plan.entity';

const ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/blueprint';
const LLM_ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/llm/generate';

@Injectable()
export class BlueprintService {
  private readonly logger = new Logger(BlueprintService.name);

  constructor(
    @InjectRepository(StoryStructure) private structureRepo: Repository<StoryStructure>,
    @InjectRepository(ChapterBlueprint) private blueprintRepo: Repository<ChapterBlueprint>,
    @InjectRepository(ActPlan) private actPlanRepo: Repository<ActPlan>,
  ) {}

  async getStructure(userId: string, novelId: string) {
    return this.structureRepo.findOne({ where: { userId, novelId } });
  }

  async upsertStructure(userId: string, novelId: string, data: any) {
    let record = await this.structureRepo.findOne({ where: { userId, novelId } });
    if (record) {
      Object.assign(record, data);
    } else {
      record = this.structureRepo.create({ userId, novelId, ...data } as unknown as StoryStructure);
    }
    return this.structureRepo.save(record);
  }

  async planAct(userId: string, novelId: string, data: any) {
    try {
      const resp = await fetch(`${ENGINE_URL}/plan-act`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ novel_id: novelId, ...data }),
      });
      const result = await resp.json();
      const planData = result.data || result;

      const plan = this.actPlanRepo.create({
        userId,
        novelId,
        actNumber: data.actNumber || 1,
        startChapter: data.startChapter || 1,
        endChapter: data.endChapter || 10,
        majorEvents: planData.major_events || [],
        characterArcs: planData.character_arcs || [],
        themesExplored: planData.themes || [],
      });
      return this.actPlanRepo.save(plan);
    } catch (e) {
      // fallback
      const plan = this.actPlanRepo.create({ userId, novelId, ...data });
      return this.actPlanRepo.save(plan);
    }
  }

  async planChapter(userId: string, novelId: string, data: any) {
    try {
      const resp = await fetch(`${ENGINE_URL}/plan-chapter`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ novel_id: novelId, ...data }),
      });
      const result = await resp.json();
      const planData = result.data || result;

      const bp = this.blueprintRepo.create({
        userId,
        novelId,
        chapterNumber: data.chapterNumber || 1,
        phase: planData.phase || data.phase || 'development',
        beatContract: planData.beat_contract || {},
        foreshadowInjections: planData.foreshadow_injections || [],
        characterFocus: planData.character_focus || data.characterFocus || {},
        wordBudget: planData.word_budget || 3000,
        status: 'PLANNED',
      });
      return this.blueprintRepo.save(bp);
    } catch (e) {
      const bp = this.blueprintRepo.create({
        userId, novelId, chapterNumber: data.chapterNumber || 1,
        phase: data.phase || 'development',
        status: 'PLANNED',
      });
      return this.blueprintRepo.save(bp);
    }
  }

  async getChapterBlueprint(userId: string, novelId: string, chapterNumber: number) {
    return this.blueprintRepo.findOne({ where: { userId, novelId, chapterNumber } });
  }

  async evaluatePlan(userId: string, novelId: string, data: any) {
    try {
      const resp = await fetch(`${ENGINE_URL}/evaluate`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ novel_id: novelId, ...data }),
      });
      return resp.json();
    } catch (e) {
      return { code: 200, data: { compliance_score: 75, issues: [], suggestions: [] } };
    }
  }

  async adjustPlan(userId: string, novelId: string, data: any) {
    return this.planChapter(userId, novelId, {
      chapterNumber: data.chapterNumber,
      feedback: data.feedback,
    });
  }

  // ========================================================================
  // P0 补强：完整蓝图系统
  // ========================================================================

  /**
   * 生成完整小说蓝图（三幕/四幕结构）
   */
  async generateFullBlueprint(userId: string, novelId: string, novelTitle: string, novelDescription: string, totalChapters: number = 30) {
    try {
      const resp = await fetch(LLM_ENGINE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt: `你是小说结构大师。为小说生成完整的三幕结构蓝图。返回 JSON：
{
  "structure": "three-act",
  "acts": [
    {
      "actNumber": 1,
      "actName": "第一幕：建置",
      "startChapter": 1,
      "endChapter": 10,
      "goal": "建立世界观和角色，引入核心冲突",
      "keyMilestones": ["里程碑1", "里程碑2"],
      "climaxEvent": "第一幕高潮事件"
    }
  ],
  "globalTensionCurve": [30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90],
  "pacingStrategy": "节奏策略描述",
  "narrativeHooks": ["钩子1", "钩子2"]
}`,
          userPrompt: JSON.stringify({
            novel_title: novelTitle,
            novel_description: (novelDescription || '').substring(0, 1000),
            total_chapters: totalChapters,
          }),
          temperature: 0.6,
          maxTokens: 3000,
        }),
      });

      if (!resp.ok) return this.defaultBlueprint(userId, novelId, totalChapters);

      const data = await resp.json();
      const text = data.text || data.output || '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return this.defaultBlueprint(userId, novelId, totalChapters);

      const blueprint = JSON.parse(jsonMatch[0]);

      // 保存结构
      await this.upsertStructure(userId, novelId, {
        structureType: blueprint.structure || 'three-act',
        totalChapters,
        globalTensionCurve: blueprint.globalTensionCurve || [],
        pacingStrategy: blueprint.pacingStrategy || '',
        narrativeHooks: blueprint.narrativeHooks || [],
      });

      // 保存每幕计划
      for (const act of (blueprint.acts || [])) {
        await this.actPlanRepo.save(this.actPlanRepo.create({
          userId,
          novelId,
          actNumber: act.actNumber,
          actName: act.actName || `第${act.actNumber}幕`,
          startChapter: act.startChapter,
          endChapter: act.endChapter,
          goal: act.goal || '',
          keyMilestones: act.keyMilestones || [],
          climaxEvent: act.climaxEvent || '',
        } as any));
      }

      return { novelId, ...blueprint, generatedAt: new Date().toISOString() };
    } catch (err: any) {
      this.logger.warn(`generateFullBlueprint failed: ${err.message}`);
      return this.defaultBlueprint(userId, novelId, totalChapters);
    }
  }

  private defaultBlueprint(userId: string, novelId: string, totalChapters: number) {
    const actSize = Math.ceil(totalChapters / 3);
    return {
      novelId,
      structure: 'three-act',
      acts: [
        { actNumber: 1, actName: '第一幕：建置', startChapter: 1, endChapter: actSize, goal: '建立世界观和角色', keyMilestones: [], climaxEvent: '' },
        { actNumber: 2, actName: '第二幕：对抗', startChapter: actSize + 1, endChapter: actSize * 2, goal: '冲突升级', keyMilestones: [], climaxEvent: '' },
        { actNumber: 3, actName: '第三幕：解决', startChapter: actSize * 2 + 1, endChapter: totalChapters, goal: '高潮和收尾', keyMilestones: [], climaxEvent: '' },
      ],
      globalTensionCurve: Array.from({ length: totalChapters }, (_, i) => Math.min(90, 30 + Math.round((i / totalChapters) * 60))),
      pacingStrategy: '标准三幕节奏',
      narrativeHooks: [],
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * 章节蓝图执行状态追踪
   */
  async trackBlueprintProgress(userId: string, novelId: string) {
    const blueprints = await this.blueprintRepo.find({
      where: { userId, novelId },
      order: { chapterNumber: 'ASC' },
    });

    const totalPlanned = blueprints.length;
    const completed = blueprints.filter(b => b.status === 'COMPLETED').length;
    const inProgress = blueprints.filter(b => b.status === 'IN_PROGRESS').length;
    const planned = blueprints.filter(b => b.status === 'PLANNED').length;
    const deviated = blueprints.filter(b => b.status === 'DEVIATED').length;

    return {
      novelId,
      totalPlanned,
      completed,
      inProgress,
      planned,
      deviated,
      completionRate: totalPlanned > 0 ? Math.round((completed / totalPlanned) * 100) : 0,
      chapters: blueprints.map(b => ({
        chapterNumber: b.chapterNumber,
        status: b.status,
        phase: b.phase,
        wordBudget: b.wordBudget,
        createdAt: b.createdAt,
      })),
    };
  }

  /**
   * 获取所有幕计划
   */
  async getActPlans(userId: string, novelId: string) {
    return this.actPlanRepo.find({
      where: { userId, novelId },
      order: { actNumber: 'ASC' },
    });
  }

  /**
   * 更新蓝图状态
   */
  async updateBlueprintStatus(userId: string, novelId: string, chapterNumber: number, status: string) {
    const bp = await this.blueprintRepo.findOne({ where: { userId, novelId, chapterNumber } });
    if (!bp) throw new NotFoundException('Chapter blueprint not found');
    bp.status = status;
    return this.blueprintRepo.save(bp);
  }
}
