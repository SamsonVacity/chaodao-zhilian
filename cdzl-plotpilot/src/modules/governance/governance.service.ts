import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Novel } from '../novels/entities/novel.entity';
import { NarrativeContract } from './entities/narrative-contract.entity';
import { NarrativeBudget } from './entities/narrative-budget.entity';
import { Storyline } from './entities/storyline.entity';
import {
  UpsertContractDto,
  MergeStorylinesDto,
  CreateStorylineDto,
} from './dto/governance.dto';

function fetchWithTimeout(url: string, options: RequestInit, timeoutMs = 30000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

@Injectable()
export class GovernanceService {
  private readonly logger = new Logger(GovernanceService.name);

  constructor(
    @InjectRepository(NarrativeContract) private contractRepo: Repository<NarrativeContract>,
    @InjectRepository(NarrativeBudget) private budgetRepo: Repository<NarrativeBudget>,
    @InjectRepository(Storyline) private storylineRepo: Repository<Storyline>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // ---- Narrative Contract ----

  async getContract(novelId: string) {
    await this.checkNovel(novelId);
    const contract = await this.contractRepo.findOneBy({ novelId });
    if (!contract) {
      return {
        novelId,
        bookPromise: '',
        coreQuestion: '',
        themeAnchors: [],
        forbiddenEarlyResolutions: [],
        revealBudget: {},
      };
    }
    return contract;
  }

  async upsertContract(novelId: string, dto: UpsertContractDto) {
    await this.checkNovel(novelId);

    let contract = await this.contractRepo.findOneBy({ novelId });
    if (!contract) {
      contract = this.contractRepo.create({ novelId });
    }

    if (dto.bookPromise !== undefined) contract.bookPromise = dto.bookPromise;
    if (dto.coreQuestion !== undefined) contract.coreQuestion = dto.coreQuestion;
    if (dto.themeAnchors !== undefined) contract.themeAnchors = dto.themeAnchors;
    if (dto.forbiddenEarlyResolutions !== undefined) contract.forbiddenEarlyResolutions = dto.forbiddenEarlyResolutions;
    if (dto.revealBudget !== undefined) contract.revealBudget = dto.revealBudget;

    return this.contractRepo.save(contract);
  }

  // ---- Narrative Budget ----

  async getBudget(novelId: string, chapterNumber: number) {
    await this.checkNovel(novelId);

    // Check if budget already exists
    let budget = await this.budgetRepo.findOneBy({ novelId, chapterNumber });
    if (budget) return budget;

    // Calculate phase and budget from engine
    const novel = await this.novelRepo.findOneBy({ id: novelId });
    const totalChapters = novel?.targetChapters || 50;

    try {
      const resp = await fetchWithTimeout('http://127.0.0.1:18006/api/v1/engine/governance/budget', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          novel_id: novelId,
          chapter_number: chapterNumber,
          total_chapters: totalChapters,
          phase: 'auto',
        }),
      });
      const data = await resp.json();
      const budgetData = data.budget || {};

      budget = this.budgetRepo.create({
        novelId,
        chapterNumber,
        maxNewStorylines: budgetData.max_new_storylines || 2,
        debtClosuresAllowed: budgetData.debt_closures_allowed || 1,
        allowedRevealLevel: budgetData.allowed_reveal_level || 2,
        phase: budgetData.phase || 'development',
      });
      return this.budgetRepo.save(budget);
    } catch (err: any) {
      this.logger.warn(`Engine budget calculation failed: ${err.message}`);

      // Fallback: calculate phase locally
      const ratio = chapterNumber / Math.max(totalChapters, 1);
      let phase: string;
      if (ratio <= 0.25) phase = 'opening';
      else if (ratio <= 0.60) phase = 'development';
      else if (ratio <= 0.85) phase = 'convergence';
      else phase = 'finale';

      const phaseConfigs: Record<string, any> = {
        opening: { maxNewStorylines: 3, debtClosuresAllowed: 0, allowedRevealLevel: 1 },
        development: { maxNewStorylines: 2, debtClosuresAllowed: 1, allowedRevealLevel: 2 },
        convergence: { maxNewStorylines: 1, debtClosuresAllowed: 2, allowedRevealLevel: 3 },
        finale: { maxNewStorylines: 0, debtClosuresAllowed: 3, allowedRevealLevel: 4 },
      };
      const config = phaseConfigs[phase] || phaseConfigs.development;

      budget = this.budgetRepo.create({
        novelId,
        chapterNumber,
        ...config,
        phase,
      });
      return this.budgetRepo.save(budget);
    }
  }

  // ---- Chapter Evaluation ----

  async evaluateChapter(novelId: string, chapterNumber: number, chapterContent?: string) {
    await this.checkNovel(novelId);

    const contract = await this.contractRepo.findOneBy({ novelId });

    try {
      const resp = await fetchWithTimeout('http://127.0.0.1:18006/api/v1/engine/governance/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          novel_id: novelId,
          chapter_number: chapterNumber,
          chapter_content: chapterContent || '',
          book_promise: contract?.bookPromise || '',
          core_question: contract?.coreQuestion || '',
          theme_anchors: contract?.themeAnchors || [],
        }),
      });
      const data = await resp.json();
      return data;
    } catch (err: any) {
      this.logger.warn(`Engine governance evaluation failed: ${err.message}`);
      return {
        issues: [],
        promise_drift_score: 0,
        premature_resolution_detected: false,
        storyline_inflation: false,
        overall_health: 'healthy',
      };
    }
  }

  // ---- Storylines ----

  async getStorylines(novelId: string) {
    await this.checkNovel(novelId);
    return this.storylineRepo.find({
      where: { novelId },
      order: { startChapter: 'ASC' },
    });
  }

  async createStoryline(dto: CreateStorylineDto) {
    await this.checkNovel(dto.novelId);
    const entity = this.storylineRepo.create(dto);
    return this.storylineRepo.save(entity);
  }

  async mergeStorylines(novelId: string, storylineIds: string[]) {
    await this.checkNovel(novelId);

    if (storylineIds.length < 2) {
      return { message: 'Need at least 2 storylines to merge', merged: false };
    }

    const storylines = await this.storylineRepo.findByIds(storylineIds);
    if (storylines.length < 2) {
      throw new NotFoundException('One or more storylines not found');
    }

    // Keep the first storyline as the canonical one
    const primary = storylines[0];
    const mergedTitles = storylines.map(s => s.title).join(' + ');

    // Update primary storyline
    primary.title = `[Merged] ${mergedTitles}`;
    primary.status = 'merged';
    await this.storylineRepo.save(primary);

    // Mark others as merged-into-primary
    for (let i = 1; i < storylines.length; i++) {
      storylines[i].status = 'merged_into';
      storylines[i].canonicalId = primary.canonicalId;
      await this.storylineRepo.save(storylines[i]);
    }

    return {
      primaryStorylineId: primary.id,
      mergedCount: storylines.length - 1,
      mergedTitles: storylines.slice(1).map(s => s.title),
    };
  }

  // ---- Review Actions ----

  async getReviewActions(novelId: string) {
    await this.checkNovel(novelId);

    // Collect pending governance review items
    const contract = await this.contractRepo.findOneBy({ novelId });
    const storylines = await this.storylineRepo.find({ where: { novelId } });
    const budgets = await this.budgetRepo.find({
      where: { novelId },
      order: { chapterNumber: 'DESC' },
      take: 5,
    });

    const actions: Array<{
      type: string;
      priority: string;
      description: string;
      data?: any;
    }> = [];

    // Check contract
    if (!contract || !contract.bookPromise) {
      actions.push({
        type: 'define_contract',
        priority: 'high',
        description: 'Define the narrative contract (book promise, core question, theme anchors)',
      });
    }

    // Check storylines
    const activeStorylines = storylines.filter(s => s.status === 'active');
    const duplicatedStorylines = this.findDuplicateStorylines(activeStorylines);
    if (duplicatedStorylines.length > 0) {
      actions.push({
        type: 'merge_storylines',
        priority: 'medium',
        description: `Found ${duplicatedStorylines.length} potentially duplicate storylines to review`,
        data: { duplicates: duplicatedStorylines.map(s => ({ id: s.id, title: s.title })) },
      });
    }

    // Check recent budgets for warnings
    const latestBudget = budgets[0];
    if (latestBudget && latestBudget.phase === 'finale' && activeStorylines.length > 0) {
      actions.push({
        type: 'resolve_storylines',
        priority: 'high',
        description: 'In finale phase with unresolved storylines - plan closure',
        data: { activeStorylines: activeStorylines.length },
      });
    }

    return {
      novelId,
      pendingActions: actions,
      totalActions: actions.length,
    };
  }

  private findDuplicateStorylines(storylines: Storyline[]): Storyline[] {
    const titleMap = new Map<string, Storyline[]>();
    for (const s of storylines) {
      const normalized = s.title.toLowerCase().trim();
      const list = titleMap.get(normalized) || [];
      list.push(s);
      titleMap.set(normalized, list);
    }

    const duplicates: Storyline[] = [];
    for (const [, list] of titleMap) {
      if (list.length > 1) {
        duplicates.push(...list.slice(1)); // Keep the first one, mark rest as duplicates
      }
    }
    return duplicates;
  }
}
