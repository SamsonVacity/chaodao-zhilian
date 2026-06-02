import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bull';
import { Project } from '../projects/entities/project.entity';
import { Chapter } from '../chapters/entities/chapter.entity';
import { Outline } from '../outlines/entities/outline.entity';
import { Character } from '../characters/entities/character.entity';
import { AiModule } from '../ai/ai.module';
import { PipelineService } from './pipeline.service';
import { PipelineController } from './pipeline.controller';
import { DraftProcessor, ReviseProcessor, PolishProcessor } from './processors';

@Module({
  imports: [
    TypeOrmModule.forFeature([Project, Chapter, Outline, Character]),
    BullModule.registerQueue(
      { name: 'draft', defaultJobOptions: { attempts: 2, backoff: { type: 'exponential', delay: 5000 } } },
      { name: 'revise', defaultJobOptions: { attempts: 2, backoff: { type: 'exponential', delay: 5000 } } },
      { name: 'polish', defaultJobOptions: { attempts: 2, backoff: { type: 'exponential', delay: 5000 } } },
    ),
    AiModule,
  ],
  controllers: [PipelineController],
  providers: [PipelineService, DraftProcessor, ReviseProcessor, PolishProcessor],
  exports: [PipelineService],
})
export class PipelineModule {}
