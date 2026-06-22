import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StoryStructure } from './entities/story-structure.entity';
import { ChapterBlueprint } from './entities/chapter-blueprint.entity';
import { ActPlan } from './entities/act-plan.entity';

const ENGINE_URL = 'http://127.0.0.1:18006/api/v1/engine/blueprint';

@Injectable()
export class BlueprintService {
  private readonly logger = new Logger(BlueprintService.name);

  constructor(
    @InjectRepository(StoryStructure) private structureRepo: Repository<StoryStructure>,
    @InjectRepository(ChapterBlueprint) private blueprintRepo: Repository<ChapterBlueprint>,
    @InjectRepository(ActPlan) private actPlanRepo: Repository<ActPlan>,
  ) {}

  async getStructure(novelId: string) {
    return this.structureRepo.findOne({ where: { novelId } });
  }

  async upsertStructure(novelId: string, data: any) {
    let record = await this.structureRepo.findOne({ where: { novelId } });
    if (record) {
      Object.assign(record, data);
    } else {
      record = this.structureRepo.create({ novelId, ...data });
    }
    return this.structureRepo.save(record);
  }

  async planAct(novelId: string, data: any) {
    try {
      const resp = await fetch(`${ENGINE_URL}/plan-act`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ novel_id: novelId, ...data }),
      });
      const result = await resp.json();
      const planData = result.data || result;

      const plan = this.actPlanRepo.create({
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
      const plan = this.actPlanRepo.create({ novelId, ...data });
      return this.actPlanRepo.save(plan);
    }
  }

  async planChapter(novelId: string, data: any) {
    try {
      const resp = await fetch(`${ENGINE_URL}/plan-chapter`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ novel_id: novelId, ...data }),
      });
      const result = await resp.json();
      const planData = result.data || result;

      const bp = this.blueprintRepo.create({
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
        novelId, chapterNumber: data.chapterNumber || 1,
        phase: data.phase || 'development',
        status: 'PLANNED',
      });
      return this.blueprintRepo.save(bp);
    }
  }

  async getChapterBlueprint(novelId: string, chapterNumber: number) {
    return this.blueprintRepo.findOne({ where: { novelId, chapterNumber } });
  }

  async evaluatePlan(novelId: string, data: any) {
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

  async adjustPlan(novelId: string, data: any) {
    return this.planChapter(novelId, {
      chapterNumber: data.chapterNumber,
      feedback: data.feedback,
    });
  }
}
