import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { WorkflowsService } from './workflows.service';
import { CreateWorkflowDto } from './dto/create-workflow.dto';
import { UpdateWorkflowDto } from './dto/update-workflow.dto';
import { RunWorkflowDto } from './dto/run-workflow.dto';
import { CreateGovernanceRuleDto } from './dto/create-governance-rule.dto';
import { UpdateGovernanceRuleDto } from './dto/update-governance-rule.dto';
import { RunGovernanceCheckDto } from './dto/governance-check.dto';
import { CreateChapterBudgetDto } from './dto/create-chapter-budget.dto';
import { UpdateChapterBudgetDto } from './dto/update-chapter-budget.dto';

@Controller('api/v1/plot')
export class WorkflowsController {
  constructor(private readonly workflowsService: WorkflowsService) {}

  // ================================
  // Workflows
  // ================================

  @Post('workflows')
  async createWorkflow(
    @CurrentUser('id') uid: string,
    @Query('novelId') novelId: string,
    @Body() dto: CreateWorkflowDto,
  ) {
    return this.workflowsService.create(uid, novelId, dto);
  }

  @Get('workflows')
  async listWorkflows(
    @CurrentUser('id') uid: string,
    @Query('novelId') novelId: string,
  ) {
    return this.workflowsService.findByNovel(uid, novelId);
  }

  @Get('workflows/:id')
  async getWorkflow(
    @CurrentUser('id') uid: string,
    @Param('id') id: string,
  ) {
    return this.workflowsService.findOne(uid, id);
  }

  @Put('workflows/:id')
  async updateWorkflow(
    @CurrentUser('id') uid: string,
    @Param('id') id: string,
    @Body() dto: UpdateWorkflowDto,
  ) {
    return this.workflowsService.update(uid, id, dto);
  }

  @Delete('workflows/:id')
  async deleteWorkflow(
    @CurrentUser('id') uid: string,
    @Param('id') id: string,
  ) {
    await this.workflowsService.remove(uid, id);
    return { message: 'Workflow deleted successfully' };
  }

  @Post('workflows/:id/run')
  async runWorkflow(
    @CurrentUser('id') uid: string,
    @Param('id') id: string,
    @Body() dto: RunWorkflowDto,
  ) {
    return this.workflowsService.executeWorkflow(uid, id, dto);
  }

  @Get('workflows/:id/runs')
  async listWorkflowRuns(
    @CurrentUser('id') uid: string,
    @Param('id') id: string,
  ) {
    return this.workflowsService.getWorkflowRuns(uid, id);
  }

  @Get('workflows/runs/:runId')
  async getRunDetail(
    @CurrentUser('id') uid: string,
    @Param('runId') runId: string,
  ) {
    return this.workflowsService.getRunDetail(uid, runId);
  }

  @Get('workflows/presets/:type')
  async getPresets(@Param('type') type: string) {
    return this.workflowsService.getPresetWorkflows(type);
  }

  // ================================
  // Governance Rules
  // ================================

  @Post('governance/rules')
  async createGovernanceRule(
    @CurrentUser('id') uid: string,
    @Query('novelId') novelId: string,
    @Body() dto: CreateGovernanceRuleDto,
  ) {
    return this.workflowsService.createRule(uid, novelId, dto);
  }

  @Get('governance/rules')
  async listGovernanceRules(
    @CurrentUser('id') uid: string,
    @Query('novelId') novelId: string,
  ) {
    return this.workflowsService.findRulesByNovel(uid, novelId);
  }

  @Put('governance/rules/:id')
  async updateGovernanceRule(
    @CurrentUser('id') uid: string,
    @Param('id') id: string,
    @Body() dto: UpdateGovernanceRuleDto,
  ) {
    return this.workflowsService.updateRule(uid, id, dto);
  }

  @Delete('governance/rules/:id')
  async deleteGovernanceRule(
    @CurrentUser('id') uid: string,
    @Param('id') id: string,
  ) {
    await this.workflowsService.deleteRule(uid, id);
    return { message: 'Governance rule deleted successfully' };
  }

  // ================================
  // Governance Checks
  // ================================

  @Post('governance/check')
  async runGovernanceCheck(
    @CurrentUser('id') uid: string,
    @Query('novelId') novelId: string,
    @Body() dto: RunGovernanceCheckDto,
  ) {
    return this.workflowsService.runGovernanceCheck(uid, novelId, dto);
  }

  @Get('governance/checks')
  async listGovernanceChecks(
    @CurrentUser('id') uid: string,
    @Query('novelId') novelId: string,
    @Query('chapterId') chapterId?: string,
  ) {
    return this.workflowsService.findChecks(uid, novelId, chapterId);
  }

  // ================================
  // Chapter Budgets
  // ================================

  @Post('chapter-budgets')
  async createChapterBudget(
    @CurrentUser('id') uid: string,
    @Query('novelId') novelId: string,
    @Body() dto: CreateChapterBudgetDto,
  ) {
    return this.workflowsService.createBudget(uid, novelId, dto);
  }

  @Get('chapter-budgets')
  async getChapterBudget(
    @CurrentUser('id') uid: string,
    @Query('novelId') novelId: string,
    @Query('chapterId') chapterId?: string,
  ) {
    return this.workflowsService.getBudget(uid, novelId, chapterId);
  }

  @Put('chapter-budgets/:id')
  async updateChapterBudget(
    @CurrentUser('id') uid: string,
    @Param('id') id: string,
    @Body() dto: UpdateChapterBudgetDto,
  ) {
    return this.workflowsService.updateBudget(uid, id, dto);
  }
}
