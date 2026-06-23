import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AutopilotService } from './autopilot.service';
import { AutopilotController } from './autopilot.controller';
import { PostChapterPipelineService } from './post-chapter-pipeline.service';
import { TensionCardiogramService } from './tension-cardiogram.service';
import { PolicyValidatorService } from './policy-validator.service';
import { PlotStateMachineService } from './plot-state-machine.service';
import { WritingDelegateService } from './writing-delegate.service';
import { AuditDelegateService } from './audit-delegate.service';
import { SceneDirectorService } from './scene-director.service';
import { PipelinePersistenceService } from './pipeline-persistence.service';
import { VoiceRewriteService } from './voice-rewrite.service';
import { ContinuityLedgerService } from './continuity-ledger.service';
import { EmotionLedgerExtractorService } from './emotion-ledger-extractor.service';
import { ChapterPreplanningService } from './chapter-preplanning.service';
import { GovernanceBudgetService } from './governance-budget.service';
import { QualityGuardrailService } from './quality-guardrails/quality-guardrail.service';
import { CharacterConsistencyGuardrailService } from './quality-guardrails/character-consistency-guardrail.service';
import { NovelistSurfaceAuditService } from './quality-guardrails/novelist-surface-audit.service';
import { AutoTask } from './entities/auto-task.entity';
import { AutoRunLog } from './entities/auto-run-log.entity';
import { AutoSchedule } from './entities/auto-schedule.entity';
import { Novel } from '../novels/entities/novel.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { ChapterSummary } from '../knowledge/entities/chapter-summary.entity';
import { Triple } from '../knowledge/entities/triple.entity';
import { Foreshadow } from '../planning/entities/foreshadow.entity';
import { Storyline } from '../planning/entities/storyline.entity';
import { Character } from '../bible/entities/character.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AutoTask, AutoRunLog, AutoSchedule,
      Novel, Chapter,
      ChapterSummary, Triple,
      Foreshadow, Storyline,
      Character,
    ]),
  ],
  controllers: [AutopilotController],
  providers: [
    AutopilotService,
    PostChapterPipelineService,
    TensionCardiogramService,
    PolicyValidatorService,
    PlotStateMachineService,
    WritingDelegateService,
    AuditDelegateService,
    SceneDirectorService,
    PipelinePersistenceService,
    VoiceRewriteService,
    ContinuityLedgerService,
    EmotionLedgerExtractorService,
    ChapterPreplanningService,
    GovernanceBudgetService,
    QualityGuardrailService,
    CharacterConsistencyGuardrailService,
    NovelistSurfaceAuditService,
  ],
  exports: [
    AutopilotService,
    PostChapterPipelineService,
    TensionCardiogramService,
    PolicyValidatorService,
    PlotStateMachineService,
    WritingDelegateService,
    AuditDelegateService,
    SceneDirectorService,
    PipelinePersistenceService,
    VoiceRewriteService,
    ContinuityLedgerService,
    EmotionLedgerExtractorService,
    ChapterPreplanningService,
    GovernanceBudgetService,
    QualityGuardrailService,
    CharacterConsistencyGuardrailService,
    NovelistSurfaceAuditService,
  ],
})
export class AutopilotModule {}
