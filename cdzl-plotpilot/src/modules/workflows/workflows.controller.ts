import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { WorkflowsService } from './workflows.service';
import { CreateWorkflowDto } from './dto/create-workflow.dto';
import { UpdateWorkflowDto } from './dto/update-workflow.dto';
import { RunWorkflowDto } from './dto/run-workflow.dto';
import { CreateGovernanceRuleDto } from './dto/create-governance-rule.dto';
import { UpdateGovernanceRuleDto } from './dto/update-governance-rule.dto';
import { RunGovernanceCheckDto } from './dto/governance-check.dto';
import { CreateChapterBudgetDto } from './dto/create-chapter-budget.dto';
import { UpdateChapterBudgetDto } from './dto/update-chapter-budget.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';

@Controller('api/v1/plot')
@UseGuards(JwtAuthGuard)
export class WorkflowsController {
  constructor(private readonly workflowsService: WorkflowsService) {}

  // ================================
  // Workflows
  // ================================

  @Post('workflows')
  async createWorkflow(
    @Query('novelId') novelId: string,
    @Body() dto: CreateWorkflowDto,
  ) {
    return this.workflowsService.create(novelId, dto);
  }

  @Get('workflows')
  async listWorkflows(@Query('novelId') novelId: string) {
    return this.workflowsService.findByNovel(novelId);
  }

  @Get('workflows/:id')
  async getWorkflow(@Param('id') id: string) {
    return this.workflowsService.findOne(id);
  }

  @Put('workflows/:id')
  async updateWorkflow(
    @Param('id') id: string,
    @Body() dto: UpdateWorkflowDto,
  ) {
    return this.workflowsService.update(id, dto);
  }

  @Delete('workflows/:id')
  async deleteWorkflow(@Param('id') id: string) {
    await this.workflowsService.remove(id);
    return { message: 'Workflow deleted successfully' };
  }

  @Post('workflows/:id/run')
  async runWorkflow(
    @Param('id') id: string,
    @Body() dto: RunWorkflowDto,
  ) {
    return this.workflowsService.executeWorkflow(id, dto);
  }

  @Get('workflows/:id/runs')
  async listWorkflowRuns(@Param('id') id: string) {
    return this.workflowsService.getWorkflowRuns(id);
  }

  @Get('workflows/runs/:runId')
  async getRunDetail(@Param('runId') runId: string) {
    return this.workflowsService.getRunDetail(runId);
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
    @Query('novelId') novelId: string,
    @Body() dto: CreateGovernanceRuleDto,
  ) {
    return this.workflowsService.createRule(novelId, dto);
  }

  @Get('governance/rules')
  async listGovernanceRules(@Query('novelId') novelId: string) {
    return this.workflowsService.findRulesByNovel(novelId);
  }

  @Put('governance/rules/:id')
  async updateGovernanceRule(
    @Param('id') id: string,
    @Body() dto: UpdateGovernanceRuleDto,
  ) {
    return this.workflowsService.updateRule(id, dto);
  }

  @Delete('governance/rules/:id')
  async deleteGovernanceRule(@Param('id') id: string) {
    await this.workflowsService.deleteRule(id);
    return { message: 'Governance rule deleted successfully' };
  }

  // ================================
  // Governance Checks
  // ================================

  @Post('governance/check')
  async runGovernanceCheck(
    @Query('novelId') novelId: string,
    @Body() dto: RunGovernanceCheckDto,
  ) {
    return this.workflowsService.runGovernanceCheck(novelId, dto);
  }

  @Get('governance/checks')
  async listGovernanceChecks(
    @Query('novelId') novelId: string,
    @Query('chapterId') chapterId?: string,
  ) {
    return this.workflowsService.findChecks(novelId, chapterId);
  }

  // ================================
  // Chapter Budgets
  // ================================

  @Post('chapter-budgets')
  async createChapterBudget(
    @Query('novelId') novelId: string,
    @Body() dto: CreateChapterBudgetDto,
  ) {
    return this.workflowsService.createBudget(novelId, dto);
  }

  @Get('chapter-budgets')
  async getChapterBudget(
    @Query('novelId') novelId: string,
    @Query('chapterId') chapterId?: string,
  ) {
    return this.workflowsService.getBudget(novelId, chapterId);
  }

  @Put('chapter-budgets/:id')
  async updateChapterBudget(
    @Param('id') id: string,
    @Body() dto: UpdateChapterBudgetDto,
  ) {
    return this.workflowsService.updateBudget(id, dto);
  }
}
