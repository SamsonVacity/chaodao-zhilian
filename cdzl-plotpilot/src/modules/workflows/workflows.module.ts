import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WorkflowsController } from './workflows.controller';
import { WorkflowsService } from './workflows.service';
import { GovernanceService } from './governance.service';
import { WorkflowEngineService } from './workflow-engine.service';
import { Workflow } from './entities/workflow.entity';
import { WorkflowRun } from './entities/workflow-run.entity';
import { GovernanceRule } from './entities/governance-rule.entity';
import { GovernanceCheck } from './entities/governance-check.entity';
import { ChapterBudget } from './entities/chapter-budget.entity';
import { Novel } from '../novels/entities/novel.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { Character } from '../bible/entities/character.entity';
import { Foreshadow } from '../planning/entities/foreshadow.entity';
import { WorldSetting } from '../bible/entities/world-setting.entity';
import { User } from '../users/entities/user.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Workflow,
      WorkflowRun,
      GovernanceRule,
      GovernanceCheck,
      ChapterBudget,
      Novel,
      Chapter,
      Character,
      Foreshadow,
      WorldSetting,
      User,
    ]),
  ],
  controllers: [WorkflowsController],
  providers: [
    WorkflowsService,
    GovernanceService,
    WorkflowEngineService,
  ],
  exports: [
    WorkflowsService,
    GovernanceService,
    WorkflowEngineService,
  ],
})
export class WorkflowsModule {}
