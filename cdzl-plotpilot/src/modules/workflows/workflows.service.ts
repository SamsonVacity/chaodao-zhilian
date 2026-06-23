import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Workflow } from './entities/workflow.entity';
import { WorkflowRun } from './entities/workflow-run.entity';
import { GovernanceRule } from './entities/governance-rule.entity';
import { GovernanceCheck } from './entities/governance-check.entity';
import { ChapterBudget } from './entities/chapter-budget.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { CreateWorkflowDto } from './dto/create-workflow.dto';
import { UpdateWorkflowDto } from './dto/update-workflow.dto';
import { RunWorkflowDto } from './dto/run-workflow.dto';
import { CreateGovernanceRuleDto } from './dto/create-governance-rule.dto';
import { UpdateGovernanceRuleDto } from './dto/update-governance-rule.dto';
import { RunGovernanceCheckDto } from './dto/governance-check.dto';
import { CreateChapterBudgetDto } from './dto/create-chapter-budget.dto';
import { UpdateChapterBudgetDto } from './dto/update-chapter-budget.dto';
import { GovernanceService } from './governance.service';
import { WorkflowEngineService } from './workflow-engine.service';
import {
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

@Injectable()
export class WorkflowsService {
  constructor(
    @InjectRepository(Workflow)
    private readonly workflowRepository: Repository<Workflow>,
    @InjectRepository(WorkflowRun)
    private readonly runRepository: Repository<WorkflowRun>,
    @InjectRepository(GovernanceRule)
    private readonly ruleRepository: Repository<GovernanceRule>,
    @InjectRepository(GovernanceCheck)
    private readonly checkRepository: Repository<GovernanceCheck>,
    @InjectRepository(ChapterBudget)
    private readonly budgetRepository: Repository<ChapterBudget>,
    @InjectRepository(Chapter)
    private readonly chapterRepository: Repository<Chapter>,
    private readonly governanceService: GovernanceService,
    private readonly workflowEngine: WorkflowEngineService,
  ) {}

  // ================================
  // Workflows CRUD
  // ================================

  async findByNovel(userId: string, novelId: string): Promise<Workflow[]> {
    return this.workflowRepository.find({
      where: { userId, novelId },
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(userId: string, id: string): Promise<Workflow> {
    const workflow = await this.workflowRepository.findOne({
      where: { userId, id },
    });
    if (!workflow) {
      throw new NotFoundException(`Workflow with id ${id} not found`);
    }
    return workflow;
  }

  async create(userId: string, novelId: string, dto: CreateWorkflowDto): Promise<Workflow> {
    const workflow = this.workflowRepository.create({
      ...dto,
      userId,
      novelId,
    });
    return this.workflowRepository.save(workflow);
  }

  async update(userId: string, id: string, dto: UpdateWorkflowDto): Promise<Workflow> {
    const workflow = await this.findOne(userId, id);
    Object.assign(workflow, dto);
    return this.workflowRepository.save(workflow);
  }

  async remove(userId: string, id: string): Promise<void> {
    const workflow = await this.findOne(userId, id);
    await this.workflowRepository.remove(workflow);
  }

  // ================================
  // Workflow Execution
  // ================================

  async executeWorkflow(
    userId: string,
    workflowId: string,
    dto: RunWorkflowDto,
  ): Promise<WorkflowRun> {
    const workflow = await this.findOne(userId, workflowId);

    if (!workflow.isActive) {
      throw new BadRequestException('Workflow is not active');
    }

    // Validate chapter if provided
    if (dto.chapterId) {
      const chapter = await this.chapterRepository.findOne({
        where: { id: dto.chapterId },
      });
      if (!chapter) {
        throw new NotFoundException(
          `Chapter with id ${dto.chapterId} not found`,
        );
      }
    }

    // Create run record
    const run = this.runRepository.create({
      workflowId: workflow.id,
      novelId: workflow.novelId,
      chapterId: dto.chapterId || null,
      status: 'running',
      startedAt: new Date(),
    });
    const savedRun = await this.runRepository.save(run);

    try {
      // Execute workflow steps via engine
      const result = await this.workflowEngine.executeSteps(
        workflow,
        savedRun,
        dto.context || {},
      );

      savedRun.status = 'completed';
      savedRun.completedAt = new Date();
      savedRun.outputs = result.outputs || {};
      savedRun.stepResults = result.stepResults || [];
      savedRun.currentStepIndex = (workflow.steps || []).length;
    } catch (error: any) {
      savedRun.status = 'failed';
      savedRun.completedAt = new Date();
      savedRun.errorMessage = error.message || 'Unknown error';
      savedRun.currentStepIndex = savedRun.currentStepIndex;
    }

    return this.runRepository.save(savedRun);
  }

  async getWorkflowRuns(userId: string, workflowId: string): Promise<WorkflowRun[]> {
    return this.runRepository.find({
      where: { userId, workflowId },
      order: { createdAt: 'DESC' },
      relations: ['chapter'],
    });
  }

  async getRunDetail(userId: string, runId: string): Promise<WorkflowRun> {
    const run = await this.runRepository.findOne({
      where: { userId, id: runId },
      relations: ['workflow', 'chapter'],
    });
    if (!run) {
      throw new NotFoundException(`Workflow run with id ${runId} not found`);
    }
    return run;
  }

  // ================================
  // Governance Rules CRUD
  // ================================

  async findRulesByNovel(userId: string, novelId: string): Promise<GovernanceRule[]> {
    return this.ruleRepository.find({
      where: { userId, novelId },
      order: { priority: 'ASC' },
    });
  }

  async findRuleById(userId: string, id: string): Promise<GovernanceRule> {
    const rule = await this.ruleRepository.findOne({ where: { userId, id } });
    if (!rule) {
      throw new NotFoundException(`Governance rule with id ${id} not found`);
    }
    return rule;
  }

  async createRule(
    userId: string,
    novelId: string,
    dto: CreateGovernanceRuleDto,
  ): Promise<GovernanceRule> {
    const rule = this.ruleRepository.create({ ...dto, userId, novelId });
    return this.ruleRepository.save(rule);
  }

  async updateRule(
    userId: string,
    id: string,
    dto: UpdateGovernanceRuleDto,
  ): Promise<GovernanceRule> {
    const rule = await this.findRuleById(userId, id);
    Object.assign(rule, dto);
    return this.ruleRepository.save(rule);
  }

  async deleteRule(userId: string, id: string): Promise<void> {
    const rule = await this.findRuleById(userId, id);
    await this.ruleRepository.remove(rule);
  }

  // ================================
  // Governance Checks
  // ================================

  async runGovernanceCheck(
    userId: string,
    novelId: string,
    dto: RunGovernanceCheckDto,
  ): Promise<GovernanceCheck[]> {
    // Get the chapter
    const chapter = await this.chapterRepository.findOne({
      where: { id: dto.chapterId, novelId },
    });
    if (!chapter) {
      throw new NotFoundException(
        `Chapter with id ${dto.chapterId} not found`,
      );
    }

    // Get applicable rules
    let rules: GovernanceRule[];
    if (dto.ruleId) {
      const rule = await this.findRuleById(userId, dto.ruleId);
      rules = [rule];
    } else {
      rules = await this.findRulesByNovel(userId, novelId);
    }

    const activeRules = rules.filter((r) => r.isActive);
    if (activeRules.length === 0) {
      throw new BadRequestException('No active governance rules found');
    }

    // Run checks
    const results = await this.governanceService.runChecks(
      novelId,
      chapter,
      activeRules,
      dto.checkType,
      dto.content,
    );

    return results;
  }

  async findChecks(
    userId: string,
    novelId: string,
    chapterId?: string,
  ): Promise<GovernanceCheck[]> {
    const where: any = { userId, novelId };
    if (chapterId) {
      where.chapterId = chapterId;
    }

    return this.checkRepository.find({
      where,
      order: { createdAt: 'DESC' },
      relations: ['rule', 'chapter'],
    });
  }

  // ================================
  // Chapter Budgets CRUD
  // ================================

  async getBudget(
    userId: string,
    novelId: string,
    chapterId?: string,
  ): Promise<ChapterBudget | null> {
    const where: any = { userId, novelId };
    if (chapterId) {
      where.chapterId = chapterId;
    }
    return this.budgetRepository.findOne({ where });
  }

  async createBudget(
    userId: string,
    novelId: string,
    dto: CreateChapterBudgetDto,
  ): Promise<ChapterBudget> {
    // Validate chapter if specified
    if (dto.chapterId) {
      const chapter = await this.chapterRepository.findOne({
        where: { id: dto.chapterId, novelId },
      });
      if (!chapter) {
        throw new NotFoundException(
          `Chapter with id ${dto.chapterId} not found`,
        );
      }
    }

    const budget = this.budgetRepository.create({ ...dto, userId, novelId });
    return this.budgetRepository.save(budget);
  }

  async updateBudget(
    userId: string,
    id: string,
    dto: UpdateChapterBudgetDto,
  ): Promise<ChapterBudget> {
    const budget = await this.budgetRepository.findOne({ where: { userId, id } });
    if (!budget) {
      throw new NotFoundException(`Chapter budget with id ${id} not found`);
    }
    Object.assign(budget, dto);
    return this.budgetRepository.save(budget);
  }

  // ================================
  // Preset Workflow Templates
  // ================================

  getPresetWorkflows(type: string): any[] {
    const presets: Record<string, any[]> = {
      chapter: [
        {
          name: 'Standard Chapter Workflow',
          description:
            'Standard post-chapter pipeline: beat extraction, character update, style check, continuity validation, quality review',
          steps: [
            {
              order: 1,
              name: 'beat_extraction',
              label: 'Beat Extraction',
              description: 'Extract narrative beats from the chapter content',
              config: { timeout: 30000 },
            },
            {
              order: 2,
              name: 'character_state_update',
              label: 'Character State Update',
              description: 'Update character states based on chapter events',
              config: { timeout: 30000 },
            },
            {
              order: 3,
              name: 'style_check',
              label: 'Style Consistency Check',
              description: 'Verify style consistency with novel baseline',
              config: { timeout: 20000 },
            },
            {
              order: 4,
              name: 'continuity_validation',
              label: 'Continuity Validation',
              description: 'Check for plot holes and continuity issues',
              config: { timeout: 30000 },
            },
            {
              order: 5,
              name: 'quality_review',
              label: 'Quality Review',
              description: 'Review overall chapter quality metrics',
              config: { timeout: 20000 },
            },
          ],
          triggers: {
            onChapterComplete: true,
            autoRun: false,
          },
          config: {
            stopOnError: false,
            notifyOnComplete: true,
          },
        },
        {
          name: 'Quick Style Check',
          description:
            'Quick style-only check with continuity validation',
          steps: [
            {
              order: 1,
              name: 'style_check',
              label: 'Style Consistency Check',
              description: 'Verify style consistency with novel baseline',
              config: { timeout: 20000 },
            },
            {
              order: 2,
              name: 'continuity_validation',
              label: 'Continuity Validation',
              description: 'Check for plot holes and continuity issues',
              config: { timeout: 30000 },
            },
          ],
          triggers: {
            onChapterComplete: false,
            autoRun: false,
          },
          config: {
            stopOnError: true,
            notifyOnComplete: true,
          },
        },
      ],
      arc: [
        {
          name: 'Arc Completion Workflow',
          description:
            'Full arc analysis: character arc review, tension analysis, foreshadow closure, pacing review',
          steps: [
            {
              order: 1,
              name: 'character_arc_review',
              label: 'Character Arc Review',
              description:
                'Analyze character development across the arc',
              config: { timeout: 40000 },
            },
            {
              order: 2,
              name: 'tension_analysis',
              label: 'Tension Analysis',
              description:
                'Generate tension cardiogram for the arc',
              config: { timeout: 30000 },
            },
            {
              order: 3,
              name: 'foreshadow_closure',
              label: 'Foreshadow Closure Check',
              description:
                'Verify all foreshadows in this arc are properly resolved',
              config: { timeout: 30000 },
            },
            {
              order: 4,
              name: 'pacing_review',
              label: 'Pacing Review',
              description:
                'Review pacing and rhythm across arc chapters',
              config: { timeout: 20000 },
            },
          ],
          triggers: {
            onArcComplete: true,
            autoRun: false,
          },
          config: {
            stopOnError: false,
            notifyOnComplete: true,
          },
        },
      ],
      novel: [
        {
          name: 'Novel Health Check',
          description:
            'Full novel analysis: global continuity, style drift detection, character consistency, plot coherence',
          steps: [
            {
              order: 1,
              name: 'global_continuity',
              label: 'Global Continuity Check',
              description:
                'Cross-reference all chapters for continuity issues',
              config: { timeout: 60000 },
            },
            {
              order: 2,
              name: 'style_drift_detection',
              label: 'Style Drift Detection',
              description:
                'Detect style drift across the entire novel',
              config: { timeout: 40000 },
            },
            {
              order: 3,
              name: 'character_consistency',
              label: 'Character Consistency',
              description:
                'Verify character voice and behavior consistency',
              config: { timeout: 40000 },
            },
            {
              order: 4,
              name: 'plot_coherence',
              label: 'Plot Coherence',
              description:
                'Analyze overall plot coherence and structure',
              config: { timeout: 40000 },
            },
          ],
          triggers: {
            onNovelComplete: true,
            autoRun: false,
          },
          config: {
            stopOnError: false,
            notifyOnComplete: true,
          },
        },
      ],
      custom: [],
    };

    return presets[type] || [];
  }
}
