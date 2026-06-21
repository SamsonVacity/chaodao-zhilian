import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AutopilotService } from './autopilot.service';
import { AutopilotController } from './autopilot.controller';
import { PostChapterPipelineService } from './post-chapter-pipeline.service';
import { TensionCardiogramService } from './tension-cardiogram.service';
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
  ],
  exports: [
    AutopilotService,
    PostChapterPipelineService,
    TensionCardiogramService,
  ],
})
export class AutopilotModule {}
