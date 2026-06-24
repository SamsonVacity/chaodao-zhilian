import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Novel } from '../novels/entities/novel.entity';
import { NarrativeContract } from './entities/narrative-contract.entity';
import { NarrativeBudget } from './entities/narrative-budget.entity';
import { Storyline } from '../planning/entities/storyline.entity';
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

  async getContract(userId: string, novelId: string) {
    await this.checkNovel(novelId);
    const contract = await this.contractRepo.findOneBy({ novelId, userId });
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

  async upsertContract(userId: string, novelId: string, dto: UpsertContractDto) {
    await this.checkNovel(novelId);

    let contract = await this.contractRepo.findOneBy({ novelId, userId });
    if (!contract) {
      contract = this.contractRepo.create({ novelId, userId });
    }

    if (dto.bookPromise !== undefined) contract.bookPromise = dto.bookPromise;
    if (dto.coreQuestion !== undefined) contract.coreQuestion = dto.coreQuestion;
    if (dto.themeAnchors !== undefined) contract.themeAnchors = dto.themeAnchors;
    if (dto.forbiddenEarlyResolutions !== undefined) contract.forbiddenEarlyResolutions = dto.forbiddenEarlyResolutions;
    if (dto.revealBudget !== undefined) contract.revealBudget = dto.revealBudget;

    return this.contractRepo.save(contract);
  }

  // ---- Narrative Budget ----

  async getBudget(userId: string, novelId: string, chapterNumber: number) {
    await this.checkNovel(novelId);

    // Check if budget already exists
    let budget = await this.budgetRepo.findOneBy({ novelId, chapterNumber, userId });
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
        userId,
        novelId,
        chapterNumber,
        maxNewStorylines: budgetData.max_new_storylines || 2,
        debtClosuresAllowed: budgetData.debt_closures_allowed || 1,
        allowedRevealLevel: budgetData.allowed_reveal_level || 2,
        phase: budgetData.phase || 'development',
      } as unknown as NarrativeBudget);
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
        userId,
        novelId,
        chapterNumber,
        ...config,
        phase,
      } as unknown as NarrativeBudget);
      return this.budgetRepo.save(budget);
    }
  }

  // ---- Chapter Evaluation ----

  async evaluateChapter(userId: string, novelId: string, chapterNumber: number, chapterContent?: string) {
    await this.checkNovel(novelId);

    const contract = await this.contractRepo.findOneBy({ novelId, userId });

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

  async getStorylines(userId: string, novelId: string) {
    await this.checkNovel(novelId);
    return this.storylineRepo.find({
      where: { novelId, userId },
      order: { startChapter: 'ASC' },
    });
  }

  async createStoryline(userId: string, dto: CreateStorylineDto) {
    await this.checkNovel(dto.novelId);
    const entity = this.storylineRepo.create({ ...dto, userId });
    return this.storylineRepo.save(entity);
  }

  async mergeStorylines(userId: string, novelId: string, storylineIds: string[]) {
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

  async getReviewActions(userId: string, novelId: string) {
    await this.checkNovel(novelId);

    // Collect pending governance review items
    const contract = await this.contractRepo.findOneBy({ novelId, userId });
    const storylines = await this.storylineRepo.find({ where: { novelId, userId } });
    const budgets = await this.budgetRepo.find({
      where: { novelId, userId },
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

  // ========================================================================
  // P2 补强：治理规则检查
  // ========================================================================

  /**
   * 叙事契约合规检查：检查章节内容是否偏离契约
   */
  async narrativeContractCheck(userId: string, novelId: string, chapterContent: string): Promise<{
    passed: boolean;
    violations: Array<{ rule: string; severity: string; description: string; snippet?: string }>;
    score: number;
  }> {
    await this.checkNovel(novelId);
    const contract = await this.contractRepo.findOneBy({ novelId, userId });

    const violations: Array<{ rule: string; severity: string; description: string; snippet?: string }> = [];

    if (!contract) {
      return { passed: true, violations, score: 100 };
    }

    // 检查禁止提前揭示的线索
    if (contract.forbiddenEarlyResolutions && contract.forbiddenEarlyResolutions.length > 0) {
      for (const forbidden of contract.forbiddenEarlyResolutions) {
        const lowerContent = chapterContent.toLowerCase();
        const lowerForbidden = forbidden.toLowerCase();
        if (lowerContent.includes(lowerForbidden)) {
          // 提取上下文片段
          const idx = lowerContent.indexOf(lowerForbidden);
          const snippet = chapterContent.substring(Math.max(0, idx - 40), Math.min(chapterContent.length, idx + forbidden.length + 40));
          violations.push({
            rule: 'forbidden_early_resolution',
            severity: 'critical',
            description: `过早揭示禁项: "${forbidden}"`,
            snippet,
          });
        }
      }
    }

    // 检查主题锚点是否偏离
    if (contract.themeAnchors && contract.themeAnchors.length > 0) {
      const anchoredCount = contract.themeAnchors.filter((anchor: string) =>
        chapterContent.toLowerCase().includes(anchor.toLowerCase()),
      ).length;
      if (anchoredCount === 0 && chapterContent.length > 500) {
        violations.push({
          rule: 'theme_anchor_missing',
          severity: 'warning',
          description: `章节未提及任何主题锚点: ${contract.themeAnchors.join(', ')}`,
        });
      }
    }

    // 计算违规扣分
    const criticalCount = violations.filter(v => v.severity === 'critical').length;
    const warningCount = violations.filter(v => v.severity === 'warning').length;
    const score = Math.max(0, 100 - criticalCount * 30 - warningCount * 10);

    return {
      passed: criticalCount === 0,
      violations,
      score,
    };
  }

  /**
   * 治理规则检查：多维度治理规则校验
   */
  async governanceRuleCheck(userId: string, novelId: string, chapterNumber: number): Promise<{
    passed: boolean;
    checks: Array<{ rule: string; status: string; message: string; details?: any }>;
  }> {
    await this.checkNovel(novelId);

    const contract = await this.contractRepo.findOneBy({ novelId, userId });
    const budget = await this.budgetRepo.findOneBy({ novelId, chapterNumber, userId });
    const storylines = await this.storylineRepo.find({ where: { novelId, userId } });
    const checks: Array<{ rule: string; status: string; message: string; details?: any }> = [];

    // 规则 1: 契约存在性
    if (!contract || !contract.bookPromise) {
      checks.push({ rule: 'contract_defined', status: 'fail', message: '叙事契约未定义，建议先设定 book promise 和 core question' });
    } else {
      checks.push({ rule: 'contract_defined', status: 'pass', message: '叙事契约已定义' });
    }

    // 规则 2: 预算合规
    if (budget) {
      const activeStorylines = storylines.filter(s => s.status === 'active');
      if (activeStorylines.length > budget.maxNewStorylines + 1) {
        checks.push({
          rule: 'storyline_budget',
          status: 'fail',
          message: `活跃故事线 (${activeStorylines.length}) 超过预算上限 (${budget.maxNewStorylines + 1})`,
          details: { active: activeStorylines.length, max: budget.maxNewStorylines + 1 },
        });
      } else {
        checks.push({ rule: 'storyline_budget', status: 'pass', message: `活跃故事线 ${activeStorylines.length}，在预算内` });
      }
    } else {
      checks.push({ rule: 'storyline_budget', status: 'skip', message: '无章节预算数据，跳过' });
    }

    // 规则 3: 故事线健康度
    const activeStorylines = storylines.filter(s => s.status === 'active');
    const stalledStorylines = activeStorylines.filter(
      s => s.startChapter && s.startChapter < chapterNumber - 5,
    );
    if (stalledStorylines.length > 0) {
      checks.push({
        rule: 'storyline_health',
        status: 'warning',
        message: `${stalledStorylines.length} 条故事线可能停滞（超过 5 章未推进）`,
        details: { stalled: stalledStorylines.map(s => s.title) },
      });
    } else {
      checks.push({ rule: 'storyline_health', status: 'pass', message: '故事线健康度正常' });
    }

    // 规则 4: 揭示预算
    if (contract?.revealBudget && typeof contract.revealBudget === 'object') {
      const revealKeys = Object.keys(contract.revealBudget);
      checks.push({
        rule: 'reveal_budget',
        status: 'pass',
        message: `揭示预算已设定: ${revealKeys.join(', ')}`,
        details: contract.revealBudget,
      });
    } else {
      checks.push({ rule: 'reveal_budget', status: 'info', message: '未设定揭示预算，建议为关键线索规划揭示节奏' });
    }

    const failCount = checks.filter(c => c.status === 'fail').length;
    return { passed: failCount === 0, checks };
  }

  /**
   * 检查主题锚点是否偏离
   */
  async checkThemeAnchors(userId: string, novelId: string, chapterContent: string): Promise<{
    aligned: boolean;
    anchoredThemes: string[];
    missingThemes: string[];
    driftScore: number;
  }> {
    await this.checkNovel(novelId);
    const contract = await this.contractRepo.findOneBy({ novelId, userId });

    if (!contract?.themeAnchors || contract.themeAnchors.length === 0) {
      return { aligned: true, anchoredThemes: [], missingThemes: [], driftScore: 0 };
    }

    const lowerContent = chapterContent.toLowerCase();
    const anchoredThemes: string[] = [];
    const missingThemes: string[] = [];

    for (const anchor of contract.themeAnchors) {
      if (lowerContent.includes(anchor.toLowerCase())) {
        anchoredThemes.push(anchor);
      } else {
        missingThemes.push(anchor);
      }
    }

    const driftScore = contract.themeAnchors.length > 0
      ? Math.round((missingThemes.length / contract.themeAnchors.length) * 100)
      : 0;

    return {
      aligned: missingThemes.length === 0,
      anchoredThemes,
      missingThemes,
      driftScore,
    };
  }

  /**
   * 获取叙事预算汇总（趋势分析）
   */
  async getBudgetSummary(userId: string, novelId: string): Promise<{
    totalChapters: number;
    budgets: Array<{ chapter: number; phase: string; maxStorylines: number; debtClosures: number; revealLevel: number }>;
    phaseDistribution: Record<string, number>;
  }> {
    await this.checkNovel(novelId);
    const budgets = await this.budgetRepo.find({
      where: { novelId, userId },
      order: { chapterNumber: 'ASC' },
    });

    const phaseDistribution: Record<string, number> = {};
    const summary = budgets.map(b => {
      phaseDistribution[b.phase] = (phaseDistribution[b.phase] || 0) + 1;
      return {
        chapter: b.chapterNumber,
        phase: b.phase,
        maxStorylines: b.maxNewStorylines,
        debtClosures: b.debtClosuresAllowed,
        revealLevel: b.allowedRevealLevel,
      };
    });

    return {
      totalChapters: budgets.length,
      budgets: summary,
      phaseDistribution,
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
