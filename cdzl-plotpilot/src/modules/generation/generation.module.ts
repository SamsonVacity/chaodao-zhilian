import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GenerationService } from './generation.service';
import { GenerationController } from './generation.controller';
import { StoryPipelineService } from './pipeline/story-pipeline.service';
import { PipelineRegistryService } from './pipeline/pipeline-registry.service';
import { ProseComposerService } from './pipeline/prose-composer.service';
import { PipelineRecoveryService } from './pipeline/pipeline-recovery.service';
import { EvolutionEngineService } from './engines/evolution-engine.service';
import { GovernanceEngineService } from './engines/governance-engine.service';
import { MemoryEngineService } from './engines/memory-engine.service';
import { GenerationRun } from './entities/generation-run.entity';
import { GenerationPreset } from './entities/generation-preset.entity';
import { GenerationTemplate } from './entities/generation-template.entity';
import { Novel } from '../novels/entities/novel.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { Character } from '../bible/entities/character.entity';
import { CharacterRelation } from '../bible/entities/character-relation.entity';
import { WorldSetting } from '../bible/entities/world-setting.entity';
import { Timeline } from '../bible/entities/timeline.entity';
import { Foreshadow } from '../planning/entities/foreshadow.entity';
import { Storyline } from '../planning/entities/storyline.entity';
import { ChapterSummary } from '../knowledge/entities/chapter-summary.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      GenerationRun, GenerationPreset, GenerationTemplate,
      Novel, Chapter,
      Character, CharacterRelation, WorldSetting, Timeline,
      Foreshadow, Storyline,
      ChapterSummary,
    ]),
  ],
  controllers: [GenerationController],
  providers: [
    GenerationService,
    StoryPipelineService,
    PipelineRegistryService,
    ProseComposerService,
    PipelineRecoveryService,
    EvolutionEngineService,
    GovernanceEngineService,
    MemoryEngineService,
  ],
  exports: [
    GenerationService,
    StoryPipelineService,
    PipelineRegistryService,
    ProseComposerService,
    PipelineRecoveryService,
    EvolutionEngineService,
    GovernanceEngineService,
    MemoryEngineService,
  ],
})
export class GenerationModule {}
